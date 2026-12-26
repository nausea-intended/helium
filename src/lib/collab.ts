export type CollabRole = 'host' | 'editor' | 'viewer';

export type CursorStyle = 'line' | 'block' | 'underline' | 'bar' | 'arrow';

export interface CollabPermissions {
  canEdit: boolean;
  canCreateFiles: boolean;
  canDeleteFiles: boolean;
  canRenameFiles: boolean;
  canSave: boolean;
  canChat: boolean;
  canManageSnapshots: boolean;
}

export interface CollabCursor {
  file: string;
  line: number;
  column: number;
  selStartLine?: number;
  selStartCol?: number;
  selEndLine?: number;
  selEndCol?: number;
}

export interface CollabMember {
  id: string;
  clientKey?: string;
  name: string;
  color: string;
  cursorStyle: CursorStyle;
  role: CollabRole;
  editBanned: boolean;
  permissions: CollabPermissions;
  folderOverrides?: Record<string, FolderAccessLevel>;
  activeFile: string | null;
  cursor: CollabCursor | null;
  joinedAt: number;
}

export interface CollabFileMeta {
  path: string;
  content: string;
  binaryBase64?: string;
  version: number;
  lockedBy: string | null;
  updatedBy: string;
  updatedAt: number;
  yjsState?: string;
}

export interface CollabChatMessage {
  id: string;
  kind: 'chat' | 'system';
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  time: number;
}

export interface CollabSnapshotMeta {
  id: string;
  label: string;
  kind: 'auto' | 'manual' | 'backup';
  author: string;
  time: number;
  fileCount: number;
  changedFiles: number;
}

export interface CollabBanEntry {
  clientKey: string;
  name: string;
  bannedAt: number;
}

export type FolderAccessLevel = 'editable' | 'readonly' | 'hidden';

export interface CollabPendingShare {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  path: string;
  content: string;
  size: number;
  createdAt: number;
}

export interface CollabCommentReply {
  id: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  text: string;
  time: number;
}

export interface CollabLineComment {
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

export interface CollabAuditEntry {
  id: string;
  time: number;
  actor: string;
  action: string;
  target?: string;
  detail?: string;
}

export interface CollabHistorySummary {
  code: string;
  workspaceName: string;
  createdAt: number;
  updatedAt: number;
  fileCount: number;
  snapshotCount: number;
  commentCount: number;
  auditCount: number;
  active: boolean;
}

export interface CollabKnockRequest {
  id: string;
  name: string;
  color: string;
  cursorStyle: CursorStyle;
  requestedAt: number;
}

export interface CollabRoomSettings {
  allowJoin: boolean;
  defaultRole: 'editor' | 'viewer';
  allowGuestFileOps: boolean;
  persistToDisk: boolean;
  autoSnapshotIntervalSec: number;
  defaultPermissions: CollabPermissions;
  folderRules: Record<string, FolderAccessLevel>;
  autoAcceptShares: boolean;
  terminalBroadcast?: boolean;
  requireApproval?: boolean;
  inviteExpiresAt?: number;
  inviteToken?: string;
}

export interface CollabRoomSnapshot {
  code: string;
  workspaceName: string;
  hostId: string;
  selfId: string;
  createdAt: number;
  hasPassword?: boolean;
  settings: CollabRoomSettings;
  members: CollabMember[];
  files: CollabFileMeta[];
  chat: CollabChatMessage[];
  snapshots: CollabSnapshotMeta[];
  banned: CollabBanEntry[];
  pendingShares: CollabPendingShare[];
  comments: CollabLineComment[];
  auditLog: CollabAuditEntry[];
  knocking?: CollabKnockRequest[];
}

export type ActivityStatusMode = 'coding' | 'debugging' | 'reviewing' | 'idle';

export interface ActivityPrefs {
  enabled: boolean;
  status: ActivityStatusMode;
  showFile: boolean;
  showWorkspace: boolean;
  showElapsed: boolean;
  customNote: string;
  discordClientId: string;
}

export interface RemoteCursorDisplay {
  id: string;
  name: string;
  color: string;
  cursorStyle: CursorStyle;
  cursor: CollabCursor;
}

export interface LocalCursorPrefs {
  color: string;
  style: CursorStyle;
  applyToApp: boolean;
  springSmoothing?: boolean;
  idleFadeSec?: number;
}

export const CURSOR_COLOR_PRESETS = [
  '#3794FF', // Blue
  '#89D185', // Green
  '#F48771', // Coral
  '#C586C0', // Purple
  '#4EC9B0', // Teal
  '#DCDCAA', // Yellow
  '#CE9178', // Orange
  '#9CDCFE', // Sky
  '#FF6B9D', // Pink
  '#A3E635', // Lime
  '#F59E0B', // Amber
  '#818CF8', // Indigo
];

export const DEFAULT_PERMISSIONS: CollabPermissions = {
  canEdit: true,
  canCreateFiles: true,
  canDeleteFiles: true,
  canRenameFiles: true,
  canSave: true,
  canChat: true,
  canManageSnapshots: false,
};

const NAME_KEY = 'helium_collab_name_v1';
const CLIENT_KEY_STORAGE = 'helium_collab_client_key_v1';
const CURSOR_PREFS_KEY = 'helium_collab_cursor_prefs_v1';

export function isValidHexColor(raw: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(raw);
}

export function loadCollabName(): string {
  try {
    const saved = localStorage.getItem(NAME_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 28);
  } catch {
    // ignore
  }
  return `Dev-${Math.floor(100 + Math.random() * 899)}`;
}

export function saveCollabName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, 28));
  } catch {
    // ignore
  }
}

