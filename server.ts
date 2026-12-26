import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import JSZip from 'jszip';
import * as Y from 'yjs';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildWebviewBridgeScript,
  HeliumExtensionHost,
  injectWebviewBridgeHtml,
} from './server/extensionHost.ts';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const WORKSPACES_ROOT = path.resolve(process.env.HELIUM_WORKSPACES_DIR || path.join(process.cwd(), 'workspaces'));
const CONFIG_DIR = path.resolve(process.env.HELIUM_DATA_DIR || path.join(process.cwd(), '.helium'));
const DIST_DIR = path.resolve(process.env.HELIUM_DIST_DIR || path.join(process.cwd(), 'dist'));
const ASSETS_DIR = path.join(CONFIG_DIR, 'extension-assets');
const UNPACKED_EXT_DIR = path.join(CONFIG_DIR, 'extensions-unpacked');
const EXT_STORAGE_DIR = path.join(CONFIG_DIR, 'extension-storage');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const EXTENSIONS_FILE = path.join(CONFIG_DIR, 'extensions.json');
const EXT_SETTINGS_FILE = path.join(CONFIG_DIR, 'extension-settings.json');
const MCP_FILE = path.join(CONFIG_DIR, 'mcp.json');
const COLLAB_HISTORY_FILE = path.join(CONFIG_DIR, 'collab-rooms.json');

interface HeliumConfig {
  releaseRepo: string;
  currentVersion: string;
  autoCheckUpdates: boolean;
  autoDownloadUpdates: boolean;
  includePrereleases: boolean;
}

interface InstalledExtension {
  id: string;
  namespace: string;
  name: string;
  displayName: string;
  version: string;
  description: string;
  iconUrl?: string;
  downloadUrl?: string;
  openVsxUrl?: string;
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

interface ExtractedTheme {
  id: string;
  extensionId: string;
  label: string;
  uiTheme: 'vs' | 'vs-dark' | 'hc-black';
  colors: Record<string, string>;
  tokenColors: Array<{
    scope?: string | string[];
    settings?: { foreground?: string; background?: string; fontStyle?: string };
  }>;
}

interface ExtractedSnippet {
  extensionId: string;
  language: string;
  name: string;
  prefix: string | string[];
  body: string | string[];
  description?: string;
}

interface ExtractedLanguage {
  extensionId: string;
  id: string;
  aliases: string[];
  extensions: string[];
  filenames: string[];
}

interface ExtractedCommand {
  extensionId: string;
  command: string;
  title: string;
  category?: string;
}

interface ExtractedViewContainer {
  extensionId: string;
  id: string;
  title: string;
  location: 'activitybar' | 'panel';
  iconDataUrl?: string;
}

interface ExtractedView {
  extensionId: string;
  containerId: string;
  id: string;
  name: string;
  type?: string;
}

interface ExtractedSetting {
  extensionId: string;
  key: string;
  type: string;
  default?: unknown;
  description?: string;
  enum?: string[];
  scope?: string;
}

interface ExtractedKeybinding {
  extensionId: string;
  command: string;
  key: string;
  mac?: string;
  when?: string;
}

interface ExtensionAssets {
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

interface McpServerEntry {
  id: string;
  name: string;
  url: string;
  transport: 'http' | 'sse';
  enabled: boolean;
  authHeader?: string;
  status?: 'connected' | 'disconnected' | 'error';
  lastError?: string;
  serverInfo?: { name: string; version?: string };
  tools?: Array<{ name: string; description?: string; inputSchema?: Record<string, unknown> }>;
  lastCheckedAt?: number;
}

interface McpStore {
  hostEnabled: boolean;
  localOnly: boolean;
  hostToken: string;
  publicBaseUrl: string;
  endpointPath: string;
  readOnlyMode: boolean;
  requireWriteApproval: boolean;
  allowedTools: Record<string, boolean>;
  allowedWorkspaces: string[];
  servers: McpServerEntry[];
}

interface McpLogItem {
  id: string;
  time: string;
  method: string;
  detail: string;
  status: 'ok' | 'error';
}

const DEFAULT_RELEASE_REPO = 'nausea-intended/helium';

const DEFAULT_CONFIG: HeliumConfig = {
  releaseRepo: DEFAULT_RELEASE_REPO,
  currentVersion: '1.1.1',
  autoCheckUpdates: true,
  autoDownloadUpdates: true,
  includePrereleases: false,
};

const DEFAULT_MCP: McpStore = {
  hostEnabled: true,
  localOnly: true,
  hostToken: '',
  publicBaseUrl: '',
  endpointPath: '/mcp',
  readOnlyMode: false,
  requireWriteApproval: false,
  allowedTools: {
    list_workspaces: true,
    list_files: true,
    read_file: true,
    write_file: true,
    delete_file: true,
    search_files: true,
  },
  allowedWorkspaces: [],
  servers: [],
};

const mcpActivityLog: McpLogItem[] = [];
const eventClients = new Set<WebSocket>();

function broadcastAppEvent(payload: Record<string, unknown>): void {
  const msg = JSON.stringify(payload);
  for (const ws of eventClients) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(msg);
      } catch {
        // ignore broken socket
      }
    }
  }
}

