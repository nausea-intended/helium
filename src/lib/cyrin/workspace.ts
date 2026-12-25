/**
 * Workspace state management, localStorage persistence, and pure-TS ZIP archive exporter.
 */

import { crc32 } from './formats';

export interface WorkspaceFile {
  path: string;
  content: string;
  savedContent: string;
  binaryBase64?: string;
  mime?: string;
  updatedAt: number;
}

export interface ProjectWorkspace {
  id: string;
  name: string;
  template: 'basic' | 'canvas' | 'browser' | 'custom';
  files: WorkspaceFile[];
  fileCount?: number;
  lastOpened: number;
  lastBuildOk?: boolean;
  lastBuildAt?: number;
  lastBuildDurationMs?: number;
}

const STORAGE_KEY = 'helium_cyrin_workspaces_v1';
const ACTIVE_KEY = 'helium_cyrin_active_ws_v1';

export function loadWorkspaces(): ProjectWorkspace[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWorkspaces(workspaces: ProjectWorkspace[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(workspaces));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadActiveWorkspaceId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function saveActiveWorkspaceId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_KEY, id);
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // Ignore
  }
}

export function detectLanguage(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.rs')) return 'rust';
  if (lower.endsWith('.erf.json') || lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.swl') || lower.endsWith('.rvsl')) return 'rvsl';
  if (lower.endsWith('.cfg') || lower.endsWith('.rvcf')) return 'rvcf';
  if (lower.endsWith('.cmd') || lower.endsWith('.rvsp')) return 'rvsp';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) return 'javascript';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.html')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.erf') || lower.endsWith('.irf') || lower.endsWith('.wpd') || lower.endsWith('.res') || lower.endsWith('.ico')) {
    return 'binary';
  }
  return 'text';
}

export function languageLabel(lang: string): string {
  switch (lang) {
    case 'rust': return 'Rust';
    case 'json': return 'JSON';
    case 'rvsl': return 'Cyrin Layout (RVSL)';
    case 'rvcf': return 'Cyrin Config (RVCF)';
    case 'rvsp': return 'Cyrin Script (RVSP)';
    case 'typescript': return 'TypeScript';
    case 'javascript': return 'JavaScript';
    case 'markdown': return 'Markdown';
    case 'html': return 'HTML';
    case 'css': return 'CSS';
    case 'binary': return 'Binary';
    default: return 'Plain Text';
  }
}

export function commentPrefixForLanguage(lang: string): string | null {
  switch (lang) {
    case 'rust':
    case 'typescript':
    case 'javascript':
      return '// ';
    case 'rvcf':
    case 'rvsp':
    case 'rvsl':
      return '# ';
    default:
      return null;
  }
}

/** Pure TypeScript uncompressed (STORE) ZIP writer — zero runtime dependencies. */
export function buildZipArchive(entries: Array<{ path: string; data: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.path.replace(/^\/+/, ''));
    const data = entry.data;
    const sum = crc32(data);

    // Local file header
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    localParts.push(local);

    // Central directory header
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const p of localParts) { out.set(p, cursor); cursor += p.length; }
  for (const p of centralParts) { out.set(p, cursor); cursor += p.length; }
  out.set(eocd, cursor);
  return out;
}
