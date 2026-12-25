export interface KeybindingDef {
  id: string;
  command: string;
  category: string;
  defaultKey: string;
}

export const KEYBINDING_DEFS: KeybindingDef[] = [
  { id: 'palette.commands', command: 'Show All Commands', category: 'View', defaultKey: 'Ctrl+Shift+P' },
  { id: 'palette.files', command: 'Go to File', category: 'Go', defaultKey: 'Ctrl+P' },
  { id: 'file.save', command: 'Save Active File', category: 'File', defaultKey: 'Ctrl+S' },
  { id: 'file.saveAll', command: 'Save All Files', category: 'File', defaultKey: 'Ctrl+Shift+S' },
  { id: 'tab.close', command: 'Close Active Tab', category: 'View', defaultKey: 'Ctrl+W' },
  { id: 'editor.split', command: 'Split Editor Right', category: 'View', defaultKey: 'Ctrl+\\' },
  { id: 'panel.toggle', command: 'Toggle Bottom Panel', category: 'View', defaultKey: 'Ctrl+`' },
  { id: 'sidebar.toggle', command: 'Toggle Primary Side Bar', category: 'View', defaultKey: 'Ctrl+B' },
  { id: 'settings.open', command: 'Open Settings', category: 'Preferences', defaultKey: 'Ctrl+,' },
  { id: 'keybindings.open', command: 'Open Keyboard Shortcuts', category: 'Preferences', defaultKey: 'Ctrl+K' },
  { id: 'build.erf', command: 'Build .erf Package', category: 'Run', defaultKey: 'Ctrl+Shift+B' },
  { id: 'pack.irf', command: 'Pack .irf Release', category: 'Run', defaultKey: 'Ctrl+Alt+B' },
  { id: 'mcp.open', command: 'Open MCP Servers', category: 'MCP', defaultKey: 'Ctrl+Shift+M' },
  { id: 'collab.open', command: 'Open Live Collaboration', category: 'Collaboration', defaultKey: 'Ctrl+Shift+L' },
  { id: 'git.open', command: 'Show Source Control', category: 'View', defaultKey: 'Ctrl+Shift+G' },
  { id: 'theme.cycle', command: 'Cycle Color Theme', category: 'Preferences', defaultKey: 'Ctrl+Shift+T' },
];

export type KeybindingMap = Record<string, string>;

const STORAGE_KEY = 'helium_keybindings_v1';

export function getDefaultKeybindings(): KeybindingMap {
  const map: KeybindingMap = {};
  for (const def of KEYBINDING_DEFS) map[def.id] = def.defaultKey;
  return map;
}

export function loadKeybindings(): KeybindingMap {
  const defaults = getDefaultKeybindings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function saveKeybindings(map: KeybindingMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota
  }
}

function normalizeKeyName(key: string): string {
  if (key === ' ') return 'Space';
  if (key.length === 1) return key.toUpperCase();
  if (key === 'Control' || key === 'Meta' || key === 'Shift' || key === 'Alt') return '';
  return key;
}

export function formatEventCombo(e: KeyboardEvent): string | null {
  const key = normalizeKeyName(e.key);
  if (!key) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.shiftKey) parts.push('Shift');
  if (e.altKey) parts.push('Alt');
  parts.push(key);
  return parts.join('+');
}

export function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const actual = formatEventCombo(e);
  if (!actual) return false;
  return actual.toLowerCase() === combo.trim().toLowerCase();
}