interface PendingMcpApproval {
  id: string;
  tool: 'write_file' | 'delete_file';
  workspace: string;
  path: string;
  original: string;
  modified: string;
  createdAt: number;
  resolve: (approved: boolean) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pendingMcpApprovals = new Map<string, PendingMcpApproval>();

function serializeMcpApprovals() {
  return Array.from(pendingMcpApprovals.values()).map((a) => ({
    id: a.id,
    tool: a.tool,
    workspace: a.workspace,
    path: a.path,
    original: a.original.slice(0, 80000),
    modified: a.modified.slice(0, 80000),
    createdAt: a.createdAt,
  }));
}

function broadcastMcpApprovals(): void {
  broadcastAppEvent({ type: 'mcp:approval', approvals: serializeMcpApprovals() });
}

function requestMcpApproval(
  tool: 'write_file' | 'delete_file',
  workspace: string,
  relPath: string,
  original: string,
  modified: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const id = `ap-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const timer = setTimeout(() => {
      pendingMcpApprovals.delete(id);
      broadcastMcpApprovals();
      resolve(false);
    }, 60_000);
    pendingMcpApprovals.set(id, {
      id,
      tool,
      workspace,
      path: relPath,
      original,
      modified,
      createdAt: Date.now(),
      resolve,
      timer,
    });
    broadcastMcpApprovals();
  });
}

function logMcp(method: string, detail: string, status: 'ok' | 'error' = 'ok'): void {
  mcpActivityLog.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    method,
    detail,
    status,
  });
  if (mcpActivityLog.length > 80) mcpActivityLog.length = 80;
}

function ensureDirs(): void {
  if (!fs.existsSync(WORKSPACES_ROOT)) fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });
  if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
  if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true });
  if (!fs.existsSync(UNPACKED_EXT_DIR)) fs.mkdirSync(UNPACKED_EXT_DIR, { recursive: true });
  if (!fs.existsSync(EXT_STORAGE_DIR)) fs.mkdirSync(EXT_STORAGE_DIR, { recursive: true });
}

function readConfig(): HeliumConfig {
  ensureDirs();
  try {
    if (!fs.existsSync(CONFIG_FILE)) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    const parsedRepo = typeof parsed.releaseRepo === 'string' ? safeRepo(parsed.releaseRepo) : null;
    return {
      releaseRepo: parsedRepo || DEFAULT_RELEASE_REPO,
      currentVersion:
        typeof parsed.currentVersion === 'string' && parsed.currentVersion.trim()
          ? parsed.currentVersion.trim()
          : '1.1.1',
      autoCheckUpdates: typeof parsed.autoCheckUpdates === 'boolean' ? parsed.autoCheckUpdates : true,
      autoDownloadUpdates: typeof parsed.autoDownloadUpdates === 'boolean' ? parsed.autoDownloadUpdates : true,
      includePrereleases: typeof parsed.includePrereleases === 'boolean' ? parsed.includePrereleases : false,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function writeConfig(cfg: HeliumConfig): void {
  ensureDirs();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

function sanitizeEndpointPath(raw: string): string {
  const cleaned = `/${String(raw || '').trim().replace(/^\/+/, '').replace(/\/+$/, '')}`;
  if (cleaned === '/' || !/^\/[a-zA-Z0-9/_-]{1,48}$/.test(cleaned)) return '/mcp';
  if (cleaned.startsWith('/api/') || cleaned === '/api') return '/mcp';
  return cleaned;
}

function sanitizePublicBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || parsed.hostname.length < 3) return null;
    return parsed.origin + (parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '');
  } catch {
    return null;
  }
}

function readMcpStore(): McpStore {
  ensureDirs();
  try {
    if (!fs.existsSync(MCP_FILE)) return { ...DEFAULT_MCP, allowedTools: { ...DEFAULT_MCP.allowedTools }, allowedWorkspaces: [], servers: [] };
    const parsed = JSON.parse(fs.readFileSync(MCP_FILE, 'utf8'));
    const rawTools = typeof parsed.allowedTools === 'object' && parsed.allowedTools ? parsed.allowedTools : {};
    return {
      hostEnabled: typeof parsed.hostEnabled === 'boolean' ? parsed.hostEnabled : true,
      localOnly: typeof parsed.localOnly === 'boolean' ? parsed.localOnly : true,
      hostToken: typeof parsed.hostToken === 'string' ? parsed.hostToken : '',
      publicBaseUrl: typeof parsed.publicBaseUrl === 'string' ? (sanitizePublicBaseUrl(parsed.publicBaseUrl) ?? '') : '',
      endpointPath: typeof parsed.endpointPath === 'string' ? sanitizeEndpointPath(parsed.endpointPath) : '/mcp',
      readOnlyMode: typeof parsed.readOnlyMode === 'boolean' ? parsed.readOnlyMode : false,
      requireWriteApproval: typeof parsed.requireWriteApproval === 'boolean' ? parsed.requireWriteApproval : false,
      allowedTools: { ...DEFAULT_MCP.allowedTools, ...rawTools },
      allowedWorkspaces: Array.isArray(parsed.allowedWorkspaces)
        ? parsed.allowedWorkspaces.filter((w: unknown): w is string => typeof w === 'string' && Boolean(safeName(w)))
        : [],
      servers: Array.isArray(parsed.servers) ? parsed.servers : [],
    };
  } catch {
    return { ...DEFAULT_MCP, allowedTools: { ...DEFAULT_MCP.allowedTools }, allowedWorkspaces: [], servers: [] };
  }
}

function isLoopbackRequest(req: express.Request): boolean {
  const fwd = String(req.headers['x-forwarded-for'] || '').trim();
  if (fwd) {
    const first = fwd.split(',')[0].trim().replace(/^::ffff:/i, '');
    if (first !== '127.0.0.1' && first !== '::1' && first !== 'localhost') return false;
  }
  const addr = String(req.socket?.remoteAddress || '').replace(/^::ffff:/i, '');
  return addr === '127.0.0.1' || addr === '::1' || addr === '';
}

function writeMcpStore(store: McpStore): void {
  ensureDirs();
  fs.writeFileSync(MCP_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function readInstalledExtensions(): InstalledExtension[] {
  ensureDirs();
  try {
    if (!fs.existsSync(EXTENSIONS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(EXTENSIONS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeInstalledExtensions(list: InstalledExtension[]): void {
  ensureDirs();
  fs.writeFileSync(EXTENSIONS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function readExtensionSettings(): Record<string, unknown> {
  ensureDirs();
  try {
    if (!fs.existsSync(EXT_SETTINGS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(EXT_SETTINGS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeExtensionSettings(settings: Record<string, unknown>): void {
  ensureDirs();
  fs.writeFileSync(EXT_SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
}

function safeName(name: string): string | null {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-_]{0,63}$/.test(name)) return null;
  return name;
}

function safeRepo(repo: string): string | null {
  const cleaned = repo
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^(www\.)?github\.com\//i, '')
    .replace(/\/(releases|tags|tree|blob|issues|pulls)(\/.*)?$/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const [owner, name] = parts;
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(name)) return null;
  if (owner === '.' || owner === '..' || name === '.' || name === '..') return null;
  return `${owner}/${name}`;
}

function isAllowedRemoteUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isAllowedVsixUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'open-vsx.org' || host.endsWith('.open-vsx.org') || host === 'openvsxorg.blob.core.windows.net')
    );
  } catch {
    return false;
  }
}

function safeExtId(id: string): string | null {
  if (!/^[a-zA-Z0-9._-]{2,120}$/.test(id) || id.includes('..')) return null;
  return id;
}

function stripJsonComments(input: string): string {
  return input
    .replace(/^\uFEFF/, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    .replace(/,\s*([}\]])/g, '$1');
}

function parseJsoncSafe(raw: string): Record<string, unknown> | null {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    try {
      return JSON.parse(stripJsonComments(raw)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function resolveZipPath(baseRel: string): string {
  return baseRel.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function persistExtensionAssets(extId: string, assets: ExtensionAssets): void {
  const safeId = safeExtId(extId);
  if (!safeId) return;
  const assetFile = resolveInside(ASSETS_DIR, `${safeId}.json`);
  if (assetFile) {
    fs.writeFileSync(assetFile, JSON.stringify(assets), 'utf8');
  }
}

function emptyExtensionAssets(extId: string, extractionError?: string): ExtensionAssets {
  return {
    extensionId: extId,
    themes: [],
    snippets: [],
    languages: [],
    commands: [],
    viewsContainers: [],
    views: [],
    configuration: [],
    keybindings: [],
    hasNodeMain: false,
    hasWebview: false,
    activationEvents: [],
    extractedAt: Date.now(),
    extractionError,
  };
}

const MAX_VSIX_BYTES = 60 * 1024 * 1024;

async function extractVsixAssets(ext: InstalledExtension): Promise<ExtensionAssets> {
  let downloadUrl = ext.downloadUrl;
  if (!downloadUrl) {
    const metaUrl = `https://open-vsx.org/api/${encodeURIComponent(ext.namespace)}/${encodeURIComponent(ext.name)}/${encodeURIComponent(ext.version)}`;
    const metaRes = await fetch(metaUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'Helium-IDE/1.0' },
    });
    if (!metaRes.ok) {
      const assets = emptyExtensionAssets(ext.id, `Open VSX returned HTTP ${metaRes.status} when looking up this package.`);
      persistExtensionAssets(ext.id, assets);
      return assets;
    }
    const meta = (await metaRes.json()) as { files?: { download?: string } };
    downloadUrl = meta.files?.download;
  }
  if (!downloadUrl || !isAllowedVsixUrl(downloadUrl)) {
    const assets = emptyExtensionAssets(ext.id, 'No verified Open VSX download URL was provided for this extension.');
    persistExtensionAssets(ext.id, assets);
    return assets;
  }

  const res = await fetch(downloadUrl, {
    headers: { 'User-Agent': 'Helium-IDE/1.0' },
    redirect: 'follow',
  });
  if (!res.ok) {
    const assets = emptyExtensionAssets(ext.id, `Failed to download VSIX package (HTTP ${res.status}).`);
    persistExtensionAssets(ext.id, assets);
    return assets;
  }
  const contentLen = Number(res.headers.get('content-length') || 0);
  if (contentLen > MAX_VSIX_BYTES) {
    const mb = (contentLen / (1024 * 1024)).toFixed(1);
    const assets = emptyExtensionAssets(ext.id, `VSIX package is ${mb} MB, which exceeds Helium's 60 MB extraction limit.`);
    assets.vsixSizeBytes = contentLen;
    persistExtensionAssets(ext.id, assets);
    return assets;
  }

  const arrayBuf = await res.arrayBuffer();
  if (arrayBuf.byteLength > MAX_VSIX_BYTES) {
    const mb = (arrayBuf.byteLength / (1024 * 1024)).toFixed(1);
    const assets = emptyExtensionAssets(ext.id, `VSIX package is ${mb} MB, which exceeds Helium's 60 MB extraction limit.`);
    assets.vsixSizeBytes = arrayBuf.byteLength;
    persistExtensionAssets(ext.id, assets);
    return assets;
  }

  const zip = await JSZip.loadAsync(arrayBuf);
  const pkgFile = zip.file('extension/package.json');
  if (!pkgFile) {
    const assets = emptyExtensionAssets(ext.id, 'Package archive does not contain extension/package.json.');
    assets.vsixSizeBytes = arrayBuf.byteLength;
    persistExtensionAssets(ext.id, assets);
    return assets;
  }
  const pkg = parseJsoncSafe(await pkgFile.async('text'));
  if (!pkg) {
    const assets = emptyExtensionAssets(ext.id, 'Could not parse extension/package.json inside VSIX.');
    assets.vsixSizeBytes = arrayBuf.byteLength;
    persistExtensionAssets(ext.id, assets);
    return assets;
  }

  // Unpack all files under extension/ cleanly on disk so the VS Code Extension Host & Webviews run natively
  ensureDirs();
  const safeIdForDisk = safeExtId(ext.id);
  if (safeIdForDisk) {
    const extUnpackDir = resolveInside(UNPACKED_EXT_DIR, safeIdForDisk);
    if (extUnpackDir) {
      fs.rmSync(extUnpackDir, { recursive: true, force: true });
      fs.mkdirSync(extUnpackDir, { recursive: true });
      for (const [entryPath, zipEntry] of Object.entries(zip.files)) {
        if (zipEntry.dir) continue;
        const normEntry = entryPath.replace(/\\/g, '/');
        if (!normEntry.startsWith('extension/')) continue;
        const rel = normEntry.slice('extension/'.length);
        if (!rel) continue;
        const dest = resolveInside(extUnpackDir, rel);
        if (!dest) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const contentBuf = await zipEntry.async('nodebuffer');
        fs.writeFileSync(dest, contentBuf);
      }
    }
  }

  const readZipIcon = async (iconRel?: string): Promise<string | undefined> => {
    if (typeof iconRel !== 'string' || !iconRel.trim()) return undefined;
    const iconEntry = zip.file(`extension/${resolveZipPath(iconRel)}`);
    if (!iconEntry) return undefined;
    const buf = await iconEntry.async('nodebuffer');
    if (buf.byteLength === 0 || buf.byteLength > 150 * 1024) return undefined;
    const lower = iconRel.toLowerCase();
    const mime = lower.endsWith('.svg')
      ? 'image/svg+xml'
      : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
        ? 'image/jpeg'
        : lower.endsWith('.webp')
          ? 'image/webp'
          : 'image/png';
    return `data:${mime};base64,${buf.toString('base64')}`;
  };

  const contributes = (pkg.contributes || {}) as {
    themes?: Array<{ id?: string; label?: string; uiTheme?: string; path?: string }>;
    snippets?: Array<{ language?: string; path?: string }>;
    languages?: Array<{ id?: string; aliases?: string[]; extensions?: string[]; filenames?: string[] }>;
    commands?: Array<{ command?: string; title?: string | { value?: string }; category?: string | { value?: string } }>;
    viewsContainers?: {
      activitybar?: Array<{ id?: string; title?: string; icon?: string }>;
      panel?: Array<{ id?: string; title?: string; icon?: string }>;
    };
    views?: Record<string, Array<{ id?: string; name?: string }>>;
    configuration?:
      | { properties?: Record<string, Record<string, unknown>> }
      | Array<{ properties?: Record<string, Record<string, unknown>> }>;
    keybindings?: Array<{ command?: string; key?: string; mac?: string; when?: string }>;
  };

  const themes: ExtractedTheme[] = [];
  if (Array.isArray(contributes.themes)) {
    for (const t of contributes.themes.slice(0, 16)) {
      if (!t.path) continue;
      const target = zip.file(`extension/${resolveZipPath(t.path)}`);
      if (!target) continue;
      const json = parseJsoncSafe(await target.async('text'));
      if (!json) continue;
      const colors: Record<string, string> = {};
      if (json.colors && typeof json.colors === 'object') {
        for (const [k, v] of Object.entries(json.colors as Record<string, unknown>)) {
          if (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v)) colors[k] = v;
        }
      }
      const uiTheme = t.uiTheme === 'vs' ? 'vs' : t.uiTheme === 'hc-black' ? 'hc-black' : 'vs-dark';
      const label = t.label || t.id || ext.displayName;
      themes.push({
        id: `${ext.id}:${(t.id || label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        extensionId: ext.id,
        label,
        uiTheme,
        colors,
        tokenColors: Array.isArray(json.tokenColors)
          ? (json.tokenColors as ExtractedTheme['tokenColors']).slice(0, 200)
          : [],
      });
    }
  }

  const snippets: ExtractedSnippet[] = [];
  if (Array.isArray(contributes.snippets)) {
    for (const s of contributes.snippets.slice(0, 16)) {
      if (!s.language || !s.path) continue;
      const target = zip.file(`extension/${resolveZipPath(s.path)}`);
      if (!target) continue;
      const json = parseJsoncSafe(await target.async('text'));
      if (!json) continue;
      for (const [name, entry] of Object.entries(json)) {
        if (snippets.length >= 250) break;
        const obj = entry as { prefix?: string | string[]; body?: string | string[]; description?: string };
        if (obj && obj.prefix && obj.body) {
          snippets.push({
            extensionId: ext.id,
            language: s.language,
            name,
            prefix: obj.prefix,
            body: obj.body,
            description: typeof obj.description === 'string' ? obj.description : undefined,
          });
        }
      }
    }
  }

  const languages: ExtractedLanguage[] = [];
  if (Array.isArray(contributes.languages)) {
    for (const l of contributes.languages.slice(0, 40)) {
      if (!l.id || typeof l.id !== 'string') continue;
      languages.push({
        extensionId: ext.id,
        id: l.id,
        aliases: Array.isArray(l.aliases) ? l.aliases.filter((a): a is string => typeof a === 'string').slice(0, 6) : [],
        extensions: Array.isArray(l.extensions) ? l.extensions.filter((a): a is string => typeof a === 'string').slice(0, 20) : [],
        filenames: Array.isArray(l.filenames) ? l.filenames.filter((a): a is string => typeof a === 'string').slice(0, 12) : [],
      });
    }
  }

  const commands: ExtractedCommand[] = [];
  if (Array.isArray(contributes.commands)) {
    for (const c of contributes.commands.slice(0, 100)) {
      if (!c.command || typeof c.command !== 'string') continue;
      const title =
        typeof c.title === 'string'
          ? c.title
          : c.title && typeof c.title === 'object' && typeof c.title.value === 'string'
          ? c.title.value
          : c.command;
      const category =
        typeof c.category === 'string'
          ? c.category
          : c.category && typeof c.category === 'object' && typeof c.category.value === 'string'
          ? c.category.value
          : undefined;
      commands.push({ extensionId: ext.id, command: c.command, title, category });
    }
  }

  const viewsContainers: ExtractedViewContainer[] = [];
  if (Array.isArray(contributes.viewsContainers?.activitybar)) {
    for (const vc of contributes.viewsContainers!.activitybar!.slice(0, 6)) {
      if (!vc.id) continue;
      viewsContainers.push({
        extensionId: ext.id,
        id: vc.id,
        title: vc.title || vc.id,
        location: 'activitybar',
        iconDataUrl: await readZipIcon(vc.icon),
      });
    }
  }
  if (Array.isArray(contributes.viewsContainers?.panel)) {
    for (const vc of contributes.viewsContainers!.panel!.slice(0, 6)) {
      if (!vc.id) continue;
      viewsContainers.push({
        extensionId: ext.id,
        id: vc.id,
        title: vc.title || vc.id,
        location: 'panel',
        iconDataUrl: await readZipIcon(vc.icon),
      });
    }
  }

  const views: ExtractedView[] = [];
  if (contributes.views && typeof contributes.views === 'object') {
    for (const [containerId, list] of Object.entries(contributes.views as Record<string, Array<{ id?: string; name?: string; type?: string }>>)) {
      if (!Array.isArray(list)) continue;
      for (const v of list.slice(0, 20)) {
        if (!v?.id) continue;
        views.push({
          extensionId: ext.id,
          containerId,
          id: v.id,
          name: v.name || v.id,
          type: typeof v.type === 'string' ? v.type : undefined,
        });
      }
    }
  }

  const configuration: ExtractedSetting[] = [];
  const cfgBlocks = Array.isArray(contributes.configuration)
    ? contributes.configuration
    : contributes.configuration && typeof contributes.configuration === 'object'
    ? [contributes.configuration]
    : [];
  for (const block of cfgBlocks) {
    const props = block?.properties;
    if (!props || typeof props !== 'object') continue;
    for (const [key, rawDesc] of Object.entries(props)) {
      if (configuration.length >= 120) break;
      if (!rawDesc || typeof rawDesc !== 'object') continue;
      const typeStr = Array.isArray(rawDesc.type)
        ? String(rawDesc.type[0] || 'string')
        : typeof rawDesc.type === 'string'
        ? rawDesc.type
        : typeof rawDesc.default === 'boolean'
        ? 'boolean'
        : typeof rawDesc.default === 'number'
        ? 'number'
        : 'string';
      configuration.push({
        extensionId: ext.id,
        key,
        type: typeStr,
        default: rawDesc.default,
        description:
          typeof rawDesc.description === 'string'
            ? rawDesc.description.slice(0, 280)
            : typeof rawDesc.markdownDescription === 'string'
            ? rawDesc.markdownDescription.slice(0, 280)
            : undefined,
        enum: Array.isArray(rawDesc.enum)
          ? rawDesc.enum.filter((v): v is string => typeof v === 'string' || typeof v === 'number').map(String).slice(0, 24)
          : undefined,
        scope: typeof rawDesc.scope === 'string' ? rawDesc.scope : undefined,
      });
    }
  }

  const keybindings: ExtractedKeybinding[] = [];
  if (Array.isArray(contributes.keybindings)) {
    for (const kb of contributes.keybindings.slice(0, 60)) {
      if (!kb.command || !kb.key) continue;
      keybindings.push({
        extensionId: ext.id,
        command: kb.command,
        key: kb.key,
        mac: typeof kb.mac === 'string' ? kb.mac : undefined,
        when: typeof kb.when === 'string' ? kb.when : undefined,
      });
    }
  }

  let readme: string | undefined;
  const readmeEntry =
    zip.file('extension/README.md') ||
    zip.file('extension/readme.md') ||
    zip.file('extension/Readme.md');
  if (readmeEntry) {
    const rawReadme = await readmeEntry.async('text');
    readme = rawReadme.slice(0, 60000);
  }

  const iconDataUrl = await readZipIcon(typeof pkg.icon === 'string' ? pkg.icon : undefined);

  const activationEvents = Array.isArray(pkg.activationEvents)
    ? pkg.activationEvents.filter((a): a is string => typeof a === 'string').slice(0, 40)
    : [];
  const hasNodeMain = Boolean(
    (typeof pkg.main === 'string' && pkg.main.trim()) ||
    (typeof pkg.browser === 'string' && pkg.browser.trim())
  );
  const hasWebview =
    views.some((v) => v.containerId.length > 0) &&
    (hasNodeMain || activationEvents.some((e) => e.includes('onView:') || e.includes('onWebviewPanel:')));

  const repoRaw = pkg.repository as string | { url?: string } | undefined;
  const repositoryUrl =
    typeof repoRaw === 'string' ? repoRaw : typeof repoRaw?.url === 'string' ? repoRaw.url : undefined;

  const assets: ExtensionAssets = {
    extensionId: ext.id,
    themes,
    snippets,
    languages,
    commands,
    viewsContainers,
    views,
    configuration,
    keybindings,
    readme,
    iconDataUrl,
    hasNodeMain,
    hasWebview,
    activationEvents,
    repositoryUrl,
    publisher: typeof pkg.publisher === 'string' ? pkg.publisher : ext.namespace,
    extractedAt: Date.now(),
    vsixSizeBytes: arrayBuf.byteLength,
  };
  persistExtensionAssets(ext.id, assets);
  return assets;
}

function readExtensionAssets(extId: string): ExtensionAssets | null {
  const safeId = safeExtId(extId);
  if (!safeId) return null;
  const assetFile = resolveInside(ASSETS_DIR, `${safeId}.json`);
  if (!assetFile || !fs.existsSync(assetFile)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(assetFile, 'utf8')) as Partial<ExtensionAssets>;
    return {
      extensionId: raw.extensionId || extId,
      themes: Array.isArray(raw.themes) ? raw.themes : [],
      snippets: Array.isArray(raw.snippets) ? raw.snippets : [],
      languages: Array.isArray(raw.languages) ? raw.languages : [],
      commands: Array.isArray(raw.commands) ? raw.commands : [],
      viewsContainers: Array.isArray(raw.viewsContainers) ? raw.viewsContainers : [],
      views: Array.isArray(raw.views) ? raw.views : [],
      configuration: Array.isArray(raw.configuration) ? raw.configuration : [],
      keybindings: Array.isArray(raw.keybindings) ? raw.keybindings : [],
      readme: raw.readme,
      iconDataUrl: raw.iconDataUrl,
      hasNodeMain: Boolean(raw.hasNodeMain),
      hasWebview: Boolean(raw.hasWebview),
      activationEvents: Array.isArray(raw.activationEvents) ? raw.activationEvents : [],
      repositoryUrl: raw.repositoryUrl,
      publisher: raw.publisher,
      extractedAt: raw.extractedAt,
      vsixSizeBytes: raw.vsixSizeBytes,
      extractionError: raw.extractionError,
    };
  } catch {
    return null;
  }
}

async function ensureExtensionUnpacked(extId: string): Promise<string | null> {
  const safeId = safeExtId(extId);
  if (!safeId) return null;
  const unpackedDir = resolveInside(UNPACKED_EXT_DIR, safeId);
  if (!unpackedDir) return null;
  const pkgPath = path.join(unpackedDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { main?: string; browser?: string };
      const entry = typeof pkg.main === 'string' && pkg.main.trim()
        ? pkg.main.trim()
        : typeof pkg.browser === 'string' && pkg.browser.trim()
          ? pkg.browser.trim()
          : '';
      if (!entry) return unpackedDir;
      const entryCandidates = [entry, `${entry}.js`, `${entry}/index.js`];
      const hasEntry = entryCandidates.some((rel) => {
        const full = resolveInside(unpackedDir, rel);
        return Boolean(full && fs.existsSync(full));
      });
      if (hasEntry) return unpackedDir;
    } catch {
      // fall through and re-extract corrupted package.json
    }
  }
  const installed = readInstalledExtensions().find((e) => e.id === extId);
  if (!installed) return null;
  try {
    const assets = await extractVsixAssets(installed);
    const list = readInstalledExtensions();
    const idx = list.findIndex((e) => e.id === extId);
    if (idx >= 0) {
      list[idx].themeCount = assets.themes.length;
      list[idx].snippetCount = assets.snippets.length;
      list[idx].languageCount = assets.languages.length;
      list[idx].commandCount = assets.commands.length;
      list[idx].viewCount = assets.views.length;
      list[idx].settingCount = assets.configuration.length;
      list[idx].hasWebview = assets.hasWebview;
      list[idx].hasNodeMain = assets.hasNodeMain;
      list[idx].extractionError = assets.extractionError;
      writeInstalledExtensions(list);
    }
    return fs.existsSync(path.join(unpackedDir, 'package.json')) ? unpackedDir : null;
  } catch {
    return null;
  }
}

const extensionHost = new HeliumExtensionHost({
  workspacesRoot: WORKSPACES_ROOT,
  unpackedRoot: UNPACKED_EXT_DIR,
  storageRoot: EXT_STORAGE_DIR,
  extensionSettingsFile: EXT_SETTINGS_FILE,
  broadcastEvent: (payload) => broadcastAppEvent(payload),
  ensureUnpacked: ensureExtensionUnpacked,
});

function safeBranch(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.startsWith('-') || !/^[a-zA-Z0-9._/-]{1,64}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

async function runGit(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  const result = await execFileAsync('git', args, { cwd, timeout: 10000, maxBuffer: 4 * 1024 * 1024 });
  return { stdout: result.stdout, stderr: result.stderr };
}

function resolveInside(base: string, rel: string): string | null {
  const normalized = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const full = path.resolve(base, normalized);
  if (!full.startsWith(base + path.sep) && full !== base) return null;
  return full;
}

function walkFiles(root: string, base = root): Array<{ path: string; size: number; isBinary: boolean }> {
  const results: Array<{ path: string; size: number; isBinary: boolean }> = [];
  if (!fs.existsSync(root)) return results;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, base));
    } else if (entry.isFile()) {
      const rel = path.relative(base, full).split(path.sep).join('/');
      const stat = fs.statSync(full);
      const isBinary = /\.(erf|irf|wpd|res|ico|png|jpg|jpeg|webp|gif|bmp|wav|fnt)$/i.test(entry.name);
      results.push({ path: rel, size: stat.size, isBinary });
    }
  }
  return results;
}

// Hosted MCP Tool definitions exposed to external AI agents connecting to /mcp
const HELIUM_MCP_TOOLS = [
  {
    name: 'list_workspaces',
    description: 'List all workspace folders currently stored in Helium.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_files',
    description: 'List all files inside a Helium workspace.',
    inputSchema: {
      type: 'object',
      properties: { workspace: { type: 'string', description: 'Workspace folder name' } },
      required: ['workspace'],
    },
  },
  {
    name: 'read_file',
    description: 'Read a UTF-8 text file from a Helium workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        path: { type: 'string', description: 'Relative path inside workspace' },
      },
      required: ['workspace', 'path'],
    },
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a UTF-8 text file inside a Helium workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        path: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['workspace', 'path', 'content'],
    },
  },
  {
    name: 'delete_file',
    description: 'Delete a file from a Helium workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        path: { type: 'string' },
      },
      required: ['workspace', 'path'],
    },
  },
  {
    name: 'search_files',
    description: 'Search text across all files inside a Helium workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        query: { type: 'string' },
      },
      required: ['workspace', 'query'],
    },
  },
];

function isMcpToolAllowed(store: McpStore, toolName: string): boolean {
  if (store.readOnlyMode && (toolName === 'write_file' || toolName === 'delete_file')) return false;
  return store.allowedTools[toolName] !== false;
}

function isMcpWorkspaceAllowed(store: McpStore, ws: string): boolean {
  if (store.allowedWorkspaces.length === 0) return true;
  return store.allowedWorkspaces.includes(ws);
}

function executeHeliumMcpTool(
  store: McpStore,
  name: string,
  args: Record<string, unknown>
): { text: string; isError?: boolean } {
  ensureDirs();
  if (!isMcpToolAllowed(store, name)) {
    return { text: `Tool "${name}" is disabled by Helium MCP permissions.`, isError: true };
  }
  switch (name) {
    case 'list_workspaces': {
      const dirs = fs
        .readdirSync(WORKSPACES_ROOT, { withFileTypes: true })
        .filter((d) => d.isDirectory() && isMcpWorkspaceAllowed(store, d.name))
        .map((d) => d.name);
      return { text: JSON.stringify({ workspaces: dirs }, null, 2) };
    }
    case 'list_files': {
      const ws = safeName(String(args.workspace || ''));
      if (!ws) return { text: 'Invalid workspace name', isError: true };
      if (!isMcpWorkspaceAllowed(store, ws)) return { text: `Access to workspace "${ws}" is blocked by MCP policy.`, isError: true };
      const wsDir = path.join(WORKSPACES_ROOT, ws);
      if (!fs.existsSync(wsDir)) return { text: `Workspace "${ws}" not found`, isError: true };
      return { text: JSON.stringify({ workspace: ws, files: walkFiles(wsDir) }, null, 2) };
    }
    case 'read_file': {
      const ws = safeName(String(args.workspace || ''));
      const rel = String(args.path || '');
      if (!ws || !rel) return { text: 'workspace and path are required', isError: true };
      if (!isMcpWorkspaceAllowed(store, ws)) return { text: `Access to workspace "${ws}" is blocked by MCP policy.`, isError: true };
      const full = resolveInside(path.join(WORKSPACES_ROOT, ws), rel);
      if (!full || !fs.existsSync(full)) return { text: `File "${rel}" not found`, isError: true };
      return { text: fs.readFileSync(full, 'utf8') };
    }
    case 'write_file': {
      const ws = safeName(String(args.workspace || ''));
      const rel = String(args.path || '');
      const content = typeof args.content === 'string' ? args.content : '';
      if (!ws || !rel) return { text: 'workspace and path are required', isError: true };
      if (!isMcpWorkspaceAllowed(store, ws)) return { text: `Access to workspace "${ws}" is blocked by MCP policy.`, isError: true };
      const wsDir = path.join(WORKSPACES_ROOT, ws);
      const full = resolveInside(wsDir, rel);
      if (!full) return { text: 'Invalid relative file path', isError: true };
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
      return { text: `Wrote ${content.length} bytes to ${ws}/${rel}` };
    }
    case 'delete_file': {
      const ws = safeName(String(args.workspace || ''));
      const rel = String(args.path || '');
      if (!ws || !rel) return { text: 'workspace and path are required', isError: true };
      if (!isMcpWorkspaceAllowed(store, ws)) return { text: `Access to workspace "${ws}" is blocked by MCP policy.`, isError: true };
      const full = resolveInside(path.join(WORKSPACES_ROOT, ws), rel);
      if (!full || !fs.existsSync(full)) return { text: `File "${rel}" not found`, isError: true };
      fs.unlinkSync(full);
      return { text: `Deleted ${ws}/${rel}` };
    }
    case 'search_files': {
      const ws = safeName(String(args.workspace || ''));
      const query = String(args.query || '').toLowerCase();
      if (!ws || !query) return { text: 'workspace and query are required', isError: true };
      if (!isMcpWorkspaceAllowed(store, ws)) return { text: `Access to workspace "${ws}" is blocked by MCP policy.`, isError: true };
      const wsDir = path.join(WORKSPACES_ROOT, ws);
      if (!fs.existsSync(wsDir)) return { text: `Workspace "${ws}" not found`, isError: true };
      const matches: Array<{ path: string; line: number; text: string }> = [];
      for (const info of walkFiles(wsDir)) {
        if (info.isBinary) continue;
        const lines = fs.readFileSync(path.join(wsDir, info.path), 'utf8').split('\n');
        lines.forEach((line, idx) => {
          if (line.toLowerCase().includes(query) && matches.length < 100) {
            matches.push({ path: info.path, line: idx + 1, text: line.trim() });
          }
        });
      }
      return { text: JSON.stringify({ matches }, null, 2) };
    }
    default:
      return { text: `Unknown tool: ${name}`, isError: true };
  }
}

async function sendJsonRpc(
  url: string,
  body: Record<string, unknown>,
  authHeader?: string
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (authHeader?.trim()) headers.Authorization = authHeader.trim();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text.trim().startsWith('data:')) {
    const firstData = text.split('\n').find((l) => l.startsWith('data:'));
    if (firstData) json = JSON.parse(firstData.slice(5).trim());
  } else if (text.trim()) {
    json = JSON.parse(text);
  }
  return { status: res.status, json };
}

async function startServer(): Promise<void> {
  ensureDirs();
  const app = express();
  app.use(express.json({ limit: '16mb' }));
  let boundPort = PORT;

  // Allow cross-origin health & collab info checks when used as an Internet Relay from Desktop or web
  app.use((req, res, next) => {
    if (req.path === '/api/health' || req.path === '/api/collab/info') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });

  // When Desktop opens 0.0.0.0 for LAN collaboration, keep sensitive host APIs restricted to loopback
  if (process.env.HELIUM_LOCAL_GUARD === '1') {
    app.use('/api', (req, res, next) => {
      if (isLoopbackRequest(req)) return next();
      if (
        req.path === '/health' ||
        req.path === '/collab/info' ||
        req.path === '/collab/endpoints' ||
        req.path === '/releases' ||
        req.path === '/config'
      ) {
        return next();
      }
      return res.status(403).json({
        error: 'Host workstation endpoints are restricted to local loopback; only live collaboration is shared on the network.',
      });
    });
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'helium', version: readConfig().currentVersion });
  });

  // Hosted MCP Server endpoint: local-only by default (loopback), supports /mcp and custom clean endpointPath
  const handleMcpGet = (req: express.Request, res: express.Response) => {
    const store = readMcpStore();
    if (!store.hostEnabled) {
      return res.status(503).json({ error: 'Helium MCP server is disabled.' });
    }
    if (store.localOnly && !isLoopbackRequest(req)) {
      logMcp('blocked', 'Remote request rejected (local-only mode)', 'error');
      return res.status(403).json({ error: 'Helium MCP server is in local-only mode. Connect from 127.0.0.1 / localhost.' });
    }
    res.json({
      name: 'helium-mcp',
      version: readConfig().currentVersion,
      protocolVersion: '2024-11-05',
      transport: 'streamable-http',
      localOnly: store.localOnly,
      endpointPath: store.endpointPath,
      tools: HELIUM_MCP_TOOLS.filter((t) => isMcpToolAllowed(store, t.name)).map((t) => ({
        name: t.name,
        description: t.description,
      })),
    });
  };

  const handleMcpPost = async (req: express.Request, res: express.Response) => {
    const store = readMcpStore();
    if (!store.hostEnabled) {
      logMcp('blocked', 'Server disabled', 'error');
      return res.status(503).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32000, message: 'Helium MCP server is currently disabled.' },
      });
    }
    if (store.localOnly && !isLoopbackRequest(req)) {
      logMcp('blocked', 'Remote request rejected (local-only mode)', 'error');
      return res.status(403).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32003, message: 'Local-only mode is enabled. Connect from localhost / 127.0.0.1.' },
      });
    }
    if (store.hostToken.trim()) {
      const auth = String(req.headers.authorization || '');
      if (auth !== `Bearer ${store.hostToken.trim()}`) {
        logMcp('auth', 'Unauthorized MCP request rejected', 'error');
        return res.status(401).json({
          jsonrpc: '2.0',
          id: req.body?.id ?? null,
          error: { code: -32001, message: 'Invalid or missing Bearer token.' },
        });
      }
    }

    const { jsonrpc, id, method, params } = req.body || {};
    if (jsonrpc !== '2.0' || typeof method !== 'string') {
      return res.status(400).json({
        jsonrpc: '2.0',
        id: id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      });
    }

    if (method === 'notifications/initialized') {
      logMcp(method, 'Client initialized');
      return res.status(202).end();
    }

    if (method === 'ping') {
      logMcp('ping', 'ok');
      return res.json({ jsonrpc: '2.0', id, result: {} });
    }

    if (method === 'initialize') {
      const clientName = String((params as { clientInfo?: { name?: string } })?.clientInfo?.name || 'agent');
      logMcp('initialize', `Connected: ${clientName}`);
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'helium-mcp', version: readConfig().currentVersion },
        },
      });
    }

    if (method === 'tools/list') {
      const allowed = HELIUM_MCP_TOOLS.filter((t) => isMcpToolAllowed(store, t.name));
      logMcp('tools/list', `${allowed.length}/${HELIUM_MCP_TOOLS.length} tools advertised`);
      return res.json({ jsonrpc: '2.0', id, result: { tools: allowed } });
    }

    if (method === 'tools/call') {
      const p = (params || {}) as { name?: string; arguments?: Record<string, unknown> };
      const toolName = String(p.name || '');
      const toolArgs = p.arguments || {};
      const wsName = typeof toolArgs.workspace === 'string' ? safeName(toolArgs.workspace) : null;
      const relPath = typeof toolArgs.path === 'string' ? toolArgs.path.replace(/\\/g, '/').replace(/^\/+/, '') : undefined;
      const argLine = typeof toolArgs.line === 'number' ? Math.max(1, Math.floor(toolArgs.line)) : 1;

      if (wsName && relPath && (toolName === 'read_file' || toolName === 'write_file' || toolName === 'delete_file')) {
        broadcastAppEvent({
          type: 'mcp:cursor',
          workspace: wsName,
          file: relPath,
          line: argLine,
          tool: toolName,
          action: toolName === 'read_file' ? 'read' : toolName === 'delete_file' ? 'delete' : 'write',
          time: Date.now(),
        });
      }

      if (
        store.requireWriteApproval &&
        isMcpToolAllowed(store, toolName) &&
        (toolName === 'write_file' || toolName === 'delete_file') &&
        wsName &&
        relPath &&
        isMcpWorkspaceAllowed(store, wsName)
      ) {
        const full = resolveInside(path.join(WORKSPACES_ROOT, wsName), relPath);
        if (full) {
          const original = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
          const modified = toolName === 'write_file' ? String(toolArgs.content ?? '') : '';
          logMcp('approval', `Waiting approval: ${toolName} ${wsName}/${relPath}`);
          const approved = await requestMcpApproval(toolName, wsName, relPath, original, modified);
          if (!approved) {
            logMcp('tools/call', `${toolName} rejected/timed out`, 'error');
            return res.json({
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: `Action "${toolName}" on ${wsName}/${relPath} was denied or timed out in Helium.` }],
                isError: true,
              },
            });
          }
        }
      }

      const result = executeHeliumMcpTool(store, toolName, toolArgs);
      if (toolName === 'search_files' && wsName && !result.isError) {
        try {
          const parsed = JSON.parse(result.text) as { matches?: Array<{ path: string; line: number }> };
          const first = parsed.matches?.[0];
          if (first) {
            broadcastAppEvent({
              type: 'mcp:cursor',
              workspace: wsName,
              file: first.path,
              line: first.line,
              tool: toolName,
              action: 'search',
              time: Date.now(),
            });
          }
        } catch {
          // ignore
        }
      }
      logMcp('tools/call', `${toolName}${result.isError ? ' (error)' : ''}`, result.isError ? 'error' : 'ok');
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: result.text }],
          isError: Boolean(result.isError),
        },
      });
    }

    if (method === 'resources/list') {
      const resources: Array<{ uri: string; name: string; mimeType: string }> = [];
      if (isMcpToolAllowed(store, 'read_file')) {
        for (const entry of fs.readdirSync(WORKSPACES_ROOT, { withFileTypes: true })) {
          if (!entry.isDirectory() || !isMcpWorkspaceAllowed(store, entry.name)) continue;
          const wsDir = path.join(WORKSPACES_ROOT, entry.name);
          for (const f of walkFiles(wsDir)) {
            if (f.isBinary) continue;
            resources.push({
              uri: `helium://${entry.name}/${f.path}`,
              name: `${entry.name}/${f.path}`,
              mimeType: 'text/plain',
            });
          }
        }
      }
      logMcp('resources/list', `${resources.length} resource(s)`);
      return res.json({ jsonrpc: '2.0', id, result: { resources } });
    }

    if (method === 'resources/read') {
      const uri = String((params as { uri?: string })?.uri || '');
      const match = /^helium:\/\/([^/]+)\/(.+)$/.exec(uri);
      if (!match) {
        return res.json({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Invalid helium:// resource URI.' },
        });
      }
      const resData = executeHeliumMcpTool(store, 'read_file', { workspace: match[1], path: match[2] });
      if (resData.isError) {
        return res.json({ jsonrpc: '2.0', id, error: { code: -32002, message: resData.text } });
      }
      logMcp('resources/read', uri);
      return res.json({
        jsonrpc: '2.0',
        id,
        result: { contents: [{ uri, mimeType: 'text/plain', text: resData.text }] },
      });
    }

    logMcp(method, 'Method not found', 'error');
    return res.json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  };

  // Mount dynamically on both /mcp and the user's configured clean endpointPath
  app.use((req, res, next) => {
    const store = readMcpStore();
    const isMatch = req.path === '/mcp' || req.path === store.endpointPath;
    if (!isMatch) return next();
    if (req.method === 'GET') return handleMcpGet(req, res);
    if (req.method === 'POST') return handleMcpPost(req, res);
    return next();
  });

  // Local loopback self-test so the UI can verify the local MCP endpoint even when viewed through a proxy
  app.post('/api/mcp/self-test', (_req, res) => {
    const store = readMcpStore();
    if (!store.hostEnabled) {
      return res.status(503).json({ ok: false, error: 'Helium MCP server is currently disabled.' });
    }
    const allowed = HELIUM_MCP_TOOLS.filter((t) => isMcpToolAllowed(store, t.name));
    logMcp('self-test', `Local check passed · ${allowed.length} tools ready`);
    res.json({
      ok: true,
      port: PORT,
      localUrl: `http://127.0.0.1:${PORT}${store.endpointPath}`,
      endpointPath: store.endpointPath,
      localOnly: store.localOnly,
      toolCount: allowed.length,
    });
  });

  // MCP management API for Helium UI
  app.get('/api/mcp', (_req, res) => {
    const store = readMcpStore();
    const envPublicUrl = sanitizePublicBaseUrl(process.env.MCP_PUBLIC_URL || '') || '';
    const effectiveBase = store.localOnly ? `http://127.0.0.1:${PORT}` : (envPublicUrl || store.publicBaseUrl || `http://127.0.0.1:${PORT}`);
    const workspaces = fs
      .readdirSync(WORKSPACES_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    res.json({
      hostEnabled: store.hostEnabled,
      localOnly: store.localOnly,
      port: PORT,
      localUrl: `http://127.0.0.1:${PORT}${store.endpointPath}`,
      hasToken: Boolean(store.hostToken.trim()),
      hostToken: store.hostToken,
      publicBaseUrl: store.publicBaseUrl,
      endpointPath: store.endpointPath,
      envPublicUrl,
      effectiveUrl: `${effectiveBase}${store.endpointPath}`,
      readOnlyMode: store.readOnlyMode,
      requireWriteApproval: store.requireWriteApproval,
      allowedTools: store.allowedTools,
      allowedWorkspaces: store.allowedWorkspaces,
      availableWorkspaces: workspaces,
      tools: HELIUM_MCP_TOOLS,
      servers: store.servers,
      approvals: serializeMcpApprovals(),
      log: mcpActivityLog,
    });
  });

  app.put('/api/mcp/host', (req, res) => {
    const store = readMcpStore();
    if (typeof req.body?.hostEnabled === 'boolean') store.hostEnabled = req.body.hostEnabled;
    if (typeof req.body?.localOnly === 'boolean') store.localOnly = req.body.localOnly;
    if (typeof req.body?.hostToken === 'string') store.hostToken = req.body.hostToken.trim();
    if (typeof req.body?.publicBaseUrl === 'string') {
      const cleaned = sanitizePublicBaseUrl(req.body.publicBaseUrl);
      if (cleaned === null) {
        return res.status(400).json({ error: 'Enter a valid domain URL like https://mcp.yourdomain.com' });
      }
      store.publicBaseUrl = cleaned;
    }
    if (typeof req.body?.endpointPath === 'string') {
      store.endpointPath = sanitizeEndpointPath(req.body.endpointPath);
    }
    if (typeof req.body?.readOnlyMode === 'boolean') store.readOnlyMode = req.body.readOnlyMode;
    if (typeof req.body?.requireWriteApproval === 'boolean') store.requireWriteApproval = req.body.requireWriteApproval;
    if (typeof req.body?.allowedTools === 'object' && req.body.allowedTools) {
      const nextTools: Record<string, boolean> = { ...store.allowedTools };
      for (const tool of HELIUM_MCP_TOOLS) {
        if (typeof req.body.allowedTools[tool.name] === 'boolean') {
          nextTools[tool.name] = req.body.allowedTools[tool.name];
        }
      }
      store.allowedTools = nextTools;
    }
    if (Array.isArray(req.body?.allowedWorkspaces)) {
      store.allowedWorkspaces = req.body.allowedWorkspaces
        .filter((w: unknown): w is string => typeof w === 'string' && Boolean(safeName(w)));
    }
    writeMcpStore(store);
    const envPublicUrl = sanitizePublicBaseUrl(process.env.MCP_PUBLIC_URL || '') || '';
    const effectiveBase = store.localOnly ? `http://127.0.0.1:${PORT}` : (envPublicUrl || store.publicBaseUrl || `http://127.0.0.1:${PORT}`);
    res.json({
      ok: true,
      hostEnabled: store.hostEnabled,
      localOnly: store.localOnly,
      port: PORT,
      localUrl: `http://127.0.0.1:${PORT}${store.endpointPath}`,
      hasToken: Boolean(store.hostToken),
      publicBaseUrl: store.publicBaseUrl,
      endpointPath: store.endpointPath,
      envPublicUrl,
      effectiveUrl: `${effectiveBase}${store.endpointPath}`,
      readOnlyMode: store.readOnlyMode,
      requireWriteApproval: store.requireWriteApproval,
      allowedTools: store.allowedTools,
      allowedWorkspaces: store.allowedWorkspaces,
    });
  });

  app.get('/api/mcp/approvals', (_req, res) => {
    res.json({ approvals: serializeMcpApprovals() });
  });

  app.post('/api/mcp/approvals/:id/approve', (req, res) => {
    const item = pendingMcpApprovals.get(req.params.id);
    if (!item) return res.status(404).json({ error: 'Approval request not found or expired.' });
    clearTimeout(item.timer);
    pendingMcpApprovals.delete(req.params.id);
    item.resolve(true);
    broadcastMcpApprovals();
    res.json({ ok: true });
  });

  app.post('/api/mcp/approvals/:id/reject', (req, res) => {
    const item = pendingMcpApprovals.get(req.params.id);
    if (!item) return res.status(404).json({ error: 'Approval request not found or expired.' });
    clearTimeout(item.timer);
    pendingMcpApprovals.delete(req.params.id);
    item.resolve(false);
    broadcastMcpApprovals();
    res.json({ ok: true });
  });

  app.post('/api/mcp/servers', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const transport = req.body?.transport === 'sse' ? 'sse' : 'http';
    const authHeader = typeof req.body?.authHeader === 'string' ? req.body.authHeader.trim() : '';

    if (!name || !url) return res.status(400).json({ error: 'Name and URL are required.' });
    if (!isAllowedRemoteUrl(url)) return res.status(400).json({ error: 'Enter a valid http:// or https:// MCP server URL.' });

    const store = readMcpStore();
    const entry: McpServerEntry = {
      id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
      name,
      url,
      transport,
      enabled: true,
      authHeader: authHeader || undefined,
      status: 'disconnected',
      tools: [],
    };
    store.servers.push(entry);
    writeMcpStore(store);
    res.json({ ok: true, server: entry, servers: store.servers });
  });

  app.delete('/api/mcp/servers/:id', (req, res) => {
    const store = readMcpStore();
    store.servers = store.servers.filter((s) => s.id !== req.params.id);
    writeMcpStore(store);
    res.json({ ok: true, servers: store.servers });
  });

  app.post('/api/mcp/servers/:id/connect', async (req, res) => {
    const store = readMcpStore();
    const srv = store.servers.find((s) => s.id === req.params.id);
    if (!srv) return res.status(404).json({ error: 'MCP server not found.' });
    if (!isAllowedRemoteUrl(srv.url)) return res.status(400).json({ error: 'Blocked MCP server URL.' });

    try {
      const initRes = await sendJsonRpc(
        srv.url,
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'helium', version: readConfig().currentVersion },
          },
        },
        srv.authHeader
      );
      if (initRes.status >= 400 || initRes.json.error) {
        throw new Error(
          String((initRes.json.error as { message?: string })?.message || `HTTP ${initRes.status}`)
        );
      }
      const serverInfo = (initRes.json.result as { serverInfo?: { name: string; version?: string } })?.serverInfo;

      const listRes = await sendJsonRpc(
        srv.url,
        { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
        srv.authHeader
      );
      const tools = ((listRes.json.result as { tools?: McpServerEntry['tools'] })?.tools) || [];

      srv.status = 'connected';
      srv.lastError = undefined;
      srv.serverInfo = serverInfo || { name: srv.name };
      srv.tools = tools;
      srv.lastCheckedAt = Date.now();
      writeMcpStore(store);
      res.json({ ok: true, server: srv, servers: store.servers });
    } catch (err) {
      srv.status = 'error';
      srv.lastError = err instanceof Error ? err.message : 'Failed to connect';
      srv.lastCheckedAt = Date.now();
      writeMcpStore(store);
      res.status(502).json({ error: srv.lastError, server: srv, servers: store.servers });
    }
  });

  app.post('/api/mcp/servers/:id/call', async (req, res) => {
    const store = readMcpStore();
    const srv = store.servers.find((s) => s.id === req.params.id);
    if (!srv) return res.status(404).json({ error: 'MCP server not found.' });
    const toolName = String(req.body?.name || '');
    const args = typeof req.body?.arguments === 'object' && req.body.arguments ? req.body.arguments : {};
    try {
      const rpc = await sendJsonRpc(
        srv.url,
        { jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: toolName, arguments: args } },
        srv.authHeader
      );
      res.json({ ok: true, response: rpc.json });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Tool call failed' });
    }
  });

  // Config endpoints (release repo, version, auto-update toggle)
  app.get('/api/config', (_req, res) => {
    res.json(readConfig());
  });

  app.put('/api/config', (req, res) => {
    const current = readConfig();
    const nextRepoRaw = typeof req.body?.releaseRepo === 'string' ? req.body.releaseRepo : current.releaseRepo;
    let cleanedRepo = current.releaseRepo || DEFAULT_RELEASE_REPO;
    if (nextRepoRaw.trim()) {
      const valid = safeRepo(nextRepoRaw);
      if (!valid) {
        return res.status(400).json({ error: 'Invalid release repository.' });
      }
      cleanedRepo = valid;
    }
    const next: HeliumConfig = {
      releaseRepo: cleanedRepo,
      currentVersion:
        typeof req.body?.currentVersion === 'string' && req.body.currentVersion.trim()
          ? req.body.currentVersion.trim().slice(0, 32)
          : current.currentVersion,
      autoCheckUpdates:
        typeof req.body?.autoCheckUpdates === 'boolean' ? req.body.autoCheckUpdates : current.autoCheckUpdates,
      autoDownloadUpdates:
        typeof req.body?.autoDownloadUpdates === 'boolean'
          ? req.body.autoDownloadUpdates
          : current.autoDownloadUpdates,
      includePrereleases:
        typeof req.body?.includePrereleases === 'boolean' ? req.body.includePrereleases : current.includePrereleases,
    };
    writeConfig(next);
    res.json(next);
  });

  // Live GitHub Releases API proxy
  app.get('/api/releases', async (req, res) => {
    const cfg = readConfig();
    const rawRepo = typeof req.query.repo === 'string' && req.query.repo.trim() ? req.query.repo : cfg.releaseRepo;
    const repo = safeRepo(rawRepo);
    if (!repo) {
      return res.status(400).json({
        error: 'No valid GitHub repository configured. Set owner/repo (e.g. nausea-intended/helium) in Releases.',
      });
    }

    const repoUrl = `https://github.com/${repo}`;
    const newReleaseUrl = `${repoUrl}/releases/new`;

    try {
      const ghRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Helium-IDE/1.0',
          ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
        },
      });
      if (!ghRes.ok) {
        const text =
          ghRes.status === 404
            ? `Repository "${repo}" was not found or is private on GitHub.`
            : ghRes.status === 403
              ? 'GitHub API rate limit reached. Try again shortly or set GITHUB_TOKEN.'
              : `GitHub API returned HTTP ${ghRes.status}.`;
        return res.status(ghRes.status).json({
          error: text,
          repo,
          repoUrl,
          newReleaseUrl,
          repoFound: ghRes.status !== 404,
          currentVersion: cfg.currentVersion,
          releases: [],
        });
      }
      const data = (await ghRes.json()) as Array<{
        id: number;
        tag_name: string;
        name: string;
        body: string;
        draft: boolean;
        prerelease: boolean;
        published_at: string;
        html_url: string;
        assets: Array<{ name: string; size: number; download_count: number; browser_download_url: string }>;
      }>;

      const releases = data
        .filter((r) => !r.draft)
        .map((r) => ({
          id: r.id,
          tagName: r.tag_name,
          name: r.name || r.tag_name,
          body: r.body || '',
          prerelease: Boolean(r.prerelease),
          publishedAt: r.published_at,
          htmlUrl: r.html_url,
          assets: (r.assets || []).map((a) => ({
            name: a.name,
            size: a.size,
            downloadCount: a.download_count,
            downloadUrl: a.browser_download_url,
          })),
        }));

      res.json({
        repo,
        repoUrl,
        newReleaseUrl,
        repoFound: true,
        currentVersion: cfg.currentVersion,
        releases,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `Failed to contact GitHub: ${err.message}` : 'Failed to contact GitHub Releases.',
        repo,
        repoUrl,
        newReleaseUrl,
      });
    }
  });

  // Live Open VSX Registry API proxy
  app.get('/api/extensions/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const size = Math.min(30, Math.max(6, Number(req.query.size) || 20));
    const url = `https://open-vsx.org/api/-/search?query=${encodeURIComponent(q)}&size=${size}&sortBy=downloadCount&sortOrder=desc`;
    try {
      const ovxRes = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Helium-IDE/1.0' },
      });
      if (!ovxRes.ok) {
        return res.status(ovxRes.status).json({ error: `Open VSX Registry returned HTTP ${ovxRes.status}.` });
      }
      const payload = (await ovxRes.json()) as {
        extensions?: Array<{
          namespace: string;
          name: string;
          displayName?: string;
          description?: string;
          version: string;
          downloadCount?: number;
          averageRating?: number;
          files?: { icon?: string; download?: string };
        }>;
      };
      const extensions = (payload.extensions || []).map((ext) => ({
        id: `${ext.namespace}.${ext.name}`,
        namespace: ext.namespace,
        name: ext.name,
        displayName: ext.displayName || ext.name,
        description: ext.description || '',
        version: ext.version,
        downloadCount: ext.downloadCount ?? 0,
        averageRating: ext.averageRating ?? null,
        iconUrl: ext.files?.icon || undefined,
        downloadUrl: ext.files?.download || undefined,
        openVsxUrl: `https://open-vsx.org/extension/${encodeURIComponent(ext.namespace)}/${encodeURIComponent(ext.name)}`,
      }));
      res.json({ extensions });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `Open VSX lookup failed: ${err.message}` : 'Failed to reach Open VSX Registry.',
      });
    }
  });

  app.get('/api/extensions/installed', (_req, res) => {
    res.json({ extensions: readInstalledExtensions() });
  });

  app.get('/api/extensions/assets', (_req, res) => {
    const enabledIds = new Set(readInstalledExtensions().filter((e) => e.enabled).map((e) => e.id));
    const themes: ExtractedTheme[] = [];
    const snippets: ExtractedSnippet[] = [];
    const languages: ExtractedLanguage[] = [];
    const commands: ExtractedCommand[] = [];
    const viewsContainers: ExtractedViewContainer[] = [];
    const views: ExtractedView[] = [];
    const configuration: ExtractedSetting[] = [];
    const keybindings: ExtractedKeybinding[] = [];
    for (const id of enabledIds) {
      const assets = readExtensionAssets(id);
      if (!assets) continue;
      themes.push(...assets.themes);
      snippets.push(...assets.snippets);
      languages.push(...assets.languages);
      commands.push(...assets.commands);
      viewsContainers.push(...assets.viewsContainers);
      views.push(...assets.views);
      configuration.push(...assets.configuration);
      keybindings.push(...assets.keybindings);
    }
    res.json({ themes, snippets, languages, commands, viewsContainers, views, configuration, keybindings });
  });

  app.get('/api/extensions/assets/:id', (req, res) => {
    const assets = readExtensionAssets(req.params.id);
    if (!assets) return res.status(404).json({ error: 'No extracted assets found for this extension.' });
    res.json({ assets });
  });

  app.get('/api/extensions/settings', (_req, res) => {
    res.json({ settings: readExtensionSettings() });
  });

  app.put('/api/extensions/settings', (req, res) => {
    const current = readExtensionSettings();
    const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    if (key) {
      current[key] = req.body.value;
    } else if (req.body?.settings && typeof req.body.settings === 'object') {
      Object.assign(current, req.body.settings);
    } else {
      return res.status(400).json({ error: 'Provide key/value or settings object.' });
    }
    writeExtensionSettings(current);
    res.json({ ok: true, settings: current });
  });

  app.post('/api/extensions/install', async (req, res) => {
    const ext = req.body;
    if (!ext || typeof ext.id !== 'string' || typeof ext.namespace !== 'string' || typeof ext.name !== 'string') {
      return res.status(400).json({ error: 'Invalid extension metadata.' });
    }
    const list = readInstalledExtensions();
    const record: InstalledExtension = {
      id: ext.id,
      namespace: ext.namespace,
      name: ext.name,
      displayName: typeof ext.displayName === 'string' ? ext.displayName : ext.name,
      version: typeof ext.version === 'string' ? ext.version : '0.0.0',
      description: typeof ext.description === 'string' ? ext.description : '',
      iconUrl: typeof ext.iconUrl === 'string' ? ext.iconUrl : undefined,
      downloadUrl: typeof ext.downloadUrl === 'string' ? ext.downloadUrl : undefined,
      openVsxUrl: typeof ext.openVsxUrl === 'string' ? ext.openVsxUrl : undefined,
      enabled: typeof ext.enabled === 'boolean' ? ext.enabled : true,
      installedAt: Date.now(),
      themeCount: 0,
      snippetCount: 0,
      languageCount: 0,
      commandCount: 0,
      viewCount: 0,
      settingCount: 0,
      hasWebview: false,
      hasNodeMain: false,
    };
    let warning: string | undefined;
    try {
      const extracted = await extractVsixAssets(record);
      record.themeCount = extracted.themes.length;
      record.snippetCount = extracted.snippets.length;
      record.languageCount = extracted.languages.length;
      record.commandCount = extracted.commands.length;
      record.viewCount = extracted.views.length;
      record.settingCount = extracted.configuration.length;
      record.hasWebview = extracted.hasWebview;
      record.hasNodeMain = extracted.hasNodeMain;
      record.extractionError = extracted.extractionError;
      if (extracted.extractionError) warning = extracted.extractionError;
    } catch (err) {
      warning = err instanceof Error ? err.message : 'VSIX extraction failed.';
      record.extractionError = warning;
    }
    const existsIdx = list.findIndex((i) => i.id === record.id);
    if (existsIdx >= 0) list[existsIdx] = record;
    else list.unshift(record);
    writeInstalledExtensions(list);

    let runtimeSummary = extensionHost.getExtensionSummary(record.id);
    if (record.enabled && !record.extractionError) {
      runtimeSummary = await extensionHost.activateExtension(record.id);
    }

    res.json({
      ok: true,
      extensions: list,
      warning,
      runtime: runtimeSummary,
      themeCount: record.themeCount,
      snippetCount: record.snippetCount,
      commandCount: record.commandCount,
      viewCount: record.viewCount,
      settingCount: record.settingCount,
      languageCount: record.languageCount,
    });
  });

  app.post('/api/extensions/installed/:id/load-assets', async (req, res) => {
    const list = readInstalledExtensions();
    const item = list.find((e) => e.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Extension not installed.' });
    try {
      await extensionHost.deactivateExtension(item.id);
      const extracted = await extractVsixAssets(item);
      item.themeCount = extracted.themes.length;
      item.snippetCount = extracted.snippets.length;
      item.languageCount = extracted.languages.length;
      item.commandCount = extracted.commands.length;
      item.viewCount = extracted.views.length;
      item.settingCount = extracted.configuration.length;
      item.hasWebview = extracted.hasWebview;
      item.hasNodeMain = extracted.hasNodeMain;
      item.extractionError = extracted.extractionError;
      writeInstalledExtensions(list);
      const runtime = item.enabled && !extracted.extractionError ? await extensionHost.activateExtension(item.id) : null;
      res.json({
        ok: true,
        extensions: list,
        warning: extracted.extractionError,
        runtime,
        themeCount: item.themeCount,
        snippetCount: item.snippetCount,
        commandCount: item.commandCount,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to extract VSIX assets.';
      item.extractionError = msg;
      writeInstalledExtensions(list);
      res.status(502).json({ error: msg });
    }
  });

  app.patch('/api/extensions/installed/:id', async (req, res) => {
    const list = readInstalledExtensions();
    const item = list.find((e) => e.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Extension not installed.' });
    if (typeof req.body?.enabled === 'boolean') item.enabled = req.body.enabled;
    writeInstalledExtensions(list);
    if (item.enabled) {
      await extensionHost.activateExtension(item.id);
    } else {
      await extensionHost.deactivateExtension(item.id);
    }
    res.json({ ok: true, extensions: list, runtime: extensionHost.getExtensionSummary(item.id) });
  });

  app.delete('/api/extensions/installed/:id', async (req, res) => {
    await extensionHost.deactivateExtension(req.params.id);
    const next = readInstalledExtensions().filter((e) => e.id !== req.params.id);
    writeInstalledExtensions(next);
    const safeId = safeExtId(req.params.id);
    if (safeId) {
      const assetFile = resolveInside(ASSETS_DIR, `${safeId}.json`);
      if (assetFile && fs.existsSync(assetFile)) fs.unlinkSync(assetFile);
      const unpackedDir = resolveInside(UNPACKED_EXT_DIR, safeId);
      if (unpackedDir && fs.existsSync(unpackedDir)) fs.rmSync(unpackedDir, { recursive: true, force: true });
    }
    res.json({ ok: true, extensions: next });
  });

  // Live VS Code Extension Host runtime routes
  app.post('/api/extensions/runtime/context', (req, res) => {
    const workspace = typeof req.body?.workspace === 'string' ? req.body.workspace : '';
    const activeFile = typeof req.body?.activeFile === 'string' ? req.body.activeFile : undefined;
    const openFiles = Array.isArray(req.body?.openFiles) ? req.body.openFiles.filter((f: unknown): f is string => typeof f === 'string') : undefined;
    extensionHost.setWorkspaceContext({ workspace, activeFile, openFiles });
    res.json({ ok: true });
  });

  app.get('/api/extensions/runtime/status', (_req, res) => {
    res.json({ extensions: extensionHost.getAllRuntimeSummaries() });
  });

  app.post('/api/extensions/runtime/format', async (req, res) => {
    const filePath = typeof req.body?.path === 'string' ? req.body.path : '';
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    if (!filePath) return res.status(400).json({ error: 'path is required' });
    const result = await extensionHost.formatDocument(filePath, content);
    res.json(result);
  });

  app.post('/api/extensions/runtime/:id/activate', async (req, res) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).json({ error: 'Invalid extension id' });
    const summary = await extensionHost.activateExtension(safeId);
    res.json({ ok: !summary.error, runtime: summary });
  });

  app.post('/api/extensions/runtime/:id/resolve-view', async (req, res) => {
    const safeId = safeExtId(req.params.id);
    const viewId = typeof req.body?.viewId === 'string' ? req.body.viewId : '';
    if (!safeId || !viewId) return res.status(400).json({ error: 'Extension id and viewId are required' });
    const out = await extensionHost.resolveWebviewView(safeId, viewId);
    if (out.error && !out.html) {
      return res.status(500).json({ ok: false, error: out.error });
    }
    res.json({ ok: true, viewId, hasHtml: Boolean(out.html), title: out.title, runtime: extensionHost.getExtensionSummary(safeId) });
  });

  app.post('/api/extensions/runtime/:id/command', async (req, res) => {
    const safeId = safeExtId(req.params.id);
    const command = typeof req.body?.command === 'string' ? req.body.command : '';
    const args = Array.isArray(req.body?.args) ? req.body.args : [];
    if (!safeId || !command) return res.status(400).json({ error: 'command is required' });
    const result = await extensionHost.executeCommand(safeId, command, args);
    res.status(result.ok ? 200 : 500).json(result);
  });

  app.post('/api/extensions/runtime/:id/message', async (req, res) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).json({ error: 'Invalid extension id' });
    const targetKind = req.body?.targetKind === 'panel' ? 'panel' : 'view';
    const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId : '';
    const afterSeq = typeof req.body?.afterSeq === 'number' && Number.isFinite(req.body.afterSeq) ? req.body.afterSeq : 0;
    const result = await extensionHost.postMessageFromWebview(safeId, targetKind, targetId, req.body?.message, afterSeq);
    res.json(result);
  });

  app.get('/api/extensions/runtime/:id/drain', (req, res) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).json({ error: 'Invalid extension id' });
    const targetKind = req.query.targetKind === 'panel' ? 'panel' : 'view';
    const targetId = typeof req.query.targetId === 'string' ? req.query.targetId : '';
    const afterSeq = Number(req.query.afterSeq || 0) || 0;
    const messages = extensionHost.drainPendingWebviewMessages(safeId, targetKind, targetId, afterSeq);
    res.json({ messages });
  });

  app.get('/api/extensions/runtime/:id/events', (req, res) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).send('Invalid extension id');
    const targetKind = req.query.targetKind === 'panel' ? 'panel' : 'view';
    const targetId = typeof req.query.targetId === 'string' ? req.query.targetId : '';
    const afterSeq = Number(req.query.afterSeq || 0) || 0;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const unsubscribe = extensionHost.subscribeWebviewEvents(
      safeId,
      targetKind,
      targetId,
      (item) => {
        try {
          res.write(`data: ${JSON.stringify(item)}\n\n`);
        } catch {
          // ignore closed socket
        }
      },
      afterSeq
    );

    const pingTimer = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // ignore
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(pingTimer);
      unsubscribe();
    });
  });

  const extRuntimeDiags: Array<{
    ts: number;
    extId: string;
    kind: string;
    detail: unknown;
  }> = [];
  const pushExtDiag = (extId: string, kind: string, detail: unknown) => {
    extRuntimeDiags.unshift({ ts: Date.now(), extId, kind, detail });
    if (extRuntimeDiags.length > 50) extRuntimeDiags.length = 50;
  };
  const runtimeGzipCache = new Map<string, { mtimeMs: number; size: number; gz: Buffer }>();
  const MIME_BY_EXT: Record<string, string> = {
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.cjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.wasm': 'application/wasm',
    '.map': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
  };
  const GZIP_EXTS = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.json', '.svg', '.map', '.txt']);

  app.get('/api/extensions/runtime/diag', (_req, res) => {
    res.json({ events: extRuntimeDiags });
  });

  app.post('/api/extensions/runtime/:id/diag', (req, res) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).json({ error: 'Invalid extension id' });
    pushExtDiag(safeId, 'webview-diag', req.body || {});
    res.json({ ok: true });
  });

  app.get('/api/extensions/webview-bridge.js', (req, res) => {
    const extId = typeof req.query.extId === 'string' ? req.query.extId : '';
    const kind = req.query.kind === 'panel' ? 'panel' : 'view';
    const targetId = typeof req.query.targetId === 'string' ? req.query.targetId : '';
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buildWebviewBridgeScript(extId, kind, targetId));
  });

  const serveWebviewHtml = (req: express.Request, res: express.Response, targetKind: 'view' | 'panel', targetId: string) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).send('Invalid extension id');
    const rawHtml = extensionHost.getWebviewHtml(safeId, targetKind, targetId);
    pushExtDiag(safeId, 'serve-html', { targetKind, targetId, bytes: rawHtml ? rawHtml.length : 0 });
    if (!rawHtml) {
      return res.status(404).send('<!doctype html><html><body style="background:#181818;color:#9d9d9d;font-family:system-ui;padding:24px;font-size:13px;">Extension webview has not rendered HTML yet.</body></html>');
    }
    const themeVars: Record<string, string> = {
      '--vscode-font-family': '"Segoe UI", system-ui, sans-serif',
      '--vscode-font-size': '13px',
      '--vscode-font-weight': '400',
      '--vscode-editor-font-family': '"JetBrains Mono", Consolas, monospace',
      '--vscode-editor-font-size': '13px',
      '--vscode-foreground': '#cccccc',
      '--vscode-disabledForeground': '#7a7a7a',
      '--vscode-descriptionForeground': '#9d9d9d',
      '--vscode-errorForeground': '#f48771',
      '--vscode-icon-foreground': '#cccccc',
      '--vscode-editor-background': '#1f1f1f',
      '--vscode-editor-foreground': '#cccccc',
      '--vscode-editorWidget-background': '#252526',
      '--vscode-editorWidget-border': '#3c3c3c',
      '--vscode-sideBar-background': '#181818',
      '--vscode-sideBar-foreground': '#cccccc',
      '--vscode-sideBarSectionHeader-background': '#222222',
      '--vscode-input-background': '#313131',
      '--vscode-input-foreground': '#ffffff',
      '--vscode-input-border': '#3c3c3c',
      '--vscode-input-placeholderForeground': '#8a8a8a',
      '--vscode-dropdown-background': '#313131',
      '--vscode-dropdown-foreground': '#cccccc',
      '--vscode-dropdown-border': '#3c3c3c',
      '--vscode-checkbox-background': '#313131',
      '--vscode-checkbox-border': '#3c3c3c',
      '--vscode-focusBorder': '#0078d4',
      '--vscode-button-background': '#0078d4',
      '--vscode-button-foreground': '#ffffff',
      '--vscode-button-hoverBackground': '#1f8ad2',
      '--vscode-button-secondaryBackground': '#313131',
      '--vscode-button-secondaryForeground': '#cccccc',
      '--vscode-button-secondaryHoverBackground': '#3e3e42',
      '--vscode-badge-background': '#0078d4',
      '--vscode-badge-foreground': '#ffffff',
      '--vscode-list-hoverBackground': '#2a2d2e',
      '--vscode-list-activeSelectionBackground': '#04395e',
      '--vscode-list-activeSelectionForeground': '#ffffff',
      '--vscode-list-inactiveSelectionBackground': '#2a2d2e',
      '--vscode-panel-border': '#2b2b2b',
      '--vscode-widget-border': '#2b2b2b',
      '--vscode-toolbar-hoverBackground': '#2a2d2e',
      '--vscode-scrollbarSlider-background': 'rgba(121, 121, 121, 0.35)',
      '--vscode-scrollbarSlider-hoverBackground': 'rgba(121, 121, 121, 0.55)',
      '--vscode-scrollbarSlider-activeBackground': 'rgba(191, 191, 191, 0.45)',
      '--vscode-textLink-foreground': '#3794ff',
      '--vscode-textLink-activeForeground': '#3794ff',
      '--vscode-textCodeBlock-background': '#252526',
      '--vscode-keybindingLabel-background': 'rgba(128, 128, 128, 0.17)',
      '--vscode-keybindingLabel-foreground': '#cccccc',
      '--vscode-keybindingLabel-border': 'rgba(51, 51, 51, 0.6)',
      '--vscode-charts-blue': '#3794ff',
      '--vscode-charts-green': '#89d185',
      '--vscode-charts-red': '#f48771',
      '--vscode-charts-yellow': '#cca700',
    };
    const finalHtml = injectWebviewBridgeHtml(rawHtml, safeId, targetKind, targetId, themeVars);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(finalHtml);
  };

  app.get('/api/extensions/runtime/:id/webview/:viewId', async (req, res) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).send('Invalid extension id');
    if (!extensionHost.getWebviewHtml(safeId, 'view', req.params.viewId)) {
      await extensionHost.resolveWebviewView(safeId, req.params.viewId);
    }
    serveWebviewHtml(req, res, 'view', req.params.viewId);
  });

  app.get('/api/extensions/runtime/:id/panel/:panelId', (req, res) => {
    serveWebviewHtml(req, res, 'panel', req.params.panelId);
  });

  app.get('/api/extensions/runtime-file/:id/*', (req, res) => {
    const safeId = safeExtId(req.params.id);
    if (!safeId) return res.status(400).send('Invalid extension id');
    const extDir = resolveInside(UNPACKED_EXT_DIR, safeId);
    if (!extDir || !fs.existsSync(extDir)) return res.status(404).send('Extension files not unpacked');
    const rel = decodeURIComponent(String((req.params as Record<string, string>)[0] || ''));
    const target = resolveInside(extDir, rel);
    if (!target || !fs.existsSync(target)) {
      pushExtDiag(safeId, 'missing-file', { rel });
      return res.status(404).send('File not found');
    }
    const stat = fs.statSync(target);
    if (!stat.isFile()) {
      pushExtDiag(safeId, 'not-a-file', { rel });
      return res.status(404).send('File not found');
    }
    const ext = path.extname(target).toLowerCase();
    if (MIME_BY_EXT[ext]) {
      res.setHeader('Content-Type', MIME_BY_EXT[ext]);
    }
    res.setHeader('Cache-Control', 'public, max-age=300');

    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (GZIP_EXTS.has(ext) && stat.size > 1024 && /\bgzip\b/i.test(acceptEnc)) {
      let cached = runtimeGzipCache.get(target);
      if (!cached || cached.mtimeMs !== stat.mtimeMs || cached.size !== stat.size) {
        const raw = fs.readFileSync(target);
        const gz = zlib.gzipSync(raw, { level: 6 });
        if (runtimeGzipCache.size > 40) runtimeGzipCache.clear();
        cached = { mtimeMs: stat.mtimeMs, size: stat.size, gz };
        runtimeGzipCache.set(target, cached);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(cached.gz.byteLength));
      return res.send(cached.gz);
    }

    res.sendFile(target);
  });

  // Real disk workspaces
  app.get('/api/workspaces', (_req, res) => {
    ensureDirs();
    const dirs = fs
      .readdirSync(WORKSPACES_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        const wsDir = path.join(WORKSPACES_ROOT, d.name);
        const files = walkFiles(wsDir);
        const stat = fs.statSync(wsDir);
        return { name: d.name, fileCount: files.length, updatedAt: stat.mtimeMs };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ workspaces: dirs });
  });

  app.get('/api/workspaces/:name', (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    if (!fs.existsSync(wsDir)) return res.status(404).json({ error: 'Workspace not found' });

    const files = walkFiles(wsDir).map((info) => {
      const full = path.join(wsDir, info.path);
      if (info.isBinary) {
        return { path: info.path, content: '', binaryBase64: fs.readFileSync(full).toString('base64'), updatedAt: fs.statSync(full).mtimeMs };
      }
      return { path: info.path, content: fs.readFileSync(full, 'utf8'), updatedAt: fs.statSync(full).mtimeMs };
    });
    res.json({ name, files });
  });

  app.put('/api/workspaces/:name/file', (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const relPath = typeof req.body?.path === 'string' ? req.body.path : '';
    if (!relPath) return res.status(400).json({ error: 'Missing file path' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    const full = resolveInside(wsDir, relPath);
    if (!full) return res.status(400).json({ error: 'Invalid relative path' });
    fs.mkdirSync(path.dirname(full), { recursive: true });
    if (typeof req.body?.binaryBase64 === 'string') {
      fs.writeFileSync(full, Buffer.from(req.body.binaryBase64, 'base64'));
    } else if (typeof req.body?.content === 'string') {
      fs.writeFileSync(full, req.body.content, 'utf8');
    } else {
      return res.status(400).json({ error: 'Expected content or binaryBase64' });
    }
    res.json({ ok: true, path: relPath });
  });

  app.delete('/api/workspaces/:name/file', (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const relPath = typeof req.query.path === 'string' ? req.query.path : '';
    const full = resolveInside(path.join(WORKSPACES_ROOT, name), relPath);
    if (!full || !fs.existsSync(full)) return res.status(404).json({ error: 'File not found' });
    fs.unlinkSync(full);
    res.json({ ok: true });
  });

  app.post('/api/workspaces/:name/rename', (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const oldPath = typeof req.body?.oldPath === 'string' ? req.body.oldPath : '';
    const newPath = typeof req.body?.newPath === 'string' ? req.body.newPath : '';
    if (!oldPath || !newPath) return res.status(400).json({ error: 'Missing oldPath or newPath' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    const fullOld = resolveInside(wsDir, oldPath);
    const fullNew = resolveInside(wsDir, newPath);
    if (!fullOld || !fullNew || !fs.existsSync(fullOld)) return res.status(400).json({ error: 'Invalid paths' });
    fs.mkdirSync(path.dirname(fullNew), { recursive: true });
    fs.renameSync(fullOld, fullNew);
    res.json({ ok: true, oldPath, newPath });
  });

  app.post('/api/workspaces/:name/mkdir', (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const relPath = typeof req.body?.path === 'string' ? req.body.path : '';
    if (!relPath) return res.status(400).json({ error: 'Missing folder path' });
    const full = resolveInside(path.join(WORKSPACES_ROOT, name), relPath);
    if (!full) return res.status(400).json({ error: 'Invalid folder path' });
    fs.mkdirSync(full, { recursive: true });
    res.json({ ok: true, path: relPath });
  });

  app.delete('/api/workspaces/:name', (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    if (fs.existsSync(wsDir)) fs.rmSync(wsDir, { recursive: true, force: true });
    res.json({ ok: true });
  });

  // Real Source Control (Git) API routes using execFile (no shell interpolation)
  app.get('/api/git/:name/status', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    if (!fs.existsSync(wsDir)) return res.json({ isRepo: false, branch: '', branches: [], changes: [] });
    if (!fs.existsSync(path.join(wsDir, '.git'))) {
      return res.json({ isRepo: false, branch: '', branches: [], changes: [] });
    }
    try {
      const { stdout } = await runGit(wsDir, ['status', '--porcelain=v1', '-b', '-uall']);
      const lines = stdout.split('\n').filter(Boolean);
      let branch = 'HEAD';
      const changes: Array<{ path: string; index: string; worktree: string; status: string }> = [];
      for (const line of lines) {
        if (line.startsWith('## ')) {
          const raw = line.slice(3).trim();
          branch = raw.replace(/^No commits yet on /, '').split('...')[0].trim() || 'HEAD';
          continue;
        }
        const index = line[0] || ' ';
        const worktree = line[1] || ' ';
        const filePath = line.slice(3).trim().split(' -> ').pop() || line.slice(3).trim();
        let status = 'M';
        if (index === '?' && worktree === '?') status = 'U';
        else if (index === 'A' || worktree === 'A') status = 'A';
        else if (index === 'D' || worktree === 'D') status = 'D';
        changes.push({ path: filePath, index, worktree, status });
      }
      let branches: string[] = [];
      try {
        const br = await runGit(wsDir, ['branch', '--format=%(refname:short)']);
        branches = br.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
      } catch {
        branches = branch ? [branch] : [];
      }
      if (branch && !branches.includes(branch)) branches.unshift(branch);
      res.json({ isRepo: true, branch, branches, changes });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Git status failed' });
    }
  });

  app.post('/api/git/:name/init', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    fs.mkdirSync(wsDir, { recursive: true });
    try {
      await runGit(wsDir, ['init', '-b', 'main']);
    } catch {
      await runGit(wsDir, ['init']);
    }
    res.json({ ok: true });
  });

  app.get('/api/git/:name/diff', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const relPath = typeof req.query.path === 'string' ? req.query.path : '';
    const staged = req.query.staged === '1';
    const wsDir = path.join(WORKSPACES_ROOT, name);
    const full = resolveInside(wsDir, relPath);
    if (!full) return res.status(400).json({ error: 'Invalid path' });
    const gitPath = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    let original = '';
    let modified = '';
    try {
      const ref = staged ? `HEAD:${gitPath}` : `HEAD:${gitPath}`;
      const r = await runGit(wsDir, ['show', ref]);
      original = r.stdout;
    } catch {
      original = '';
    }
    if (staged) {
      try {
        const r = await runGit(wsDir, ['show', `:${gitPath}`]);
        modified = r.stdout;
      } catch {
        modified = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
      }
    } else {
      modified = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
    }
    res.json({ path: gitPath, original, modified });
  });

  app.post('/api/git/:name/stage', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    try {
      if (req.body?.all) {
        await runGit(wsDir, ['add', '-A']);
      } else {
        const relPath = typeof req.body?.path === 'string' ? req.body.path : '';
        if (!relPath || !resolveInside(wsDir, relPath)) return res.status(400).json({ error: 'Invalid path' });
        await runGit(wsDir, ['add', '--', relPath]);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Git stage failed' });
    }
  });

  app.post('/api/git/:name/unstage', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    try {
      if (req.body?.all) {
        try {
          await runGit(wsDir, ['restore', '--staged', '.']);
        } catch {
          await runGit(wsDir, ['rm', '-r', '--cached', '--ignore-unmatch', '.']);
        }
      } else {
        const relPath = typeof req.body?.path === 'string' ? req.body.path : '';
        if (!relPath || !resolveInside(wsDir, relPath)) return res.status(400).json({ error: 'Invalid path' });
        try {
          await runGit(wsDir, ['restore', '--staged', '--', relPath]);
        } catch {
          await runGit(wsDir, ['rm', '--cached', '--ignore-unmatch', '--', relPath]);
        }
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Git unstage failed' });
    }
  });

  app.post('/api/git/:name/discard', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    const relPath = typeof req.body?.path === 'string' ? req.body.path : '';
    const full = resolveInside(wsDir, relPath);
    if (!relPath || !full) return res.status(400).json({ error: 'Invalid path' });
    try {
      await runGit(wsDir, ['checkout', '--', relPath]);
      res.json({ ok: true, restored: true });
    } catch {
      if (fs.existsSync(full)) fs.unlinkSync(full);
      res.json({ ok: true, deleted: true });
    }
  });

  app.post('/api/git/:name/commit', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) return res.status(400).json({ error: 'Commit message is required.' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    try {
      const result = await runGit(wsDir, [
        '-c', 'user.name=Helium User',
        '-c', 'user.email=helium@local',
        'commit', '-m', message,
      ]);
      res.json({ ok: true, output: result.stdout });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Commit failed' });
    }
  });

  app.post('/api/git/:name/checkout', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const branch = safeBranch(String(req.body?.branch || ''));
    if (!branch) return res.status(400).json({ error: 'Invalid branch name.' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    try {
      const args = req.body?.create ? ['checkout', '-b', branch] : ['checkout', branch];
      await runGit(wsDir, args);
      res.json({ ok: true, branch });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Checkout failed' });
    }
  });

  app.get('/api/git/:name/log', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    if (!fs.existsSync(path.join(wsDir, '.git'))) return res.json({ commits: [] });
    try {
      const { stdout } = await runGit(wsDir, [
        'log',
        '-n',
        '40',
        '--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s%x1f%D',
      ]);
      const commits = stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [hash, shortHash, author, date, message, refs] = line.split('\x1f');
          return {
            hash: hash || '',
            shortHash: shortHash || '',
            author: author || '',
            date: date || '',
            message: message || '',
            refs: refs ? refs.split(',').map((s) => s.trim()).filter(Boolean) : [],
          };
        });
      res.json({ commits });
    } catch {
      res.json({ commits: [] });
    }
  });

  app.get('/api/git/:name/blame', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const relPath = typeof req.query.path === 'string' ? req.query.path : '';
    const wsDir = path.join(WORKSPACES_ROOT, name);
    const full = resolveInside(wsDir, relPath);
    if (!relPath || !full || !fs.existsSync(path.join(wsDir, '.git'))) {
      return res.json({ lines: [] });
    }
    try {
      const { stdout } = await runGit(wsDir, ['blame', '--line-porcelain', '--', relPath]);
      const lines: Array<{ line: number; hash: string; author: string; summary: string }> = [];
      let curHash = '';
      let curLine = 0;
      let curAuthor = '';
      let curSummary = '';
      for (const raw of stdout.split('\n')) {
        if (/^[0-9a-f]{40}\s+\d+\s+(\d+)/.test(raw)) {
          const m = /^[0-9a-f]{40}\s+\d+\s+(\d+)/.exec(raw)!;
          curHash = raw.slice(0, 7);
          curLine = Number(m[1]);
          curAuthor = '';
          curSummary = '';
        } else if (raw.startsWith('author ')) {
          curAuthor = raw.slice(7).trim();
        } else if (raw.startsWith('summary ')) {
          curSummary = raw.slice(8).trim();
        } else if (raw.startsWith('\t')) {
          if (curLine > 0) lines.push({ line: curLine, hash: curHash, author: curAuthor, summary: curSummary });
        }
      }
      res.json({ lines });
    } catch {
      res.json({ lines: [] });
    }
  });

  app.get('/api/git/:name/stashes', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const wsDir = path.join(WORKSPACES_ROOT, name);
    if (!fs.existsSync(path.join(wsDir, '.git'))) return res.json({ stashes: [] });
    try {
      const { stdout } = await runGit(wsDir, ['stash', 'list', '--pretty=format:%gd%x1f%s%x1f%cr']);
      const stashes = stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [ref, message, date] = line.split('\x1f');
          return { ref: ref || '', message: message || '', date: date || '' };
        });
      res.json({ stashes });
    } catch {
      res.json({ stashes: [] });
    }
  });

  app.post('/api/git/:name/stash', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const message = typeof req.body?.message === 'string' && req.body.message.trim()
      ? req.body.message.trim().slice(0, 80)
      : 'Helium WIP stash';
    const wsDir = path.join(WORKSPACES_ROOT, name);
    try {
      await runGit(wsDir, ['stash', 'push', '-u', '-m', message]);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Git stash failed' });
    }
  });

  app.post('/api/git/:name/stash-pop', async (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const refRaw = typeof req.body?.ref === 'string' ? req.body.ref.trim() : '';
    const ref = /^stash@\{\d+\}$/.test(refRaw) ? refRaw : '';
    const wsDir = path.join(WORKSPACES_ROOT, name);
    try {
      await runGit(wsDir, ref ? ['stash', 'pop', ref] : ['stash', 'pop']);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Git stash pop failed' });
    }
  });

  app.post('/api/git/:name/resolve', (req, res) => {
    const name = safeName(req.params.name);
    if (!name) return res.status(400).json({ error: 'Invalid workspace name' });
    const relPath = typeof req.body?.path === 'string' ? req.body.path : '';
    const mode = req.body?.mode === 'incoming' ? 'incoming' : req.body?.mode === 'both' ? 'both' : 'current';
    const wsDir = path.join(WORKSPACES_ROOT, name);
    const full = resolveInside(wsDir, relPath);
    if (!relPath || !full || !fs.existsSync(full)) return res.status(400).json({ error: 'Invalid conflict file path.' });
    const raw = fs.readFileSync(full, 'utf8');
    const resolved = raw.replace(
      /<<<<<<<[^\n]*\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>>[^\n]*\n?/g,
      (_all, currentBlock: string, incomingBlock: string) => {
        if (mode === 'incoming') return incomingBlock;
        if (mode === 'both') return `${currentBlock}${incomingBlock}`;
        return currentBlock;
      }
    );
    fs.writeFileSync(full, resolved, 'utf8');
    res.json({ ok: true, content: resolved });
  });

  // Collaboration status summary endpoint (metadata only — no file contents or tokens)
  app.get('/api/collab/info', (_req, res) => {
    res.json({
      activeRooms: collabRooms.size,
      connectedClients: Array.from(collabRooms.values()).reduce((sum, r) => sum + r.members.size, 0),
    });
  });

  // Discover LAN / Wi-Fi shareable URLs so desktop users never share dead 127.0.0.1 links
  app.get('/api/collab/endpoints', (req, res) => {
    const hostHeader = String(req.headers.host || '').split(':')[0].toLowerCase();
    const isLoopbackHost =
      !hostHeader || hostHeader === 'localhost' || hostHeader === '127.0.0.1' || hostHeader === '::1';
    const ifaces = os.networkInterfaces();
    const candidates: string[] = [];
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue;
      for (const iface of entries) {
        if (iface.family !== 'IPv4' || iface.internal || !iface.address) continue;
        if (iface.address.startsWith('169.254.')) continue; // skip link-local APIPA
        candidates.push(iface.address);
      }
    }
    // Prefer standard home/office LAN ranges first (192.168.*, 10.*, 172.16-31.*)
    candidates.sort((a, b) => {
      const score = (ip: string) =>
        ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
      return score(a) - score(b);
    });
    const lanUrls = candidates.slice(0, 6).map((ip) => `http://${ip}:${boundPort}`);
    res.json({
      isLoopbackHost,
      port: boundPort,
      lanUrls,
    });
  });

  // Local Discord-style Rich Presence state endpoint (consumed by optional local Discord RPC bridge)
  let currentPresence: Record<string, unknown> = {
    enabled: true,
    status: 'coding',
    details: 'Editing in Helium',
    state: 'Idle',
    startTimestamp: Date.now(),
    partySize: 1,
    partyMax: 1,
    updatedAt: Date.now(),
  };

  app.get('/api/presence', (_req, res) => {
    res.json(currentPresence);
  });

  app.post('/api/presence', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const status =
      body.status === 'debugging' || body.status === 'reviewing' || body.status === 'idle'
        ? body.status
        : 'coding';
    currentPresence = {
      enabled: body.enabled !== false,
      status,
      details: String(body.details || 'Editing in Helium').slice(0, 120),
      state: String(body.state || '').slice(0, 120),
      startTimestamp: typeof body.startTimestamp === 'number' ? body.startTimestamp : Date.now(),
      partySize: typeof body.partySize === 'number' ? Math.max(1, Math.min(99, Math.floor(body.partySize))) : 1,
      partyMax: typeof body.partyMax === 'number' ? Math.max(1, Math.min(99, Math.floor(body.partyMax))) : 1,
      discordClientId: String(body.discordClientId || '').replace(/[^0-9]/g, '').slice(0, 24),
      updatedAt: Date.now(),
    };
    res.json({ ok: true, presence: currentPresence });
  });

  // Persistent collaboration room history API (list & delete archived sessions)
  app.get('/api/collab/history', (_req, res) => {
    const store = readPersistedCollabStore();
    const list = Object.values(store)
      .map((entry) => ({
        code: entry.code,
        workspaceName: entry.workspaceName,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        fileCount: entry.files.length,
        snapshotCount: entry.snapshots.length,
        commentCount: entry.comments.length,
        auditCount: entry.auditLog.length,
        active: collabRooms.has(entry.code),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 25);
    res.json({ rooms: list });
  });

  app.delete('/api/collab/history/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^HE-[A-Z0-9]{4,8}$/.test(code)) {
      return res.status(400).json({ error: 'Invalid room code.' });
    }
    const store = readPersistedCollabStore();
    if (store[code]) {
      delete store[code];
      writePersistedCollabStore(store);
    }
    res.json({ ok: true });
  });

  // Real local shell command execution endpoint (strict allowlist + shell: false + workspace confinement)
  const ALLOWED_TERM_BINS = new Set([
    'node',
    'npm',
    'npx',
    'bun',
    'git',
    'tsc',
    'ls',
    'cat',
    'pwd',
    'echo',
    'grep',
    'find',
    'wc',
    'head',
    'tail',
    'python3',
    'python',
    'cargo',
    'go',
    'rustc',
  ]);

  app.post('/api/terminal/exec', (req, res) => {
    const rawCmd = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    const wsRaw = typeof req.body?.workspace === 'string' ? req.body.workspace.trim() : '';
    if (!rawCmd) return res.status(400).json({ ok: false, stderr: 'Command is required.' });
    if (rawCmd.length > 400) return res.status(400).json({ ok: false, stderr: 'Command is too long.' });
    if (/[;&|`$<>]/.test(rawCmd)) {
      return res.status(400).json({ ok: false, stderr: 'Shell chaining and redirection operators are disabled for safety.' });
    }
    const tokens = tokenizeTerminalArgs(rawCmd);
    if (tokens.length === 0) return res.status(400).json({ ok: false, stderr: 'Empty command.' });
    const bin = path.basename(tokens[0]);
    if (!ALLOWED_TERM_BINS.has(bin)) {
      return res.status(400).json({
        ok: false,
        stderr: `Command "${bin}" is not in the allowed local developer tool list (${Array.from(ALLOWED_TERM_BINS).sort().join(', ')}).`,
      });
    }
    ensureDirs();
    let cwd = WORKSPACES_ROOT;
    if (wsRaw) {
      const ws = safeName(wsRaw);
      if (ws) {
        const candidate = resolveInside(WORKSPACES_ROOT, ws);
        if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          cwd = candidate;
        }
      }
    }
    const args = tokens.slice(1);
    const maxBytes = 128 * 1024;
    let stdout = '';
    let stderr = '';
    let finished = false;
    const finish = (payload: { ok: boolean; code: number | null; stdout: string; stderr: string; bin: string; cwd: string }) => {
      if (finished) return;
      finished = true;
      res.json(payload);
    };

    try {
      const child = spawn(bin, args, { cwd, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish({
          ok: false,
          code: null,
          stdout,
          stderr: `${stderr}\nCommand timed out after 12s.`.trim(),
          bin,
          cwd: path.relative(process.cwd(), cwd) || '.',
        });
      }, 12000);

      child.stdout.on('data', (chunk) => {
        if (stdout.length < maxBytes) stdout += chunk.toString('utf8').slice(0, maxBytes - stdout.length);
      });
      child.stderr.on('data', (chunk) => {
        if (stderr.length < maxBytes) stderr += chunk.toString('utf8').slice(0, maxBytes - stderr.length);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        finish({
          ok: false,
          code: null,
          stdout,
          stderr: err.message,
          bin,
          cwd: path.relative(process.cwd(), cwd) || '.',
        });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        finish({
          ok: code === 0,
          code,
          stdout,
          stderr,
          bin,
          cwd: path.relative(process.cwd(), cwd) || '.',
        });
      });
    } catch (err) {
      finish({
        ok: false,
        code: null,
        stdout,
        stderr: err instanceof Error ? err.message : 'Failed to start command.',
        bin,
        cwd: path.relative(process.cwd(), cwd) || '.',
      });
    }
  });

  // Streaming SSE terminal with kill support and confined cd tracking
  const activeTermRuns = new Map<string, ReturnType<typeof spawn>>();

  app.post('/api/terminal/kill', (req, res) => {
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const proc = activeTermRuns.get(id);
    if (!proc) return res.json({ ok: false, error: 'Process not running.' });
    try {
      proc.kill('SIGTERM');
      setTimeout(() => {
        try {
          if (activeTermRuns.has(id)) proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 600);
    } catch {
      // ignore
    }
    res.json({ ok: true });
  });

  app.post('/api/terminal/stream', (req, res) => {
    const runId = typeof req.body?.id === 'string' && req.body.id.trim()
      ? req.body.id.trim().slice(0, 64)
      : `term-${Date.now().toString(36)}`;
    const rawCmd = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    const wsRaw = typeof req.body?.workspace === 'string' ? req.body.workspace.trim() : '';
    const relCwdRaw = typeof req.body?.cwd === 'string' ? req.body.cwd.trim() : '';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: Record<string, unknown>) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    ensureDirs();
    let baseDir = WORKSPACES_ROOT;
    let wsName = '';
    if (wsRaw) {
      const ws = safeName(wsRaw);
      if (ws) {
        const candidate = resolveInside(WORKSPACES_ROOT, ws);
        if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          baseDir = candidate;
          wsName = ws;
        }
      }
    }
    let cwd = baseDir;
    if (relCwdRaw && relCwdRaw !== '.') {
      const candidate = resolveInside(baseDir, relCwdRaw);
      if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        cwd = candidate;
      }
    }

    const displayCwd = () => {
      const sub = path.relative(baseDir, cwd).split(path.sep).join('/');
      return sub ? sub : '.';
    };

    if (!rawCmd || rawCmd.length > 400) {
      sendEvent('stderr', { text: 'Invalid or empty command.' });
      sendEvent('exit', { ok: false, code: 1, cwd: displayCwd() });
      return res.end();
    }
    if (/[;&|`$<>]/.test(rawCmd)) {
      sendEvent('stderr', { text: 'Shell chaining and redirection operators are disabled for safety.' });
      sendEvent('exit', { ok: false, code: 1, cwd: displayCwd() });
      return res.end();
    }
    const tokens = tokenizeTerminalArgs(rawCmd);
    if (tokens.length === 0) {
      sendEvent('exit', { ok: true, code: 0, cwd: displayCwd() });
      return res.end();
    }
    const bin = path.basename(tokens[0]);

    // Handle cd confined strictly within the active workspace root
    if (bin === 'cd') {
      const targetArg = tokens[1] || '.';
      const resolved = path.resolve(cwd, targetArg);
      const allowed = resolved === baseDir || resolved.startsWith(baseDir + path.sep);
      if (!allowed) {
        sendEvent('stderr', { text: 'Cannot cd outside the active workspace folder.' });
        sendEvent('exit', { ok: false, code: 1, cwd: displayCwd() });
        return res.end();
      }
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
        sendEvent('stderr', { text: `Directory not found: ${targetArg}` });
        sendEvent('exit', { ok: false, code: 1, cwd: displayCwd() });
        return res.end();
      }
      cwd = resolved;
      sendEvent('cwd', { cwd: displayCwd(), workspace: wsName });
      sendEvent('exit', { ok: true, code: 0, cwd: displayCwd() });
      return res.end();
    }

    if (!ALLOWED_TERM_BINS.has(bin)) {
      sendEvent('stderr', {
        text: `Command "${bin}" is not in the allowed local developer tool list (${Array.from(ALLOWED_TERM_BINS).sort().join(', ')}).`,
      });
      sendEvent('exit', { ok: false, code: 127, cwd: displayCwd() });
      return res.end();
    }

    const args = tokens.slice(1);
    const maxBytes = 512 * 1024;
    let totalBytes = 0;
    let closed = false;
    sendEvent('meta', { id: runId, bin, cwd: displayCwd(), workspace: wsName });

    try {
      const child = spawn(bin, args, { cwd, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      activeTermRuns.set(runId, child);

      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        if (!closed) {
          sendEvent('stderr', { text: '\nCommand timed out after 60s.' });
          sendEvent('exit', { ok: false, code: null, cwd: displayCwd() });
          closed = true;
          res.end();
        }
      }, 60_000);

      req.on('close', () => {
        if (!closed && activeTermRuns.has(runId)) {
          try {
            child.kill('SIGTERM');
          } catch {
            // ignore
          }
        }
      });

      child.stdout.on('data', (chunk) => {
        if (closed || totalBytes >= maxBytes) return;
        const text = chunk.toString('utf8').slice(0, maxBytes - totalBytes);
        totalBytes += text.length;
        sendEvent('stdout', { text });
      });
      child.stderr.on('data', (chunk) => {
        if (closed || totalBytes >= maxBytes) return;
        const text = chunk.toString('utf8').slice(0, maxBytes - totalBytes);
        totalBytes += text.length;
        sendEvent('stderr', { text });
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        activeTermRuns.delete(runId);
        if (!closed) {
          sendEvent('stderr', { text: err.message });
          sendEvent('exit', { ok: false, code: null, cwd: displayCwd() });
          closed = true;
          res.end();
        }
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        activeTermRuns.delete(runId);
        if (!closed) {
          sendEvent('exit', { ok: code === 0, code, cwd: displayCwd() });
          closed = true;
          res.end();
        }
      });
    } catch (err) {
      activeTermRuns.delete(runId);
      sendEvent('stderr', { text: err instanceof Error ? err.message : 'Failed to start command.' });
      sendEvent('exit', { ok: false, code: null, cwd: displayCwd() });
      res.end();
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachCollabWebSocket(httpServer);

  httpServer.listen(PORT, HOST, () => {
    const addr = httpServer.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
    boundPort = actualPort;
    console.log(`Helium server listening on http://127.0.0.1:${actualPort} (MCP local: /mcp, Collab WS: /ws/collab)`);
    // Auto-unpack and activate enabled extensions in the background
    (async () => {
      const installed = readInstalledExtensions().filter((e) => e.enabled);
      for (const ext of installed) {
        try {
          await extensionHost.activateExtension(ext.id);
        } catch (err) {
          console.error(`[Helium ExtHost] Boot activation failed for ${ext.id}:`, err);
        }
      }
    })();
  });
}

// ============================================================================
// Real-Time Collaboration Server (Server-Authoritative Rooms over WebSocket)
// ============================================================================

type CollabRole = 'host' | 'editor' | 'viewer';
type CollabCursorStyle = 'line' | 'block' | 'underline' | 'bar' | 'arrow';

interface CollabPermissions {
  canEdit: boolean;
  canCreateFiles: boolean;
  canDeleteFiles: boolean;
  canRenameFiles: boolean;
  canSave: boolean;
  canChat: boolean;
  canManageSnapshots: boolean;
}

interface CollabCursor {
  file: string;
  line: number;
  column: number;
  selStartLine?: number;
  selStartCol?: number;
  selEndLine?: number;
  selEndCol?: number;
}

interface CollabMember {
  id: string;
  clientKey: string;
  name: string;
  color: string;
  cursorStyle: CollabCursorStyle;
  role: CollabRole;
  editBanned: boolean;
  permissions: CollabPermissions;
  folderOverrides: Record<string, FolderAccessLevel>;
  activeFile: string | null;
  cursor: CollabCursor | null;
  joinedAt: number;
  ws: WebSocket;
}

interface CollabFileState {
  path: string;
  content: string;
  binaryBase64?: string;
  version: number;
  lockedBy: string | null;
  updatedBy: string;
  updatedAt: number;
}

interface CollabChatMessage {
  id: string;
  kind: 'chat' | 'system';
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  time: number;
}

interface CollabCommentReply {
  id: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  text: string;
  time: number;
}

interface CollabLineComment {
  id: string;
  file: string;
  line: number;
  authorId: string;
  authorName: string;
  authorColor: string;
  text: string;
  resolved: boolean;
  time: number;
  replies: CollabCommentReply[];
}

interface CollabAuditEntry {
  id: string;
  time: number;
  actor: string;
  action: string;
  target?: string;
  detail?: string;
}

interface CollabSnapshot {
  id: string;
  label: string;
  kind: 'auto' | 'manual' | 'backup';
  author: string;
  time: number;
  fileCount: number;
  changedFiles: number;
  files: Array<{ path: string; content: string }>;
}

interface CollabBanEntry {
  clientKey: string;
  name: string;
  bannedAt: number;
}

type FolderAccessLevel = 'editable' | 'readonly' | 'hidden';

interface CollabPendingShare {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  path: string;
  content: string;
  size: number;
  createdAt: number;
}

interface CollabKnockRequest {
  id: string;
  clientKey: string;
  name: string;
  color: string;
  cursorStyle: CollabCursorStyle;
  preferredId?: string;
  activeFile: string | null;
  requestedAt: number;
  ws: WebSocket;
  bindRoom: (roomCode: string, nextMemberId: string) => void;
}

interface CollabRoomSettings {
  allowJoin: boolean;
  defaultRole: 'editor' | 'viewer';
  allowGuestFileOps: boolean;
  persistToDisk: boolean;
  autoSnapshotIntervalSec: number;
  defaultPermissions: CollabPermissions;
  folderRules: Record<string, FolderAccessLevel>;
  autoAcceptShares: boolean;
  terminalBroadcast: boolean;
  requireApproval: boolean;
  inviteExpiresAt: number;
  inviteToken: string;
}

interface PersistedCollabRoom {
  code: string;
  workspaceName: string;
  createdAt: number;
  updatedAt: number;
  settings: CollabRoomSettings;
  files: CollabFileState[];
  chat: CollabChatMessage[];
  snapshots: CollabSnapshot[];
  banned: CollabBanEntry[];
  comments: CollabLineComment[];
  auditLog: CollabAuditEntry[];
}

interface CollabRoom {
  code: string;
  workspaceName: string;
  hostId: string;
  createdAt: number;
  passwordHash: string;
  passwordSalt: string;
  settings: CollabRoomSettings;
  files: Map<string, CollabFileState>;
  yDocs: Map<string, Y.Doc>;
  members: Map<string, CollabMember>;
  knocking: Map<string, CollabKnockRequest>;
  chat: CollabChatMessage[];
  snapshots: CollabSnapshot[];
  banned: Map<string, CollabBanEntry>;
  pendingShares: Map<string, CollabPendingShare>;
  comments: CollabLineComment[];
  auditLog: CollabAuditEntry[];
  rateBuckets: Map<string, number[]>;
  dirtySinceSnapshot: boolean;
  lastSnapshotHash: string;
  snapshotTimer: ReturnType<typeof setInterval> | null;
}

function hashRoomPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return { hash, salt };
}