export function loadCollabClientKey(): string {
  try {
    const saved = localStorage.getItem(CLIENT_KEY_STORAGE);
    if (saved && /^[a-zA-Z0-9_-]{10,48}$/.test(saved)) return saved;
    const next = `ck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CLIENT_KEY_STORAGE, next);
    return next;
  } catch {
    return `ck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function loadCollabCursorPrefs(): LocalCursorPrefs {
  try {
    const raw = localStorage.getItem(CURSOR_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalCursorPrefs>;
      const color = typeof parsed.color === 'string' && isValidHexColor(parsed.color) ? parsed.color : '#3794FF';
      const style: CursorStyle =
        parsed.style === 'block' || parsed.style === 'underline' || parsed.style === 'bar' || parsed.style === 'arrow'
          ? parsed.style
          : 'line';
      const idleFadeSec =
        typeof parsed.idleFadeSec === 'number' && parsed.idleFadeSec >= 0 && parsed.idleFadeSec <= 60
          ? parsed.idleFadeSec
          : 0;
      return {
        color,
        style,
        applyToApp: Boolean(parsed.applyToApp),
        springSmoothing: parsed.springSmoothing !== false,
        idleFadeSec,
      };
    }
  } catch {
    // ignore
  }
  return { color: '#3794FF', style: 'line', applyToApp: false, springSmoothing: true, idleFadeSec: 0 };
}

export function saveCollabCursorPrefs(prefs: LocalCursorPrefs): void {
  try {
    localStorage.setItem(CURSOR_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export const POINTER_ARROW_PATH =
  'M6.2 4.3 L22.9 10.0 C24.6 10.6 24.6 12.6 23.0 13.3 L15.8 16.3 L12.9 23.2 C12.2 24.9 10.1 24.8 9.5 23.1 L4.1 6.4 C3.5 4.7 4.6 3.7 6.2 4.3 Z';

export const MCP_DELTA_PATH =
  'M4.9 3.6 L23.5 11.1 C24.9 11.7 24.8 13.0 23.3 13.2 C16.6 14.0 14.0 16.6 13.2 23.3 C13.0 24.8 11.7 24.9 11.1 23.5 L3.6 4.9 C3.1 3.7 3.7 3.1 4.9 3.6 Z';

const MCP_CURSOR_COLOR_KEY = 'helium_mcp_cursor_color_v1';

function hexToRgb(hex: string): [number, number, number] {
  const safe = isValidHexColor(hex) ? hex : '#3794FF';
  return [
    parseInt(safe.slice(1, 3), 16),
    parseInt(safe.slice(3, 5), 16),
    parseInt(safe.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h * 360, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360 / 360;
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  if (s === 0) {
    const v = l * 255;
    return rgbToHex(v, v, v);
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return rgbToHex(
    hue2rgb(p, q, hn + 1 / 3) * 255,
    hue2rgb(p, q, hn) * 255,
    hue2rgb(p, q, hn - 1 / 3) * 255
  );
}

/**
 * Computes a harmonious two-stop gradient from any hex color.
 * For MCP delta cursors we shift hue further (like cyan → violet).
 */
export function buildHexGradientPair(hex: string, hueShift = 18): [string, string] {
  const safe = isValidHexColor(hex) ? hex : '#3794FF';
  const [r, g, b] = hexToRgb(safe);
  const [h, s, l] = rgbToHsl(r, g, b);
  const start = hslToHex(h, Math.min(1, s + 0.04), Math.min(0.76, l + 0.09));
  const end = hslToHex(h + hueShift, Math.min(1, s + 0.08), Math.max(0.34, l - 0.14));
  return [start, end];
}

export function getCursorContrastText(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F1115' : '#FFFFFF';
}

export function loadMcpCursorColor(): string {
  try {
    const saved = localStorage.getItem(MCP_CURSOR_COLOR_KEY);
    if (saved && isValidHexColor(saved)) return saved;
  } catch {
    // ignore
  }
  return '#1FA2FF';
}

export function saveMcpCursorColor(color: string): void {
  try {
    if (isValidHexColor(color)) localStorage.setItem(MCP_CURSOR_COLOR_KEY, color);
  } catch {
    // ignore
  }
}

/**
 * Exclusive concave swooping delta pointer used ONLY for MCP connections.
 */
export function buildMcpDeltaCursorCss(color: string): string {
  const [gStart, gEnd] = buildHexGradientPair(color, 52);
  const s1 = encodeURIComponent(gStart);
  const s2 = encodeURIComponent(gEnd);
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 28 28'>` +
    `<defs><linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'>` +
    `<stop offset='0%' stop-color='${s1}'/><stop offset='100%' stop-color='${s2}'/>` +
    `</linearGradient></defs>` +
    `<path d='${MCP_DELTA_PATH}' transform='translate(0.4 1.2)' fill='%23000000' fill-opacity='0.24'/>` +
    `<path d='${MCP_DELTA_PATH}' fill='url(%23g)'/>` +
    `</svg>`;
  return `url("data:image/svg+xml;utf8,${svg}") 3 3, auto`;
}

export function buildAppCursorCss(color: string, style: CursorStyle): string {
  const safeColor = isValidHexColor(color) ? color : '#3794FF';
  const [gStart, gEnd] = buildHexGradientPair(safeColor, 14);
  const c = encodeURIComponent(safeColor);
  const s1 = encodeURIComponent(gStart);
  const s2 = encodeURIComponent(gEnd);

  if (style === 'line') {
    // Smooth rounded chunky clicking pointer (replaces I-Beam)
    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 28 28'>` +
      `<defs><linearGradient id='g' x1='0%' y1='0%' x2='20%' y2='100%'>` +
      `<stop offset='0%' stop-color='${s1}'/><stop offset='100%' stop-color='${s2}'/>` +
      `</linearGradient></defs>` +
      `<path d='${POINTER_ARROW_PATH}' transform='translate(0.3 1.2)' fill='%23000000' fill-opacity='0.26'/>` +
      `<path d='${POINTER_ARROW_PATH}' fill='url(%23g)'/>` +
      `</svg>`;
    return `url("data:image/svg+xml;utf8,${svg}") 4 4, auto`;
  }

  if (style === 'bar') {
    // Sleek rounded capsule caret with soft halo ring
    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 28 28'>` +
      `<rect x='10.5' y='4.8' width='7' height='20.4' rx='3.5' fill='%23000000' fill-opacity='0.24'/>` +
      `<circle cx='14' cy='14' r='9.5' fill='${c}' fill-opacity='0.14' stroke='${c}' stroke-opacity='0.35' stroke-width='1.1'/>` +
      `<rect x='10.8' y='3.8' width='6.4' height='20.4' rx='3.2' fill='${c}' stroke='%23FFFFFF' stroke-width='1.8'/>` +
      `</svg>`;
    return `url("data:image/svg+xml;utf8,${svg}") 13 13, auto`;
  }

  if (style === 'block') {
    // Soft rounded squircle lens with precision center dot
    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 28 28'>` +
      `<rect x='4.8' y='5.8' width='18.4' height='18.4' rx='6.2' fill='none' stroke='%23000000' stroke-opacity='0.24' stroke-width='3'/>` +
      `<rect x='4.8' y='4.8' width='18.4' height='18.4' rx='6.2' fill='${c}' fill-opacity='0.22' stroke='%23FFFFFF' stroke-width='3'/>` +
      `<rect x='4.8' y='4.8' width='18.4' height='18.4' rx='6.2' fill='none' stroke='${c}' stroke-width='1.8'/>` +
      `<circle cx='14' cy='14' r='2.6' fill='${c}' stroke='%23FFFFFF' stroke-width='1.2'/>` +
      `</svg>`;
    return `url("data:image/svg+xml;utf8,${svg}") 13 13, auto`;
  }

  if (style === 'underline') {
    // Smooth mini rounded pointer gliding over a sleek pill baseline bar
    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 28 28'>` +
      `<defs><linearGradient id='g' x1='0%' y1='0%' x2='20%' y2='100%'>` +
      `<stop offset='0%' stop-color='${s1}'/><stop offset='100%' stop-color='${s2}'/>` +
      `</linearGradient></defs>` +
      `<g transform='translate(0.5 0.2) scale(0.76)'>` +
      `<path d='${POINTER_ARROW_PATH}' transform='translate(0.3 1.4)' fill='%23000000' fill-opacity='0.26'/>` +
      `<path d='${POINTER_ARROW_PATH}' fill='url(%23g)'/>` +
      `</g>` +
      `<rect x='4.2' y='22.0' width='19.6' height='3.8' rx='1.9' fill='%23000000' fill-opacity='0.24'/>` +
      `<rect x='4.2' y='20.8' width='19.6' height='3.8' rx='1.9' fill='${c}' stroke='%23FFFFFF' stroke-width='1.4'/>` +
      `</svg>`;
    return `url("data:image/svg+xml;utf8,${svg}") 4 4, auto`;
  }

  // 'arrow': Crisp outlined rounded pointer with white rim (distinct from gradient Pointer)
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 28 28'>` +
    `<path d='${POINTER_ARROW_PATH}' transform='translate(0.3 1.3)' fill='%23000000' fill-opacity='0.26'/>` +
    `<path d='${POINTER_ARROW_PATH}' fill='${c}' stroke='%23FFFFFF' stroke-width='2.0' stroke-linejoin='round' stroke-linecap='round'/>` +
    `</svg>`;
  return `url("data:image/svg+xml;utf8,${svg}") 4 4, auto`;
}

export function resolveFolderAccess(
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

export function extractFoldersFromPaths(paths: string[]): string[] {
  const set = new Set<string>();
  for (const p of paths) {
    const clean = p.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = clean.split('/');
    let cur = '';
    for (let i = 0; i < parts.length - 1; i += 1) {
      cur = cur ? `${cur}/${parts[i]}` : parts[i];
      if (cur) set.add(cur);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

const ACTIVITY_PREFS_KEY = 'helium_activity_prefs_v1';

export const DEFAULT_ACTIVITY_PREFS: ActivityPrefs = {
  enabled: true,
  status: 'coding',
  showFile: true,
  showWorkspace: true,
  showElapsed: true,
  customNote: '',
  discordClientId: '',
};

export function loadActivityPrefs(): ActivityPrefs {
  try {
    const raw = localStorage.getItem(ACTIVITY_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ActivityPrefs>;
      const status: ActivityStatusMode =
        p.status === 'debugging' || p.status === 'reviewing' || p.status === 'idle' ? p.status : 'coding';
      return {
        enabled: p.enabled !== false,
        status,
        showFile: p.showFile !== false,
        showWorkspace: p.showWorkspace !== false,
        showElapsed: p.showElapsed !== false,
        customNote: typeof p.customNote === 'string' ? p.customNote.slice(0, 60) : '',
        discordClientId: typeof p.discordClientId === 'string' ? p.discordClientId.replace(/[^0-9]/g, '').slice(0, 24) : '',
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_ACTIVITY_PREFS };
}

export function saveActivityPrefs(prefs: ActivityPrefs): void {
  try {
    localStorage.setItem(ACTIVITY_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function parseCollabInviteUri(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    if (/^(https?|helium):\/\//i.test(trimmed)) {
      return new URL(trimmed);
    }
    if (trimmed.startsWith('?') || /^collab=/i.test(trimmed)) {
      const qs = trimmed.startsWith('?') ? trimmed : `?${trimmed}`;
      return new URL(`helium://join${qs}`);
    }
  } catch {
    // invalid URI
  }
  return null;
}

export function extractRoomCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const url = parseCollabInviteUri(trimmed);
  if (url) {
    const param = url.searchParams.get('collab') || url.searchParams.get('code');
    if (param) return param.trim().toUpperCase();
  }
  return trimmed.toUpperCase();
}

const COLLAB_SERVER_KEY = 'helium:collab-server-url';

export function normalizeCollabWsUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const withProto = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    let wsProto: string;
    if (parsed.protocol === 'https:' || parsed.protocol === 'wss:') wsProto = 'wss:';
    else if (parsed.protocol === 'http:' || parsed.protocol === 'ws:') wsProto = 'ws:';
    else return '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const wsPath = cleanPath.endsWith('/ws/collab')
      ? cleanPath
      : `${cleanPath || ''}/ws/collab`;
    return `${wsProto}//${parsed.host}${wsPath}`;
  } catch {
    return '';
  }
}

export function loadCollabServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved = window.localStorage.getItem(COLLAB_SERVER_KEY) || '';
    return saved ? normalizeCollabWsUrl(saved) : '';
  } catch {
    return '';
  }
}

export function saveCollabServerUrl(raw: string): string {
  const normalized = raw.trim() ? normalizeCollabWsUrl(raw) : '';
  if (typeof window !== 'undefined') {
    try {
      if (normalized) window.localStorage.setItem(COLLAB_SERVER_KEY, normalized);
      else window.localStorage.removeItem(COLLAB_SERVER_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return normalized;
}

export function isLoopbackHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return !h || h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

export function isLocalWindowOrigin(): boolean {
  if (typeof window === 'undefined') return true;
  return isLoopbackHostname(window.location.hostname);
}

export function getCollabServerDisplayHost(wsUrl: string): string {
  if (!wsUrl) {
    if (typeof window !== 'undefined' && !isLoopbackHostname(window.location.hostname)) {
      return `Cloud (${window.location.host})`;
    }
    return 'This PC (localhost)';
  }
  try {
    return new URL(wsUrl).host;
  } catch {
    return wsUrl;
  }
}

export function buildCollabInviteUrl(
  code: string,
  inviteToken?: string,
  serverWsUrl?: string,
  preferredOrigin?: string,
  p2pPeerId?: string | null
): string {
  const cleanServer = serverWsUrl ? normalizeCollabWsUrl(serverWsUrl) : '';
  if (typeof window === 'undefined') {
    const qs = new URLSearchParams({ collab: code });
    if (inviteToken) qs.set('token', inviteToken);
    if (cleanServer) qs.set('server', cleanServer);
    if (p2pPeerId) qs.set('p2p', p2pPeerId);
    return `?${qs.toString()}`;
  }

  // Priority 1: Explicit Relay server -> share link pointing to relay's HTTPS origin
  if (cleanServer) {
    let baseHref = window.location.href;
    try {
      const wsParsed = new URL(cleanServer);
      const httpProto = wsParsed.protocol === 'wss:' ? 'https:' : 'http:';
      baseHref = `${httpProto}//${wsParsed.host}/`;
    } catch {
      // fallback
    }
    const url = new URL(baseHref);
    url.searchParams.set('collab', code);
    if (inviteToken) url.searchParams.set('token', inviteToken);
    else url.searchParams.delete('token');
    url.searchParams.set('server', cleanServer);
    return url.toString();
  }

  // Priority 2: Worldwide P2P link when running locally / on Desktop (works anywhere across the internet!)
  if (p2pPeerId && isLocalWindowOrigin()) {
    const qs = new URLSearchParams({ collab: code, p2p: p2pPeerId });
    if (inviteToken) qs.set('token', inviteToken);
    return `helium://join?${qs.toString()}`;
  }

  // Priority 3: Preferred LAN origin or current public web URL
  const url = new URL(preferredOrigin || window.location.href);
  url.searchParams.set('collab', code);
  if (inviteToken) url.searchParams.set('token', inviteToken);
  else url.searchParams.delete('token');
  url.searchParams.delete('server');
  url.searchParams.delete('p2p');
  return url.toString();
}

export function extractInviteToken(input: string): string {
  const url = parseCollabInviteUri(input);
  return url?.searchParams.get('token')?.trim() || '';
}

export function extractInviteP2p(input: string): string {
  const url = parseCollabInviteUri(input);
  return url?.searchParams.get('p2p')?.trim() || '';
}

export function extractInviteServer(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const url = parseCollabInviteUri(trimmed);
  if (!url) return '';
  const explicit = url.searchParams.get('server')?.trim();
  if (explicit) return normalizeCollabWsUrl(explicit);
  // If pasted HTTP(S) invite URL points at a different host than the current window (and is not P2P),
  // connect directly to that host's /ws/collab endpoint automatically.
  if (
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    !url.searchParams.get('p2p') &&
    typeof window !== 'undefined' &&
    url.host !== window.location.host
  ) {
    return normalizeCollabWsUrl(url.origin);
  }
  return '';
}

export function getCollabWsUrl(overrideServerUrl?: string): string {
  const candidate = overrideServerUrl ? normalizeCollabWsUrl(overrideServerUrl) : loadCollabServerUrl();
  if (candidate) return candidate;
  if (typeof window === 'undefined') return 'ws://127.0.0.1:3000/ws/collab';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/collab`;
}

export function getEventsWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://127.0.0.1:3000/ws/events';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/events`;
}

export function getUrlCollabCode(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('collab');
  return raw && raw.trim() ? raw.trim().toUpperCase() : null;
}

export function getUrlCollabServer(): string {
  if (typeof window === 'undefined') return '';
  const raw = new URLSearchParams(window.location.search).get('server');
  return raw ? normalizeCollabWsUrl(raw) : '';
}

export function getUrlCollabP2p(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('p2p');
  return raw && raw.trim() ? raw.trim() : null;
}

export function getUrlCollabToken(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('token');
  return raw && raw.trim() ? raw.trim() : null;
}
