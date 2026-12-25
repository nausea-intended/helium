export interface HeliumSettings {
  // Appearance
  theme: string;
  // Text Editor
  fontSize: number;
  fontFamily: string;
  lineHeight: number;
  tabSize: 2 | 4 | 8;
  wordWrap: boolean;
  minimap: boolean;
  lineNumbers: 'on' | 'off';
  autoCloseBrackets: boolean;
  autoIndent: boolean;
  cursorStyle: 'line' | 'block' | 'underline';
  renderWhitespace: 'none' | 'boundary' | 'all';
  scrollBeyondLastLine: boolean;
  bracketPairColorization: boolean;
  // Workbench
  showWelcomeOnStartup: boolean;
  showBreadcrumbs: boolean;
  showStatusBar: boolean;
  activityBarPosition: 'left' | 'right';
  // Files
  autoSave: 'off' | 'afterDelay';
  autoSaveDelay: number;
  eol: 'LF' | 'CRLF';
  trimTrailingWhitespace: boolean;
  insertFinalNewline: boolean;
  // Terminal
  terminalFontSize: number;
  terminalCursorBlink: boolean;
}

export const DEFAULT_SETTINGS: HeliumSettings = {
  theme: 'helium-dark',
  fontSize: 13,
  fontFamily: 'JetBrains Mono',
  lineHeight: 1.54,
  tabSize: 4,
  wordWrap: false,
  minimap: true,
  lineNumbers: 'on',
  autoCloseBrackets: true,
  autoIndent: true,
  cursorStyle: 'line',
  renderWhitespace: 'none',
  scrollBeyondLastLine: true,
  bracketPairColorization: true,
  showWelcomeOnStartup: false,
  showBreadcrumbs: true,
  showStatusBar: true,
  activityBarPosition: 'left',
  autoSave: 'off',
  autoSaveDelay: 1000,
  eol: 'LF',
  trimTrailingWhitespace: false,
  insertFinalNewline: false,
  terminalFontSize: 12,
  terminalCursorBlink: true,
};

const KEY = 'helium_settings_v2';

export function loadSettings(): HeliumSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: HeliumSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}