function verifyRoomPassword(password: string, expectedHash: string, salt: string): boolean {
  if (!expectedHash || !salt) return true;
  if (!password) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 32);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function checkCollabRateLimit(room: CollabRoom, memberId: string, limit = 6, windowMs = 5000): boolean {
  const now = Date.now();
  const list = (room.rateBuckets.get(memberId) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    room.rateBuckets.set(memberId, list);
    return false;
  }
  list.push(now);
  room.rateBuckets.set(memberId, list);
  return true;
}

function serializeKnockQueue(room: CollabRoom) {
  return Array.from(room.knocking.values()).map((k) => ({
    id: k.id,
    name: k.name,
    color: k.color,
    cursorStyle: k.cursorStyle,
    requestedAt: k.requestedAt,
  }));
}

function notifyHostKnockQueue(room: CollabRoom): void {
  const host = room.members.get(room.hostId);
  if (host) {
    wsSend(host.ws, { type: 'knock:updated', knocking: serializeKnockQueue(room) });
  }
}

function tokenizeTerminalArgs(raw: string): string[] {
  const args: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        args.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) args.push(cur);
  return args;
}

function readPersistedCollabStore(): Record<string, PersistedCollabRoom> {
  ensureDirs();
  try {
    if (!fs.existsSync(COLLAB_HISTORY_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(COLLAB_HISTORY_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PersistedCollabRoom>) : {};
  } catch {
    return {};
  }
}

function writePersistedCollabStore(store: Record<string, PersistedCollabRoom>): void {
  ensureDirs();
  try {
    fs.writeFileSync(COLLAB_HISTORY_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // ignore write failures
  }
}

let persistRoomsTimer: ReturnType<typeof setTimeout> | null = null;

function persistRoomNow(room: CollabRoom): void {
  const store = readPersistedCollabStore();
  store[room.code] = {
    code: room.code,
    workspaceName: room.workspaceName,
    createdAt: room.createdAt,
    updatedAt: Date.now(),
    settings: room.settings,
    files: Array.from(room.files.values()).slice(0, 200),
    chat: room.chat.slice(-150),
    snapshots: room.snapshots.slice(0, 20),
    banned: Array.from(room.banned.values()),
    comments: room.comments.slice(-200),
    auditLog: room.auditLog.slice(0, 200),
  };
  const entries = Object.values(store).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 25);
  const trimmed: Record<string, PersistedCollabRoom> = {};
  for (const e of entries) trimmed[e.code] = e;
  writePersistedCollabStore(trimmed);
}

function schedulePersistRoom(room: CollabRoom): void {
  if (persistRoomsTimer) clearTimeout(persistRoomsTimer);
  persistRoomsTimer = setTimeout(() => {
    persistRoomsTimer = null;
    if (collabRooms.has(room.code)) persistRoomNow(room);
  }, 500);
}

function recordAudit(room: CollabRoom, actor: string, action: string, target?: string, detail?: string): void {
  const entry: CollabAuditEntry = {
    id: `aud-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    time: Date.now(),
    actor,
    action,
    target,
    detail,
  };
  room.auditLog.unshift(entry);
  if (room.auditLog.length > 250) room.auditLog.length = 250;
  broadcastRoom(room, { type: 'audit:entry', entry });
  schedulePersistRoom(room);
}

function ensureRoomYDoc(room: CollabRoom, filePath: string, initialText = ''): Y.Doc {
  let doc = room.yDocs.get(filePath);
  if (!doc) {
    doc = new Y.Doc();
    if (initialText) doc.getText('content').insert(0, initialText);
    room.yDocs.set(filePath, doc);
  }
  return doc;
}

function resetRoomYDoc(room: CollabRoom, filePath: string, text: string): Y.Doc {
  const prev = room.yDocs.get(filePath);
  if (prev) prev.destroy();
  const doc = new Y.Doc();
  if (text) doc.getText('content').insert(0, text);
  room.yDocs.set(filePath, doc);
  return doc;
}

function encodeYDocStateBase64(doc: Y.Doc): string {
  return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
}

function syncYDocWithText(room: CollabRoom, filePath: string, nextText: string): void {
  const doc = ensureRoomYDoc(room, filePath, nextText);
  const yText = doc.getText('content');
  const prev = yText.toString();
  if (prev === nextText) return;
  let start = 0;
  const minLen = Math.min(prev.length, nextText.length);
  while (start < minLen && prev.charCodeAt(start) === nextText.charCodeAt(start)) start += 1;
  let prevEnd = prev.length;
  let nextEnd = nextText.length;
  while (prevEnd > start && nextEnd > start && prev.charCodeAt(prevEnd - 1) === nextText.charCodeAt(nextEnd - 1)) {
    prevEnd -= 1;
    nextEnd -= 1;
  }
  doc.transact(() => {
    if (prevEnd > start) yText.delete(start, prevEnd - start);
    if (nextEnd > start) yText.insert(start, nextText.slice(start, nextEnd));
  }, 'server-sync');
}

const COLLAB_COLORS = [
  '#3794FF',
  '#89D185',
  '#F48771',
  '#C586C0',
  '#4EC9B0',
  '#DCDCAA',
  '#CE9178',
  '#9CDCFE',
  '#FF6B9D',
  '#A3E635',
  '#F59E0B',
  '#818CF8',
];

const DEFAULT_GUEST_PERMS: CollabPermissions = {
  canEdit: true,
  canCreateFiles: true,
  canDeleteFiles: true,
  canRenameFiles: true,
  canSave: true,
  canChat: true,
  canManageSnapshots: false,
};

const HOST_PERMS: CollabPermissions = {
  canEdit: true,
  canCreateFiles: true,
  canDeleteFiles: true,
  canRenameFiles: true,
  canSave: true,
  canChat: true,
  canManageSnapshots: true,
};

const collabRooms = new Map<string, CollabRoom>();

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'HE-';
  for (let i = 0; i < 4; i++) {
    code += alphabet[crypto.randomInt(alphabet.length)];
  }
  return collabRooms.has(code) ? generateRoomCode() : code;
}

function sanitizeCursorColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : null;
}

function sanitizeCursorStyle(raw: unknown): CollabCursorStyle {
  if (raw === 'block' || raw === 'underline' || raw === 'bar' || raw === 'arrow') return raw;
  return 'line';
}

function pickUniqueRoomColor(room: CollabRoom | null, preferred?: unknown): string {
  const validPref = sanitizeCursorColor(preferred);
  const used = new Set(room ? Array.from(room.members.values()).map((m) => m.color.toUpperCase()) : []);
  if (validPref && !used.has(validPref.toUpperCase())) return validPref;
  for (const c of COLLAB_COLORS) {
    if (!used.has(c.toUpperCase())) return c;
  }
  return validPref || COLLAB_COLORS[(room?.members.size || 0) % COLLAB_COLORS.length];
}

function normalizePerms(raw: unknown, fallback: CollabPermissions): CollabPermissions {
  const obj = typeof raw === 'object' && raw ? (raw as Record<string, unknown>) : {};
  return {
    canEdit: typeof obj.canEdit === 'boolean' ? obj.canEdit : fallback.canEdit,
    canCreateFiles: typeof obj.canCreateFiles === 'boolean' ? obj.canCreateFiles : fallback.canCreateFiles,
    canDeleteFiles: typeof obj.canDeleteFiles === 'boolean' ? obj.canDeleteFiles : fallback.canDeleteFiles,
    canRenameFiles: typeof obj.canRenameFiles === 'boolean' ? obj.canRenameFiles : fallback.canRenameFiles,
    canSave: typeof obj.canSave === 'boolean' ? obj.canSave : fallback.canSave,
    canChat: typeof obj.canChat === 'boolean' ? obj.canChat : fallback.canChat,
    canManageSnapshots:
      typeof obj.canManageSnapshots === 'boolean' ? obj.canManageSnapshots : fallback.canManageSnapshots,
  };
}

function serializeMember(m: CollabMember) {
  return {
    id: m.id,
    clientKey: m.clientKey,
    name: m.name,
    color: m.color,
    cursorStyle: m.cursorStyle,
    role: m.role,
    editBanned: m.editBanned,
    permissions: m.role === 'host' ? { ...HOST_PERMS } : m.permissions,
    folderOverrides: m.folderOverrides || {},
    activeFile: m.activeFile,
    cursor: m.cursor,
    joinedAt: m.joinedAt,
  };
}

function serializeSnapshotMeta(s: CollabSnapshot) {
  return {
    id: s.id,
    label: s.label,
    kind: s.kind,
    author: s.author,
    time: s.time,
    fileCount: s.fileCount,
    changedFiles: s.changedFiles,
  };
}

function resolveFolderAccess(
  filePath: string,
  folderRules?: Record<string, FolderAccessLevel>,
  memberFolderOverrides?: Record<string, FolderAccessLevel>
): FolderAccessLevel {
  const norm = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const matchRule = (rules?: Record<string, FolderAccessLevel>): { found: boolean; level: FolderAccessLevel } => {
    if (!rules) return { found: false, level: 'editable' };
    let bestPrefixLen = -1;
    let level: FolderAccessLevel = 'editable';
    let found = false;
    for (const [rawKey, lvl] of Object.entries(rules)) {
      const key = rawKey.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      if (!key) {
        if (bestPrefixLen < 0) {
          bestPrefixLen = 0;
          level = lvl;
          found = true;
        }
        continue;
      }
      if (norm === key || norm.startsWith(`${key}/`)) {
        if (key.length > bestPrefixLen) {
          bestPrefixLen = key.length;
          level = lvl;
          found = true;
        }
      }
    }
    return { found, level };
  };
  const override = matchRule(memberFolderOverrides);
  if (override.found) return override.level;
  const base = matchRule(folderRules);
  return base.found ? base.level : 'editable';
}

function sanitizeFolderRules(raw: unknown): Record<string, FolderAccessLevel> {
  const out: Record<string, FolderAccessLevel> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v !== 'editable' && v !== 'readonly' && v !== 'hidden') continue;
    const clean = k.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').slice(0, 160);
    if (clean.includes('..') || clean.includes('\0')) continue;
    out[clean] = v;
  }
  return out;
}

function serializeRoomState(room: CollabRoom, selfId: string) {
  const selfMember = room.members.get(selfId);
  const isHost = selfId === room.hostId;
  const visibleFiles = Array.from(room.files.values()).filter(
    (f) => isHost || resolveFolderAccess(f.path, room.settings.folderRules, selfMember?.folderOverrides) !== 'hidden'
  );
  const visibleShares = Array.from(room.pendingShares.values()).filter(
    (s) => isHost || s.senderId === selfId
  );
  const visibleComments = room.comments.filter(
    (c) => isHost || resolveFolderAccess(c.file, room.settings.folderRules, selfMember?.folderOverrides) !== 'hidden'
  );
  return {
    code: room.code,
    workspaceName: room.workspaceName,
    hostId: room.hostId,
    selfId,
    createdAt: room.createdAt,
    hasPassword: Boolean(room.passwordHash),
    settings: room.settings,
    members: Array.from(room.members.values()).map(serializeMember),
    files: visibleFiles.map((f) => {
      const yDoc = ensureRoomYDoc(room, f.path, f.content);
      return {
        path: f.path,
        content: f.content,
        ...(f.binaryBase64 ? { binaryBase64: f.binaryBase64 } : {}),
        version: f.version,
        lockedBy: f.lockedBy,
        updatedBy: f.updatedBy,
        updatedAt: f.updatedAt,
        yjsState: encodeYDocStateBase64(yDoc),
      };
    }),
    chat: room.chat.slice(-100),
    snapshots: room.snapshots.map(serializeSnapshotMeta),
    banned: Array.from(room.banned.values()),
    pendingShares: visibleShares,
    comments: visibleComments,
    auditLog: room.auditLog.slice(0, 150),
    knocking: isHost ? serializeKnockQueue(room) : [],
  };
}

function broadcastSharesQueue(room: CollabRoom): void {
  for (const m of room.members.values()) {
    const isHost = m.id === room.hostId;
    const list = Array.from(room.pendingShares.values()).filter(
      (s) => isHost || s.senderId === m.id
    );
    wsSend(m.ws, { type: 'share:queueUpdated', pendingShares: list });
  }
}

function broadcastFileScoped(
  room: CollabRoom,
  filePath: string,
  payload: Record<string, unknown>,
  excludeId?: string
): void {
  const msg = JSON.stringify(payload);
  for (const m of room.members.values()) {
    if (excludeId && m.id === excludeId) continue;
    if (m.id !== room.hostId && resolveFolderAccess(filePath, room.settings.folderRules, m.folderOverrides) === 'hidden') {
      continue;
    }
    if (m.ws.readyState === WebSocket.OPEN) {
      m.ws.send(msg);
    }
  }
}

function wsSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: CollabRoom, payload: Record<string, unknown>, excludeId?: string): void {
  const msg = JSON.stringify(payload);
  for (const m of room.members.values()) {
    if (excludeId && m.id === excludeId) continue;
    if (m.ws.readyState === WebSocket.OPEN) {
      m.ws.send(msg);
    }
  }
}

function pushSystemChat(room: CollabRoom, text: string): void {
  const entry: CollabChatMessage = {
    id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'system',
    senderId: 'system',
    senderName: 'Session',
    senderColor: '#8A8A8A',
    text,
    time: Date.now(),
  };
  room.chat.push(entry);
  if (room.chat.length > 250) room.chat.splice(0, room.chat.length - 250);
  broadcastRoom(room, { type: 'chat:message', message: entry });
}

function computeFilesHash(room: CollabRoom): string {
  const h = crypto.createHash('sha1');
  const keys = Array.from(room.files.keys()).sort();
  for (const k of keys) {
    const f = room.files.get(k)!;
    h.update(k);
    h.update('\0');
    h.update(f.content);
    h.update('\n');
  }
  return h.digest('hex');
}

function countChangedFiles(prev: CollabSnapshot | undefined, room: CollabRoom): number {
  if (!prev) return room.files.size;
  const prevMap = new Map(prev.files.map((f) => [f.path, f.content]));
  let diff = 0;
  for (const [p, f] of room.files.entries()) {
    if (prevMap.get(p) !== f.content) diff += 1;
  }
  for (const p of prevMap.keys()) {
    if (!room.files.has(p)) diff += 1;
  }
  return diff;
}

function takeRoomSnapshot(
  room: CollabRoom,
  kind: 'auto' | 'manual' | 'backup',
  author: string,
  label?: string
): CollabSnapshot | null {
  const hash = computeFilesHash(room);
  if (kind === 'auto' && (!room.dirtySinceSnapshot || hash === room.lastSnapshotHash)) return null;
  const prev = room.snapshots[0];
  const files = Array.from(room.files.values()).map((f) => ({ path: f.path, content: f.content }));
  const snap: CollabSnapshot = {
    id: `snap-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    label: label || (kind === 'auto' ? 'Auto Snapshot' : kind === 'backup' ? 'Safety Backup' : 'Manual Snapshot'),
    kind,
    author,
    time: Date.now(),
    fileCount: files.length,
    changedFiles: countChangedFiles(prev, room),
    files,
  };
  room.snapshots.unshift(snap);
  if (room.snapshots.length > 30) room.snapshots.length = 30;
  room.lastSnapshotHash = hash;
  room.dirtySinceSnapshot = false;
  broadcastRoom(room, { type: 'snapshot:created', snapshot: serializeSnapshotMeta(snap) });
  return snap;
}

function configureAutoSnapshotTimer(room: CollabRoom): void {
  if (room.snapshotTimer) {
    clearInterval(room.snapshotTimer);
    room.snapshotTimer = null;
  }
  const sec = Number(room.settings.autoSnapshotIntervalSec) || 0;
  if (sec <= 0) return;
  room.snapshotTimer = setInterval(() => {
    if (!collabRooms.has(room.code)) {
      if (room.snapshotTimer) clearInterval(room.snapshotTimer);
      room.snapshotTimer = null;
      return;
    }
    const created = takeRoomSnapshot(room, 'auto', 'Auto-Save');
    if (created) {
      pushSystemChat(room, `Auto-snapshot captured (${created.changedFiles} changed)`);
    }
  }, Math.max(15, sec) * 1000);
}

function destroyRoom(room: CollabRoom): void {
  persistRoomNow(room);
  if (room.snapshotTimer) {
    clearInterval(room.snapshotTimer);
    room.snapshotTimer = null;
  }
  for (const d of room.yDocs.values()) {
    try {
      d.destroy();
    } catch {
      // ignore
    }
  }
  room.yDocs.clear();
  collabRooms.delete(room.code);
}

function sanitizeDisplayName(raw: unknown): string {
  const cleaned = String(raw || '').trim().slice(0, 28);
  return cleaned || `Dev-${crypto.randomInt(100, 999)}`;
}

function sanitizeClientKey(raw: unknown): string {
  const str = String(raw || '').trim();
  if (/^[a-zA-Z0-9_-]{8,48}$/.test(str)) return str;
  return `ck_${crypto.randomBytes(6).toString('hex')}`;
}

function sanitizeRelPath(raw: unknown): string | null {
  const rel = String(raw || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rel || rel.length > 200 || rel.includes('..') || rel.includes('\0')) return null;
  return rel;
}

function canMemberEditFile(room: CollabRoom, member: CollabMember, filePath: string): boolean {
  if (member.role === 'host') return true;
  if (member.editBanned || member.role === 'viewer' || !member.permissions.canEdit) return false;
  if (resolveFolderAccess(filePath, room.settings.folderRules, member.folderOverrides) !== 'editable') return false;
  const f = room.files.get(filePath);
  if (f && f.lockedBy && f.lockedBy !== member.id) return false;
  return true;
}

function canMemberDoFileOp(
  room: CollabRoom,
  member: CollabMember,
  op: 'canCreateFiles' | 'canDeleteFiles' | 'canRenameFiles',
  filePath?: string
): boolean {
  if (member.role === 'host') return true;
  if (member.editBanned || member.role === 'viewer') return false;
  if (!room.settings.allowGuestFileOps) return false;
  if (filePath && resolveFolderAccess(filePath, room.settings.folderRules, member.folderOverrides) !== 'editable') return false;
  return member.permissions[op];
}

function persistCollabFile(room: CollabRoom, relPath: string, content: string): void {
  if (!room.settings.persistToDisk) return;
  const ws = safeName(room.workspaceName);
  if (!ws) return;
  const full = resolveInside(path.join(WORKSPACES_ROOT, ws), relPath);
  if (!full) return;
  try {
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  } catch {
    // ignore disk errors during collab save
  }
}

function isBannedFromRoom(room: CollabRoom, clientKey: string, name: string): boolean {
  if (room.banned.has(clientKey)) return true;
  const lower = name.trim().toLowerCase();
  for (const b of room.banned.values()) {
    if (b.name.trim().toLowerCase() === lower) return true;
  }
  return false;
}

function attachCollabWebSocket(httpServer: http.Server): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
  const eventsWss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

  eventsWss.on('connection', (ws) => {
    eventClients.add(ws);
    wsSend(ws, { type: 'mcp:approval', approvals: serializeMcpApprovals() });
    ws.on('close', () => {
      eventClients.delete(ws);
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
      if (pathname === '/ws/collab') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
        return;
      }
      if (pathname === '/ws/events') {
        eventsWss.handleUpgrade(req, socket, head, (ws) => {
          eventsWss.emit('connection', ws, req);
        });
        return;
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let currentRoomCode: string | null = null;
    let memberId = `u-${crypto.randomBytes(5).toString('hex')}`;
    let pendingKnock: { code: string; id: string } | null = null;

    const clearPendingKnock = () => {
      if (!pendingKnock) return;
      const pk = pendingKnock;
      pendingKnock = null;
      const kr = collabRooms.get(pk.code);
      if (kr && kr.knocking.delete(pk.id)) {
        notifyHostKnockQueue(kr);
      }
    };

    const leaveCurrentRoom = (reason: 'leave' | 'disconnect' | 'kicked' | 'banned' = 'leave') => {
      if (!currentRoomCode) return;
      const room = collabRooms.get(currentRoomCode);
      const code = currentRoomCode;
      currentRoomCode = null;
      if (!room) return;
      const leaving = room.members.get(memberId);
      if (!leaving) return;
      room.members.delete(memberId);

      for (const f of room.files.values()) {
        if (f.lockedBy === memberId) {
          f.lockedBy = null;
          broadcastRoom(room, { type: 'file:lockChanged', path: f.path, lockedBy: null });
        }
      }

      if (room.members.size === 0) {
        destroyRoom(room);
        return;
      }

      broadcastRoom(room, { type: 'member:left', memberId, name: leaving.name, reason });
      if (reason !== 'kicked' && reason !== 'banned') {
        pushSystemChat(room, `${leaving.name} left the session`);
      }

      if (room.hostId === memberId) {
        const next = Array.from(room.members.values())[0];
        if (next) {
          next.role = 'host';
          next.editBanned = false;
          next.permissions = { ...HOST_PERMS };
          room.hostId = next.id;
          broadcastRoom(room, { type: 'member:updated', member: serializeMember(next), hostId: room.hostId });
          pushSystemChat(room, `${next.name} is now the host`);
        }
      }
      void code;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      const type = String(msg.type || '');

      if (type === 'ping') {
        wsSend(ws, { type: 'pong', t: Date.now() });
        return;
      }

      if (type === 'room:create') {
        leaveCurrentRoom('leave');
        const requestedCode = String(msg.code || '').trim().toUpperCase();
        const code =
          /^HE-[A-Z0-9]{4,8}$/.test(requestedCode) && !collabRooms.has(requestedCode)
            ? requestedCode
            : generateRoomCode();
        const wsName = String(msg.workspaceName || 'workspace').trim().slice(0, 64) || 'workspace';
        const displayName = sanitizeDisplayName(msg.name);
        const clientKey = sanitizeClientKey(msg.clientKey);
        const cursorStyle = sanitizeCursorStyle(msg.cursorStyle);
        const color = sanitizeCursorColor(msg.cursorColor) || COLLAB_COLORS[0];
        const filesMap = new Map<string, CollabFileState>();
        const incomingFiles = Array.isArray(msg.files) ? msg.files : [];
        for (const f of incomingFiles.slice(0, 200)) {
          if (!f || typeof f !== 'object') continue;
          const rel = sanitizeRelPath((f as { path?: unknown }).path);
          if (!rel) continue;
          const content =
            typeof (f as { content?: unknown }).content === 'string'
              ? (f as { content: string }).content
              : '';
          const binRaw = (f as { binaryBase64?: unknown }).binaryBase64;
          const binaryBase64 = typeof binRaw === 'string' && binRaw.length <= 1_400_000 ? binRaw : undefined;
          filesMap.set(rel, {
            path: rel,
            content,
            ...(binaryBase64 ? { binaryBase64 } : {}),
            version: 1,
            lockedBy: null,
            updatedBy: memberId,
            updatedAt: Date.now(),
          });
        }
        const defaultRole: 'editor' | 'viewer' = msg.defaultRole === 'viewer' ? 'viewer' : 'editor';
        const defaultPerms: CollabPermissions = {
          ...DEFAULT_GUEST_PERMS,
          canEdit: defaultRole === 'editor',
          canCreateFiles: defaultRole === 'editor',
          canDeleteFiles: defaultRole === 'editor',
          canRenameFiles: defaultRole === 'editor',
          canSave: defaultRole === 'editor',
        };
        const rawPassword = typeof msg.password === 'string' ? msg.password.trim() : '';
        const pwObj = rawPassword ? hashRoomPassword(rawPassword) : { hash: '', salt: '' };
        const hostMember: CollabMember = {
          id: memberId,
          clientKey,
          name: displayName,
          color,
          cursorStyle,
          role: 'host',
          editBanned: false,
          permissions: { ...HOST_PERMS },
          folderOverrides: {},
          activeFile: typeof msg.activeFile === 'string' ? msg.activeFile : null,
          cursor: null,
          joinedAt: Date.now(),
          ws,
        };
        const room: CollabRoom = {
          code,
          workspaceName: wsName,
          hostId: memberId,
          createdAt: Date.now(),
          passwordHash: pwObj.hash,
          passwordSalt: pwObj.salt,
          settings: {
            allowJoin: true,
            defaultRole,
            allowGuestFileOps: true,
            persistToDisk: true,
            autoSnapshotIntervalSec: 60,
            defaultPermissions: defaultPerms,
            folderRules: {},
            autoAcceptShares: false,
            terminalBroadcast: false,
            requireApproval: Boolean(msg.requireApproval),
            inviteExpiresAt: 0,
            inviteToken: crypto.randomBytes(6).toString('hex'),
          },
          files: filesMap,
          yDocs: new Map(),
          members: new Map([[memberId, hostMember]]),
          knocking: new Map(),
          chat: [],
          snapshots: [],
          banned: new Map(),
          pendingShares: new Map(),
          comments: [],
          auditLog: [],
          rateBuckets: new Map(),
          dirtySinceSnapshot: false,
          lastSnapshotHash: '',
          snapshotTimer: null,
        };
        for (const f of filesMap.values()) {
          resetRoomYDoc(room, f.path, f.content);
        }
        collabRooms.set(code, room);
        currentRoomCode = code;
        takeRoomSnapshot(room, 'manual', displayName, 'Initial State');
        configureAutoSnapshotTimer(room);
        recordAudit(room, displayName, 'room.created', code, `${filesMap.size} files`);
        persistRoomNow(room);
        wsSend(ws, { type: 'room:state', room: serializeRoomState(room, memberId), isCreate: true });
        pushSystemChat(room, `${displayName} started session ${code}`);
        return;
      }

      if (type === 'room:reopen') {
        leaveCurrentRoom('leave');
        const code = String(msg.code || '').trim().toUpperCase();
        const store = readPersistedCollabStore();
        const saved = store[code];
        if (!saved) {
          wsSend(ws, { type: 'room:error', error: `Saved session "${code}" was not found.` });
          return;
        }
        if (collabRooms.has(code)) {
          wsSend(ws, { type: 'room:error', error: `Session "${code}" is already active — join it instead.` });
          return;
        }
        const displayName = sanitizeDisplayName(msg.name);
        const clientKey = sanitizeClientKey(msg.clientKey);
        const cursorStyle = sanitizeCursorStyle(msg.cursorStyle);
        const color = sanitizeCursorColor(msg.cursorColor) || COLLAB_COLORS[0];
        const filesMap = new Map<string, CollabFileState>();
        for (const f of saved.files || []) {
          const rel = sanitizeRelPath(f.path);
          if (!rel) continue;
          filesMap.set(rel, {
            path: rel,
            content: typeof f.content === 'string' ? f.content : '',
            version: Number(f.version) || 1,
            lockedBy: null,
            updatedBy: memberId,
            updatedAt: Number(f.updatedAt) || Date.now(),
          });
        }
        const hostMember: CollabMember = {
          id: memberId,
          clientKey,
          name: displayName,
          color,
          cursorStyle,
          role: 'host',
          editBanned: false,
          permissions: { ...HOST_PERMS },
          folderOverrides: {},
          activeFile: filesMap.keys().next().value || null,
          cursor: null,
          joinedAt: Date.now(),
          ws,
        };
        const room: CollabRoom = {
          code: saved.code,
          workspaceName: saved.workspaceName,
          hostId: memberId,
          createdAt: saved.createdAt,
          passwordHash: '',
          passwordSalt: '',
          settings: {
            ...saved.settings,
            folderRules: sanitizeFolderRules(saved.settings?.folderRules),
            autoAcceptShares: Boolean(saved.settings?.autoAcceptShares),
            terminalBroadcast: Boolean(saved.settings?.terminalBroadcast),
            requireApproval: Boolean(saved.settings?.requireApproval),
            inviteExpiresAt: Number(saved.settings?.inviteExpiresAt) || 0,
            inviteToken: saved.settings?.inviteToken || crypto.randomBytes(6).toString('hex'),
          },
          files: filesMap,
          yDocs: new Map(),
          members: new Map([[memberId, hostMember]]),
          knocking: new Map(),
          chat: Array.isArray(saved.chat) ? saved.chat : [],
          snapshots: Array.isArray(saved.snapshots) ? saved.snapshots : [],
          banned: new Map((saved.banned || []).map((b) => [b.clientKey, b])),
          pendingShares: new Map(),
          comments: Array.isArray(saved.comments) ? saved.comments : [],
          auditLog: Array.isArray(saved.auditLog) ? saved.auditLog : [],
          rateBuckets: new Map(),
          dirtySinceSnapshot: false,
          lastSnapshotHash: '',
          snapshotTimer: null,
        };
        for (const f of filesMap.values()) {
          resetRoomYDoc(room, f.path, f.content);
        }
        room.lastSnapshotHash = computeFilesHash(room);
        collabRooms.set(room.code, room);
        currentRoomCode = room.code;
        configureAutoSnapshotTimer(room);
        recordAudit(room, displayName, 'room.reopened', room.code, `${filesMap.size} files restored`);
        wsSend(ws, { type: 'room:state', room: serializeRoomState(room, memberId), isCreate: true });
        pushSystemChat(room, `${displayName} reopened saved session ${room.code}`);
        return;
      }

      if (type === 'room:join') {
        leaveCurrentRoom('leave');
        const code = String(msg.code || '').trim().toUpperCase();
        const room = collabRooms.get(code);
        if (!room) {
          wsSend(ws, { type: 'room:error', error: `Room "${code}" was not found or has ended.` });
          return;
        }
        const displayName = sanitizeDisplayName(msg.name);
        const clientKey = sanitizeClientKey(msg.clientKey);
        if (isBannedFromRoom(room, clientKey, displayName)) {
          wsSend(ws, { type: 'room:error', error: 'You are banned from this collaboration session.' });
          return;
        }
        if (!room.settings.allowJoin) {
          wsSend(ws, { type: 'room:error', error: `Room "${code}" is currently locked to new participants.` });
          return;
        }
        if (room.members.size >= 24) {
          wsSend(ws, { type: 'room:error', error: 'Room is full (max 24 collaborators).' });
          return;
        }
        // Expiring invite link validation
        if (room.settings.inviteExpiresAt > 0) {
          if (Date.now() > room.settings.inviteExpiresAt) {
            wsSend(ws, { type: 'room:error', error: 'This invite link has expired. Ask the host for a new link.' });
            return;
          }
          const suppliedToken = typeof msg.inviteToken === 'string' ? msg.inviteToken.trim() : '';
          if (room.settings.inviteToken && suppliedToken !== room.settings.inviteToken) {
            wsSend(ws, { type: 'room:error', error: 'Invalid or outdated invite link token.' });
            return;
          }
        }
        // Room password validation
        if (room.passwordHash) {
          const pw = typeof msg.password === 'string' ? msg.password : '';
          if (!verifyRoomPassword(pw, room.passwordHash, room.passwordSalt)) {
            wsSend(ws, { type: 'room:error', error: 'Incorrect room password.' });
            return;
          }
        }
        // Knock-to-join approval queue
        if (room.settings.requireApproval) {
          const knockId = `kn-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
          const color = pickUniqueRoomColor(room, msg.cursorColor);
          const cursorStyle = sanitizeCursorStyle(msg.cursorStyle);
          clearPendingKnock();
          pendingKnock = { code, id: knockId };
          room.knocking.set(knockId, {
            id: knockId,
            clientKey,
            name: displayName,
            color,
            cursorStyle,
            preferredId: typeof msg.preferredId === 'string' ? msg.preferredId : undefined,
            activeFile: typeof msg.activeFile === 'string' ? msg.activeFile : null,
            requestedAt: Date.now(),
            ws,
            bindRoom: (approvedCode, nextMemberId) => {
              currentRoomCode = approvedCode;
              memberId = nextMemberId;
              pendingKnock = null;
            },
          });
          notifyHostKnockQueue(room);
          wsSend(ws, { type: 'room:knocking', code, name: displayName, knockId });
          pushSystemChat(room, `${displayName} is knocking to join`);
          return;
        }
        if (
          typeof msg.preferredId === 'string' &&
          /^u-[a-f0-9]{10}$/.test(msg.preferredId) &&
          !room.members.has(msg.preferredId)
        ) {
          memberId = msg.preferredId;
        }
        const color = pickUniqueRoomColor(room, msg.cursorColor);
        const cursorStyle = sanitizeCursorStyle(msg.cursorStyle);
        const perms = { ...room.settings.defaultPermissions };
        if (room.settings.defaultRole === 'viewer') {
          perms.canEdit = false;
          perms.canCreateFiles = false;
          perms.canDeleteFiles = false;
          perms.canRenameFiles = false;
          perms.canSave = false;
        }
        const member: CollabMember = {
          id: memberId,
          clientKey,
          name: displayName,
          color,
          cursorStyle,
          role: room.settings.defaultRole,
          editBanned: false,
          permissions: perms,
          folderOverrides: {},
          activeFile: typeof msg.activeFile === 'string' ? msg.activeFile : null,
          cursor: null,
          joinedAt: Date.now(),
          ws,
        };
        room.members.set(memberId, member);
        currentRoomCode = code;
        recordAudit(room, displayName, 'member.joined', member.role);
        wsSend(ws, { type: 'room:state', room: serializeRoomState(room, memberId), isCreate: false });
        broadcastRoom(room, { type: 'member:joined', member: serializeMember(member) }, memberId);
        pushSystemChat(room, `${displayName} joined as ${member.role}`);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom('leave');
        wsSend(ws, { type: 'room:left' });
        return;
      }

      if (!currentRoomCode) return;
      const room = collabRooms.get(currentRoomCode);
      if (!room) return;
      const sender = room.members.get(memberId);
      if (!sender) return;

      if (type === 'sync:request') {
        wsSend(ws, { type: 'room:state', room: serializeRoomState(room, memberId), isResync: true });
        return;
      }

      if (type === 'member:rename') {
        const nextName = sanitizeDisplayName(msg.name);
        if (isBannedFromRoom(room, '__rename__', nextName) && sender.role !== 'host') return;
        sender.name = nextName;
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(sender), hostId: room.hostId });
        return;
      }

      if (type === 'member:setCursor') {
        const nextColor = sanitizeCursorColor(msg.color);
        const nextStyle = sanitizeCursorStyle(msg.style);
        if (nextColor) sender.color = nextColor;
        sender.cursorStyle = nextStyle;
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(sender), hostId: room.hostId });
        return;
      }

      if (type === 'cursor:move') {
        const rel = msg.file ? sanitizeRelPath(msg.file) : null;
        sender.activeFile = rel;
        if (rel && typeof msg.line === 'number' && typeof msg.column === 'number') {
          sender.cursor = {
            file: rel,
            line: Math.max(1, Math.floor(msg.line)),
            column: Math.max(1, Math.floor(msg.column)),
            selStartLine: typeof msg.selStartLine === 'number' ? Math.max(1, Math.floor(msg.selStartLine)) : undefined,
            selStartCol: typeof msg.selStartCol === 'number' ? Math.max(1, Math.floor(msg.selStartCol)) : undefined,
            selEndLine: typeof msg.selEndLine === 'number' ? Math.max(1, Math.floor(msg.selEndLine)) : undefined,
            selEndCol: typeof msg.selEndCol === 'number' ? Math.max(1, Math.floor(msg.selEndCol)) : undefined,
          };
        } else {
          sender.cursor = null;
        }
        broadcastRoom(
          room,
          { type: 'cursor:updated', memberId: sender.id, activeFile: sender.activeFile, cursor: sender.cursor },
          sender.id
        );
        return;
      }

      if (type === 'file:yjsUpdate') {
        const rel = sanitizeRelPath(msg.path);
        const updateB64 = typeof msg.update === 'string' ? msg.update : '';
        if (!rel || !updateB64) return;
        if (!canMemberEditFile(room, sender, rel)) {
          wsSend(ws, {
            type: 'room:error',
            error: sender.editBanned
              ? 'Editing has been disabled for you by the host.'
              : `You do not have permission to edit ${rel}.`,
          });
          return;
        }
        const existing = room.files.get(rel);
        const doc = ensureRoomYDoc(room, rel, existing?.content || '');
        try {
          Y.applyUpdate(doc, Buffer.from(updateB64, 'base64'), sender.id);
        } catch {
          return;
        }
        const mergedContent = doc.getText('content').toString();
        const nextVersion = (existing?.version || 0) + 1;
        const entry: CollabFileState = {
          path: rel,
          content: mergedContent,
          version: nextVersion,
          lockedBy: existing?.lockedBy || null,
          updatedBy: sender.id,
          updatedAt: Date.now(),
        };
        room.files.set(rel, entry);
        room.dirtySinceSnapshot = true;
        schedulePersistRoom(room);
        broadcastFileScoped(
          room,
          rel,
          {
            type: 'file:yjsUpdated',
            path: rel,
            update: updateB64,
            content: mergedContent,
            version: nextVersion,
            updatedBy: sender.id,
            updatedByName: sender.name,
            updatedAt: entry.updatedAt,
          },
          sender.id
        );
        return;
      }

      if (type === 'file:edit') {
        const rel = sanitizeRelPath(msg.path);
        const content = typeof msg.content === 'string' ? msg.content : null;
        if (!rel || content === null) return;
        if (!canMemberEditFile(room, sender, rel)) {
          wsSend(ws, {
            type: 'room:error',
            error: sender.editBanned
              ? 'Editing has been disabled for you by the host.'
              : `You do not have permission to edit ${rel}.`,
          });
          return;
        }
        syncYDocWithText(room, rel, content);
        const existing = room.files.get(rel);
        const nextVersion = (existing?.version || 0) + 1;
        const entry: CollabFileState = {
          path: rel,
          content,
          version: nextVersion,
          lockedBy: existing?.lockedBy || null,
          updatedBy: sender.id,
          updatedAt: Date.now(),
        };
        room.files.set(rel, entry);
        room.dirtySinceSnapshot = true;
        schedulePersistRoom(room);
        broadcastFileScoped(
          room,
          rel,
          {
            type: 'file:updated',
            path: rel,
            content,
            version: nextVersion,
            updatedBy: sender.id,
            updatedByName: sender.name,
            updatedAt: entry.updatedAt,
          },
          sender.id
        );
        return;
      }

      if (type === 'file:save') {
        const rel = sanitizeRelPath(msg.path);
        if (!rel) return;
        if (sender.role !== 'host' && (sender.editBanned || !sender.permissions.canSave || !canMemberEditFile(room, sender, rel))) {
          return;
        }
        const f = room.files.get(rel);
        if (f) {
          persistCollabFile(room, rel, f.content);
          broadcastFileScoped(room, rel, { type: 'file:saved', path: rel, by: sender.name, time: Date.now() });
        }
        return;
      }

      if (type === 'file:create') {
        const rel = sanitizeRelPath(msg.path);
        if (!rel) return;
        if (!canMemberDoFileOp(room, sender, 'canCreateFiles', rel)) {
          const access = resolveFolderAccess(rel, room.settings.folderRules, sender.folderOverrides);
          wsSend(ws, {
            type: 'room:error',
            error:
              access !== 'editable'
                ? `This folder is ${access === 'hidden' ? 'restricted' : 'read-only'}.`
                : 'Create file permission is disabled for you.',
          });
          return;
        }
        if (room.files.has(rel)) return;
        const content = typeof msg.content === 'string' ? msg.content : '';
        const entry: CollabFileState = {
          path: rel,
          content,
          version: 1,
          lockedBy: null,
          updatedBy: sender.id,
          updatedAt: Date.now(),
        };
        room.files.set(rel, entry);
        resetRoomYDoc(room, rel, content);
        room.dirtySinceSnapshot = true;
        persistCollabFile(room, rel, content);
        schedulePersistRoom(room);
        recordAudit(room, sender.name, 'file.created', rel);
        broadcastFileScoped(room, rel, { type: 'file:created', file: entry, by: sender.name });
        pushSystemChat(room, `${sender.name} created ${rel}`);
        return;
      }

      if (type === 'file:delete') {
        const rel = sanitizeRelPath(msg.path);
        if (!rel) return;
        if (!canMemberDoFileOp(room, sender, 'canDeleteFiles', rel)) {
          const access = resolveFolderAccess(rel, room.settings.folderRules, sender.folderOverrides);
          wsSend(ws, {
            type: 'room:error',
            error:
              access !== 'editable'
                ? `This folder is ${access === 'hidden' ? 'restricted' : 'read-only'}.`
                : 'Delete file permission is disabled for you.',
          });
          return;
        }
        const existing = room.files.get(rel);
        if (!existing) return;
        if (existing.lockedBy && existing.lockedBy !== sender.id && sender.role !== 'host') return;
        room.files.delete(rel);
        room.yDocs.get(rel)?.destroy();
        room.yDocs.delete(rel);
        room.dirtySinceSnapshot = true;
        schedulePersistRoom(room);
        recordAudit(room, sender.name, 'file.deleted', rel);
        broadcastFileScoped(room, rel, { type: 'file:deleted', path: rel, by: sender.name });
        pushSystemChat(room, `${sender.name} deleted ${rel}`);
        return;
      }

      if (type === 'file:rename') {
        const oldRel = sanitizeRelPath(msg.oldPath);
        const newRel = sanitizeRelPath(msg.newPath);
        if (!oldRel || !newRel || oldRel === newRel) return;
        if (
          !canMemberDoFileOp(room, sender, 'canRenameFiles', oldRel) ||
          !canMemberDoFileOp(room, sender, 'canRenameFiles', newRel)
        ) {
          wsSend(ws, { type: 'room:error', error: 'Rename is disabled for you or this folder is locked.' });
          return;
        }
        const existing = room.files.get(oldRel);
        if (!existing) return;
        room.files.delete(oldRel);
        const oldDoc = room.yDocs.get(oldRel);
        if (oldDoc) {
          room.yDocs.delete(oldRel);
          room.yDocs.set(newRel, oldDoc);
        }
        const renamed: CollabFileState = {
          ...existing,
          path: newRel,
          version: existing.version + 1,
          updatedBy: sender.id,
          updatedAt: Date.now(),
        };
        room.files.set(newRel, renamed);
        for (const c of room.comments) {
          if (c.file === oldRel) c.file = newRel;
        }
        room.dirtySinceSnapshot = true;
        schedulePersistRoom(room);
        recordAudit(room, sender.name, 'file.renamed', oldRel, `→ ${newRel}`);
        broadcastFileScoped(room, newRel, { type: 'file:renamed', oldPath: oldRel, newPath: newRel, by: sender.name });
        pushSystemChat(room, `${sender.name} renamed ${oldRel} → ${newRel}`);
        return;
      }

      // Host mid-session batch add (files or whole folders)
      if (type === 'file:addBatch') {
        if (sender.role !== 'host') {
          wsSend(ws, { type: 'room:error', error: 'Only the host can add batches of files directly.' });
          return;
        }
        const items = Array.isArray(msg.files) ? msg.files.slice(0, 100) : [];
        let addedCount = 0;
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const rel = sanitizeRelPath((item as { path?: unknown }).path);
          if (!rel) continue;
          const content =
            typeof (item as { content?: unknown }).content === 'string'
              ? (item as { content: string }).content
              : '';
          const binRaw = (item as { binaryBase64?: unknown }).binaryBase64;
          const binaryBase64 = typeof binRaw === 'string' && binRaw.length <= 1_400_000 ? binRaw : undefined;
          const prev = room.files.get(rel);
          const entry: CollabFileState = {
            path: rel,
            content,
            ...(binaryBase64 ? { binaryBase64 } : {}),
            version: (prev?.version || 0) + 1,
            lockedBy: prev?.lockedBy || null,
            updatedBy: sender.id,
            updatedAt: Date.now(),
          };
          room.files.set(rel, entry);
          if (!binaryBase64) persistCollabFile(room, rel, content);
          broadcastFileScoped(
            room,
            rel,
            prev
              ? {
                  type: 'file:updated',
                  path: rel,
                  content,
                  ...(binaryBase64 ? { binaryBase64 } : {}),
                  version: entry.version,
                  updatedBy: sender.id,
                  updatedByName: sender.name,
                  updatedAt: entry.updatedAt,
                }
              : { type: 'file:created', file: entry, by: sender.name }
          );
          addedCount += 1;
        }
        if (addedCount > 0) {
          room.dirtySinceSnapshot = true;
          pushSystemChat(room, `${sender.name} added ${addedCount} file${addedCount === 1 ? '' : 's'} to session`);
        }
        return;
      }

      // Any member can propose / share a file into the host approval queue
      if (type === 'share:submit') {
        const rel = sanitizeRelPath(msg.path);
        const content = typeof msg.content === 'string' ? msg.content : null;
        if (!rel || content === null) {
          wsSend(ws, { type: 'room:error', error: 'Invalid shared file.' });
          return;
        }
        if (content.length > 512 * 1024) {
          wsSend(ws, { type: 'room:error', error: 'Shared file exceeds 512 KB limit.' });
          return;
        }
        const canAuto =
          sender.role === 'host' ||
          (room.settings.autoAcceptShares &&
            sender.role === 'editor' &&
            !sender.editBanned &&
            resolveFolderAccess(rel, room.settings.folderRules, sender.folderOverrides) === 'editable');
        if (canAuto) {
          const entry: CollabFileState = {
            path: rel,
            content,
            version: (room.files.get(rel)?.version || 0) + 1,
            lockedBy: null,
            updatedBy: sender.id,
            updatedAt: Date.now(),
          };
          room.files.set(rel, entry);
          resetRoomYDoc(room, rel, content);
          room.dirtySinceSnapshot = true;
          persistCollabFile(room, rel, content);
          recordAudit(room, sender.name, 'share.accepted', rel, 'auto-accepted');
          broadcastFileScoped(room, rel, { type: 'file:created', file: entry, by: sender.name });
          pushSystemChat(room, `${sender.name} shared ${rel}`);
          return;
        }
        const shareId = `sh-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
        const share: CollabPendingShare = {
          id: shareId,
          senderId: sender.id,
          senderName: sender.name,
          senderColor: sender.color,
          path: rel,
          content,
          size: Buffer.byteLength(content, 'utf8'),
          createdAt: Date.now(),
        };
        room.pendingShares.set(shareId, share);
        broadcastSharesQueue(room);
        pushSystemChat(room, `${sender.name} proposed sharing ${rel} (awaiting host approval)`);
        return;
      }

      if (type === 'share:accept') {
        if (sender.role !== 'host') return;
        const shareId = String(msg.shareId || '');
        const share = room.pendingShares.get(shareId);
        if (!share) return;
        const targetFolder = typeof msg.targetFolder === 'string'
          ? msg.targetFolder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
          : '';
        const baseName = share.path.split('/').pop() || share.path;
        const finalPath = sanitizeRelPath(targetFolder ? `${targetFolder}/${baseName}` : share.path) || share.path;
        room.pendingShares.delete(shareId);
        const prev = room.files.get(finalPath);
        const entry: CollabFileState = {
          path: finalPath,
          content: share.content,
          version: (prev?.version || 0) + 1,
          lockedBy: prev?.lockedBy || null,
          updatedBy: share.senderId,
          updatedAt: Date.now(),
        };
        room.files.set(finalPath, entry);
        resetRoomYDoc(room, finalPath, share.content);
        room.dirtySinceSnapshot = true;
        persistCollabFile(room, finalPath, share.content);
        recordAudit(room, sender.name, 'share.accepted', finalPath, `from ${share.senderName}`);
        broadcastFileScoped(
          room,
          finalPath,
          prev
            ? {
                type: 'file:updated',
                path: finalPath,
                content: share.content,
                version: entry.version,
                updatedBy: share.senderId,
                updatedByName: share.senderName,
                updatedAt: entry.updatedAt,
              }
            : { type: 'file:created', file: entry, by: share.senderName }
        );
        broadcastSharesQueue(room);
        pushSystemChat(room, `${sender.name} accepted ${finalPath} from ${share.senderName}`);
        return;
      }

      if (type === 'share:reject') {
        if (sender.role !== 'host') return;
        const shareId = String(msg.shareId || '');
        const share = room.pendingShares.get(shareId);
        if (!share) return;
        room.pendingShares.delete(shareId);
        broadcastSharesQueue(room);
        recordAudit(room, sender.name, 'share.rejected', share.path, `from ${share.senderName}`);
        const targetMember = room.members.get(share.senderId);
        if (targetMember) {
          wsSend(targetMember.ws, {
            type: 'room:error',
            error: `Host declined shared file ${share.path}.`,
          });
        }
        pushSystemChat(room, `${sender.name} declined ${share.path} from ${share.senderName}`);
        return;
      }

      // Inline line-pinned review comments
      if (type === 'comment:add') {
        if (!checkCollabRateLimit(room, sender.id)) {
          wsSend(ws, { type: 'room:error', error: 'Slow down — too many comments sent.' });
          return;
        }
        const rel = sanitizeRelPath(msg.file);
        const line = Math.max(1, Math.floor(Number(msg.line) || 1));
        const text = String(msg.text || '').trim().slice(0, 600);
        if (!rel || !text) return;
        if (sender.role !== 'host' && resolveFolderAccess(rel, room.settings.folderRules, sender.folderOverrides) === 'hidden') {
          return;
        }
        const comment: CollabLineComment = {
          id: `cm-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          file: rel,
          line,
          authorId: sender.id,
          authorName: sender.name,
          authorColor: sender.color,
          text,
          resolved: false,
          time: Date.now(),
          replies: [],
        };
        room.comments.push(comment);
        if (room.comments.length > 300) room.comments.splice(0, room.comments.length - 300);
        recordAudit(room, sender.name, 'comment.added', `${rel}:${line}`);
        broadcastFileScoped(room, rel, { type: 'comment:created', comment });
        return;
      }

      if (type === 'comment:reply') {
        if (!checkCollabRateLimit(room, sender.id)) {
          wsSend(ws, { type: 'room:error', error: 'Slow down — too many replies sent.' });
          return;
        }
        const commentId = String(msg.commentId || '');
        const text = String(msg.text || '').trim().slice(0, 600);
        const target = room.comments.find((c) => c.id === commentId);
        if (!target || !text) return;
        const reply: CollabCommentReply = {
          id: `rp-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          authorId: sender.id,
          authorName: sender.name,
          authorColor: sender.color,
          text,
          time: Date.now(),
        };
        target.replies.push(reply);
        schedulePersistRoom(room);
        broadcastFileScoped(room, target.file, { type: 'comment:updated', comment: target });
        return;
      }

      if (type === 'comment:resolve') {
        const commentId = String(msg.commentId || '');
        const target = room.comments.find((c) => c.id === commentId);
        if (!target) return;
        target.resolved = typeof msg.resolved === 'boolean' ? msg.resolved : !target.resolved;
        recordAudit(room, sender.name, target.resolved ? 'comment.resolved' : 'comment.reopened', `${target.file}:${target.line}`);
        broadcastFileScoped(room, target.file, { type: 'comment:updated', comment: target });
        return;
      }

      if (type === 'comment:delete') {
        const commentId = String(msg.commentId || '');
        const idx = room.comments.findIndex((c) => c.id === commentId);
        if (idx === -1) return;
        const target = room.comments[idx];
        if (sender.role !== 'host' && target.authorId !== sender.id) return;
        room.comments.splice(idx, 1);
        recordAudit(room, sender.name, 'comment.deleted', `${target.file}:${target.line}`);
        broadcastRoom(room, { type: 'comment:deleted', commentId });
        return;
      }

      if (type === 'chat:send') {
        if (sender.role !== 'host' && !sender.permissions.canChat) {
          wsSend(ws, { type: 'room:error', error: 'Chat permission is disabled for you.' });
          return;
        }
        if (!checkCollabRateLimit(room, sender.id)) {
          wsSend(ws, { type: 'room:error', error: 'Slow down — too many chat messages sent.' });
          return;
        }
        const text = String(msg.text || '').trim().slice(0, 1000);
        if (!text) return;
        const entry: CollabChatMessage = {
          id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'chat',
          senderId: sender.id,
          senderName: sender.name,
          senderColor: sender.color,
          text,
          time: Date.now(),
        };
        room.chat.push(entry);
        if (room.chat.length > 250) room.chat.splice(0, room.chat.length - 250);
        broadcastRoom(room, { type: 'chat:message', message: entry });
        return;
      }

      if (type === 'snapshot:create') {
        if (sender.role !== 'host' && !sender.permissions.canManageSnapshots) return;
        const label = typeof msg.label === 'string' && msg.label.trim() ? msg.label.trim().slice(0, 40) : undefined;
        const snap = takeRoomSnapshot(room, 'manual', sender.name, label);
        if (snap) pushSystemChat(room, `${sender.name} saved snapshot "${snap.label}"`);
        return;
      }

      if (type === 'snapshot:get') {
        const snapId = String(msg.snapshotId || '');
        const snap = room.snapshots.find((s) => s.id === snapId);
        if (!snap) return;
        wsSend(ws, {
          type: 'snapshot:data',
          snapshotId: snap.id,
          label: snap.label,
          time: snap.time,
          files: snap.files,
        });
        return;
      }

      if (type === 'snapshot:restoreFile') {
        if (sender.role !== 'host' && !sender.permissions.canManageSnapshots) return;
        const snapId = String(msg.snapshotId || '');
        const rel = sanitizeRelPath(msg.path);
        const snap = room.snapshots.find((s) => s.id === snapId);
        if (!snap || !rel) return;
        const snapFile = snap.files.find((f) => f.path === rel);
        if (!snapFile) return;
        takeRoomSnapshot(room, 'backup', sender.name, `Before restore ${rel}`);
        const prev = room.files.get(rel);
        const entry: CollabFileState = {
          path: rel,
          content: snapFile.content,
          version: (prev?.version || 0) + 1,
          lockedBy: prev?.lockedBy || null,
          updatedBy: sender.id,
          updatedAt: Date.now(),
        };
        room.files.set(rel, entry);
        resetRoomYDoc(room, rel, snapFile.content);
        persistCollabFile(room, rel, snapFile.content);
        room.dirtySinceSnapshot = true;
        schedulePersistRoom(room);
        recordAudit(room, sender.name, 'snapshot.restoredFile', rel, snap.label);
        broadcastFileScoped(room, rel, {
          type: 'file:updated',
          path: rel,
          content: snapFile.content,
          version: entry.version,
          updatedBy: sender.id,
          updatedByName: sender.name,
          updatedAt: entry.updatedAt,
        });
        pushSystemChat(room, `${sender.name} restored ${rel} from "${snap.label}"`);
        return;
      }

      if (type === 'snapshot:restore') {
        if (sender.role !== 'host' && !sender.permissions.canManageSnapshots) return;
        const snapId = String(msg.snapshotId || '');
        const snap = room.snapshots.find((s) => s.id === snapId);
        if (!snap) return;
        // Take a safety backup before restoring
        takeRoomSnapshot(room, 'backup', sender.name, `Before restore (${snap.label})`);
        const nextFiles = new Map<string, CollabFileState>();
        const now = Date.now();
        for (const f of snap.files) {
          const prev = room.files.get(f.path);
          nextFiles.set(f.path, {
            path: f.path,
            content: f.content,
            version: (prev?.version || 0) + 1,
            lockedBy: prev?.lockedBy || null,
            updatedBy: sender.id,
            updatedAt: now,
          });
          persistCollabFile(room, f.path, f.content);
        }
        room.files = nextFiles;
        for (const f of nextFiles.values()) {
          resetRoomYDoc(room, f.path, f.content);
        }
        room.lastSnapshotHash = computeFilesHash(room);
        room.dirtySinceSnapshot = false;
        recordAudit(room, sender.name, 'snapshot.restored', snap.label);
        for (const m of room.members.values()) {
          wsSend(m.ws, { type: 'room:state', room: serializeRoomState(room, m.id), isResync: true });
        }
        pushSystemChat(room, `${sender.name} restored snapshot "${snap.label}"`);
        return;
      }

      if (type === 'follow:ping') {
        if (sender.role !== 'host') return;
        const file = msg.file ? sanitizeRelPath(msg.file) : sender.activeFile;
        const line = typeof msg.line === 'number' ? Math.max(1, Math.floor(msg.line)) : sender.cursor?.line || 1;
        if (!file) return;
        broadcastRoom(room, { type: 'follow:target', memberId: sender.id, name: sender.name, file, line }, sender.id);
        pushSystemChat(room, `${sender.name} summoned everyone to ${file}:${line}`);
        return;
      }

      // Host-only authority controls
      if (sender.role !== 'host') return;

      if (type === 'snapshot:delete') {
        const snapId = String(msg.snapshotId || '');
        room.snapshots = room.snapshots.filter((s) => s.id !== snapId);
        broadcastRoom(room, { type: 'snapshot:list', snapshots: room.snapshots.map(serializeSnapshotMeta) });
        return;
      }

      if (type === 'file:toggleLock') {
        const rel = sanitizeRelPath(msg.path);
        if (!rel) return;
        const f = room.files.get(rel);
        if (!f) return;
        f.lockedBy = f.lockedBy ? null : sender.id;
        broadcastRoom(room, { type: 'file:lockChanged', path: rel, lockedBy: f.lockedBy, byName: sender.name });
        pushSystemChat(room, `${sender.name} ${f.lockedBy ? 'locked' : 'unlocked'} ${rel}`);
        return;
      }

      if (type === 'member:setRole') {
        const targetId = String(msg.memberId || '');
        const nextRole = msg.role === 'viewer' ? 'viewer' : 'editor';
        const target = room.members.get(targetId);
        if (!target || target.id === room.hostId) return;
        target.role = nextRole;
        if (nextRole === 'viewer') {
          target.permissions.canEdit = false;
          target.permissions.canCreateFiles = false;
          target.permissions.canDeleteFiles = false;
          target.permissions.canRenameFiles = false;
          target.permissions.canSave = false;
        } else if (!target.editBanned) {
          target.permissions = { ...room.settings.defaultPermissions, canEdit: true };
        }
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(target), hostId: room.hostId });
        pushSystemChat(room, `${target.name} is now ${nextRole}`);
        return;
      }

      if (type === 'member:toggleBanEdit') {
        const targetId = String(msg.memberId || '');
        const target = room.members.get(targetId);
        if (!target || target.id === room.hostId) return;
        target.editBanned = !target.editBanned;
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(target), hostId: room.hostId });
        pushSystemChat(
          room,
          target.editBanned
            ? `${sender.name} banned ${target.name} from editing`
            : `${sender.name} restored editing for ${target.name}`
        );
        return;
      }

      if (type === 'terminal:broadcast') {
        if (!room.settings.terminalBroadcast) return;
        const kind = msg.kind === 'cmd' || msg.kind === 'err' || msg.kind === 'ok' ? msg.kind : 'out';
        const text = String(msg.text || '').slice(0, 4000);
        if (!text) return;
        broadcastRoom(
          room,
          { type: 'terminal:output', senderName: sender.name, kind, text, time: Date.now() },
          sender.id
        );
        return;
      }

      if (type === 'member:setFolderOverride') {
        const targetId = String(msg.memberId || '');
        const folder = String(msg.folder || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        const level = msg.level;
        const target = room.members.get(targetId);
        if (!target || target.id === room.hostId || !folder || folder.includes('..')) return;
        if (level === 'inherit' || level === null || level === '') {
          delete target.folderOverrides[folder];
        } else if (level === 'editable' || level === 'readonly' || level === 'hidden') {
          target.folderOverrides[folder] = level;
        } else {
          return;
        }
        recordAudit(room, sender.name, 'member.folderOverride', target.name, `${folder}/ → ${level || 'inherit'}`);
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(target), hostId: room.hostId });
        wsSend(target.ws, {
          type: 'room:state',
          room: serializeRoomState(room, target.id),
          isResync: true,
        });
        return;
      }

      if (type === 'member:setPermissions') {
        const targetId = String(msg.memberId || '');
        const target = room.members.get(targetId);
        if (!target || target.id === room.hostId) return;
        target.permissions = normalizePerms(msg.permissions, target.permissions);
        recordAudit(room, sender.name, 'member.permissions', target.name);
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(target), hostId: room.hostId });
        return;
      }

      if (type === 'member:transferHost') {
        const targetId = String(msg.memberId || '');
        const target = room.members.get(targetId);
        if (!target || target.id === room.hostId) return;
        sender.role = 'editor';
        sender.permissions = { ...room.settings.defaultPermissions, canEdit: true };
        target.role = 'host';
        target.editBanned = false;
        target.permissions = { ...HOST_PERMS };
        room.hostId = target.id;
        recordAudit(room, sender.name, 'host.transferred', target.name);
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(sender), hostId: room.hostId });
        broadcastRoom(room, { type: 'member:updated', member: serializeMember(target), hostId: room.hostId });
        pushSystemChat(room, `${sender.name} transferred host to ${target.name}`);
        return;
      }

      if (type === 'member:kick') {
        const targetId = String(msg.memberId || '');
        const target = room.members.get(targetId);
        if (!target || target.id === room.hostId) return;
        recordAudit(room, sender.name, 'member.kicked', target.name);
        wsSend(target.ws, { type: 'room:kicked', reason: 'Removed by the session host.' });
        room.members.delete(targetId);
        broadcastRoom(room, { type: 'member:left', memberId: targetId, name: target.name, reason: 'kicked' });
        pushSystemChat(room, `${target.name} was kicked by host`);
        return;
      }

      if (type === 'member:ban') {
        const targetId = String(msg.memberId || '');
        const target = room.members.get(targetId);
        if (!target || target.id === room.hostId) return;
        const banEntry: CollabBanEntry = {
          clientKey: target.clientKey,
          name: target.name,
          bannedAt: Date.now(),
        };
        room.banned.set(target.clientKey, banEntry);
        recordAudit(room, sender.name, 'member.banned', target.name);
        wsSend(target.ws, { type: 'room:kicked', reason: 'You were banned from this collaboration session.' });
        room.members.delete(targetId);
        broadcastRoom(room, { type: 'member:left', memberId: targetId, name: target.name, reason: 'banned' });
        broadcastRoom(room, { type: 'room:bannedUpdated', banned: Array.from(room.banned.values()) });
        pushSystemChat(room, `${target.name} was banned by host`);
        return;
      }

      if (type === 'member:unban') {
        const key = String(msg.clientKey || '');
        if (!key || !room.banned.has(key)) return;
        const entry = room.banned.get(key)!;
        room.banned.delete(key);
        recordAudit(room, sender.name, 'member.unbanned', entry.name);
        broadcastRoom(room, { type: 'room:bannedUpdated', banned: Array.from(room.banned.values()) });
        pushSystemChat(room, `${entry.name} was unbanned by host`);
        return;
      }

      if (type === 'knock:approve') {
        const knockId = String(msg.knockId || '');
        const req = room.knocking.get(knockId);
        if (!req) return;
        room.knocking.delete(knockId);
        notifyHostKnockQueue(room);
        if (req.ws.readyState !== WebSocket.OPEN) return;
        const guestId =
          req.preferredId && /^u-[a-f0-9]{10}$/.test(req.preferredId) && !room.members.has(req.preferredId)
            ? req.preferredId
            : `u-${crypto.randomBytes(5).toString('hex')}`;
        const perms = { ...room.settings.defaultPermissions };
        if (room.settings.defaultRole === 'viewer') {
          perms.canEdit = false;
          perms.canCreateFiles = false;
          perms.canDeleteFiles = false;
          perms.canRenameFiles = false;
          perms.canSave = false;
        }
        const guest: CollabMember = {
          id: guestId,
          clientKey: req.clientKey,
          name: req.name,
          color: req.color,
          cursorStyle: req.cursorStyle,
          role: room.settings.defaultRole,
          editBanned: false,
          permissions: perms,
          folderOverrides: {},
          activeFile: req.activeFile,
          cursor: null,
          joinedAt: Date.now(),
          ws: req.ws,
        };
        room.members.set(guestId, guest);
        // Bind approved guest socket closure so subsequent room messages route properly
        req.bindRoom(room.code, guestId);
        wsSend(req.ws, {
          type: 'room:knockApproved',
          code: room.code,
          preferredId: guestId,
          room: serializeRoomState(room, guestId),
        });
        broadcastRoom(room, { type: 'member:joined', member: serializeMember(guest) }, guestId);
        recordAudit(room, sender.name, 'knock.approved', guest.name);
        pushSystemChat(room, `${sender.name} approved ${guest.name} to join`);
        return;
      }

      if (type === 'knock:deny') {
        const knockId = String(msg.knockId || '');
        const req = room.knocking.get(knockId);
        if (!req) return;
        room.knocking.delete(knockId);
        notifyHostKnockQueue(room);
        wsSend(req.ws, { type: 'room:error', error: 'The host declined your request to join.' });
        recordAudit(room, sender.name, 'knock.denied', req.name);
        return;
      }

      if (type === 'room:setSettings') {
        if (typeof msg.allowJoin === 'boolean') room.settings.allowJoin = msg.allowJoin;
        if (msg.defaultRole === 'editor' || msg.defaultRole === 'viewer') room.settings.defaultRole = msg.defaultRole;
        if (typeof msg.allowGuestFileOps === 'boolean') room.settings.allowGuestFileOps = msg.allowGuestFileOps;
        if (typeof msg.persistToDisk === 'boolean') room.settings.persistToDisk = msg.persistToDisk;
        if (typeof msg.autoAcceptShares === 'boolean') room.settings.autoAcceptShares = msg.autoAcceptShares;
        if (typeof msg.terminalBroadcast === 'boolean') room.settings.terminalBroadcast = msg.terminalBroadcast;
        if (typeof msg.requireApproval === 'boolean') room.settings.requireApproval = msg.requireApproval;
        if (typeof msg.password === 'string') {
          const trimmedPw = msg.password.trim();
          if (trimmedPw) {
            const pw = hashRoomPassword(trimmedPw);
            room.passwordHash = pw.hash;
            room.passwordSalt = pw.salt;
            recordAudit(room, sender.name, 'room.passwordSet');
          } else {
            room.passwordHash = '';
            room.passwordSalt = '';
            recordAudit(room, sender.name, 'room.passwordCleared');
          }
        }
        if (typeof msg.inviteExpiresInMin === 'number') {
          const mins = Math.max(0, Math.min(10080, msg.inviteExpiresInMin));
          room.settings.inviteExpiresAt = mins === 0 ? 0 : Date.now() + mins * 60_000;
          room.settings.inviteToken = crypto.randomBytes(6).toString('hex');
          recordAudit(room, sender.name, 'room.inviteExpiry', mins === 0 ? 'never' : `${mins}m`);
        }
        if (typeof msg.autoSnapshotIntervalSec === 'number') {
          const valid = [0, 30, 60, 120, 300];
          room.settings.autoSnapshotIntervalSec = valid.includes(msg.autoSnapshotIntervalSec)
            ? msg.autoSnapshotIntervalSec
            : 60;
          configureAutoSnapshotTimer(room);
        }
        if (msg.defaultPermissions && typeof msg.defaultPermissions === 'object') {
          room.settings.defaultPermissions = normalizePerms(msg.defaultPermissions, room.settings.defaultPermissions);
        }
        let rulesChanged = false;
        if (msg.folderRules && typeof msg.folderRules === 'object') {
          room.settings.folderRules = sanitizeFolderRules(msg.folderRules);
          rulesChanged = true;
        }
        schedulePersistRoom(room);
        broadcastRoom(room, {
          type: 'settings:updated',
          settings: room.settings,
          hasPassword: Boolean(room.passwordHash),
        });
        if (rulesChanged) {
          for (const m of room.members.values()) {
            if (m.id === room.hostId) continue;
            wsSend(m.ws, {
              type: 'room:state',
              room: serializeRoomState(room, m.id),
              isResync: true,
            });
          }
        }
        return;
      }

      if (type === 'room:close') {
        broadcastRoom(room, { type: 'room:closed', reason: 'The host ended the collaboration session.' });
        destroyRoom(room);
        currentRoomCode = null;
        return;
      }
    });

    ws.on('close', () => {
      clearPendingKnock();
      leaveCurrentRoom('disconnect');
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start Helium server:', err);
  process.exit(1);
});
