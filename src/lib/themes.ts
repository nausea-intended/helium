export interface ExtractedTheme {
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

export interface ExtractedSnippet {
  extensionId: string;
  language: string;
  name: string;
  prefix: string | string[];
  body: string | string[];
  description?: string;
}

export interface ExtractedLanguage {
  extensionId: string;
  id: string;
  aliases: string[];
  extensions: string[];
  filenames: string[];
}

export interface ExtractedCommand {
  extensionId: string;
  command: string;
  title: string;
  category?: string;
}

export interface ExtractedViewContainer {
  extensionId: string;
  id: string;
  title: string;
  location: 'activitybar' | 'panel';
  iconDataUrl?: string;
}

export interface ExtractedView {
  extensionId: string;
  containerId: string;
  id: string;
  name: string;
  type?: string;
}

export interface ExtractedSetting {
  extensionId: string;
  key: string;
  type: string;
  default?: unknown;
  description?: string;
  enum?: string[];
  scope?: string;
}

export interface ExtractedKeybinding {
  extensionId: string;
  command: string;
  key: string;
  mac?: string;
  when?: string;
}

export interface ExtensionManifestSummary {
  extensionId: string;
  publisher?: string;
  repositoryUrl?: string;
  hasNodeMain: boolean;
  hasWebview: boolean;
  activationEvents: string[];
  iconDataUrl?: string;
  readme?: string;
  extractedAt?: number;
  vsixSizeBytes?: number;
  extractionError?: string;
  themeCount: number;
  snippetCount: number;
  languageCount: number;
  commandCount: number;
  viewCount: number;
  settingCount: number;
  viewsContainers: ExtractedViewContainer[];
}

export interface BuiltInThemeMeta {
  id: 'helium-dark' | 'helium-light' | 'helium-hc';
  label: string;
  uiTheme: 'vs' | 'vs-dark' | 'hc-black';
}

export const BUILT_IN_THEMES: BuiltInThemeMeta[] = [
  { id: 'helium-dark', label: 'Dark Modern', uiTheme: 'vs-dark' },
  { id: 'helium-light', label: 'Light+', uiTheme: 'vs' },
  { id: 'helium-hc', label: 'High Contrast', uiTheme: 'hc-black' },
];

export function resolveMonacoBase(themeId: string, extThemes: ExtractedTheme[]): 'vs' | 'vs-dark' | 'hc-black' {
  if (themeId === 'helium-light') return 'vs';
  if (themeId === 'helium-hc') return 'hc-black';
  const ext = extThemes.find((t) => t.id === themeId);
  if (ext) return ext.uiTheme;
  return 'vs-dark';
}

export function toMonacoThemeName(themeId: string): string {
  return `he-${themeId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function applyWorkbenchTheme(themeId: string, extThemes: ExtractedTheme[]): void {
  const root = document.documentElement;
  const ext = extThemes.find((t) => t.id === themeId);

  if (themeId === 'helium-light') {
    root.setAttribute('data-theme', 'light');
    root.style.setProperty('--vsc-chrome', '#f3f3f3');
    root.style.setProperty('--vsc-editor', '#ffffff');
    root.style.setProperty('--vsc-elevated', '#f8f8f8');
    root.style.setProperty('--vsc-hover', '#e8e8e8');
    root.style.setProperty('--vsc-selection', '#0060c0');
    root.style.setProperty('--vsc-border', '#e5e5e5');
    root.style.setProperty('--vsc-border-strong', '#cecece');
    root.style.setProperty('--vsc-accent', '#005fb8');
    root.style.setProperty('--vsc-accent-hover', '#0258a8');
    root.style.setProperty('--vsc-text', '#333333');
    root.style.setProperty('--vsc-text-bright', '#111111');
    root.style.setProperty('--vsc-text-muted', '#616161');
    root.style.setProperty('--vsc-input', '#ffffff');
    root.style.setProperty('--vsc-input-border', '#cecece');
    return;
  }

  if (themeId === 'helium-hc') {
    root.setAttribute('data-theme', 'hc');
    root.style.setProperty('--vsc-chrome', '#000000');
    root.style.setProperty('--vsc-editor', '#000000');
    root.style.setProperty('--vsc-elevated', '#0c0c0c');
    root.style.setProperty('--vsc-hover', '#1a1a1a');
    root.style.setProperty('--vsc-selection', '#005fb8');
    root.style.setProperty('--vsc-border', '#6fc3df');
    root.style.setProperty('--vsc-border-strong', '#6fc3df');
    root.style.setProperty('--vsc-accent', '#0078d4');
    root.style.setProperty('--vsc-accent-hover', '#1f8ad2');
    root.style.setProperty('--vsc-text', '#ffffff');
    root.style.setProperty('--vsc-text-bright', '#ffffff');
    root.style.setProperty('--vsc-text-muted', '#d4d4d4');
    root.style.setProperty('--vsc-input', '#000000');
    root.style.setProperty('--vsc-input-border', '#6fc3df');
    return;
  }

  if (ext) {
    const c = ext.colors;
    const isLight = ext.uiTheme === 'vs';
    root.setAttribute('data-theme', ext.uiTheme === 'hc-black' ? 'hc' : isLight ? 'light' : 'custom-dark');
    root.style.setProperty('--vsc-editor', c['editor.background'] || (isLight ? '#ffffff' : '#1f1f1f'));
    root.style.setProperty('--vsc-chrome', c['sideBar.background'] || c['activityBar.background'] || (isLight ? '#f3f3f3' : '#181818'));
    root.style.setProperty('--vsc-elevated', c['editorWidget.background'] || c['panel.background'] || (isLight ? '#f8f8f8' : '#252526'));
    root.style.setProperty('--vsc-hover', c['list.hoverBackground'] || (isLight ? '#e8e8e8' : '#2a2d2e'));
    root.style.setProperty('--vsc-selection', c['list.activeSelectionBackground'] || '#04395e');
    root.style.setProperty('--vsc-border', c['sideBar.border'] || c['panel.border'] || (isLight ? '#e5e5e5' : '#2b2b2b'));
    root.style.setProperty('--vsc-border-strong', c['focusBorder'] || (isLight ? '#cecece' : '#3c3c3c'));
    root.style.setProperty('--vsc-accent', c['button.background'] || c['focusBorder'] || '#0078d4');
    root.style.setProperty('--vsc-accent-hover', c['button.hoverBackground'] || '#1f8ad2');
    root.style.setProperty('--vsc-text', c['editor.foreground'] || (isLight ? '#333333' : '#cccccc'));
    root.style.setProperty('--vsc-text-bright', isLight ? '#000000' : '#ffffff');
    root.style.setProperty('--vsc-text-muted', c['descriptionForeground'] || (isLight ? '#616161' : '#9d9d9d'));
    root.style.setProperty('--vsc-input', c['input.background'] || (isLight ? '#ffffff' : '#313131'));
    root.style.setProperty('--vsc-input-border', c['input.border'] || (isLight ? '#cecece' : '#3c3c3c'));
    return;
  }

  root.setAttribute('data-theme', 'dark');
  root.style.setProperty('--vsc-chrome', '#181818');
  root.style.setProperty('--vsc-editor', '#1f1f1f');
  root.style.setProperty('--vsc-elevated', '#252526');
  root.style.setProperty('--vsc-hover', '#2a2d2e');
  root.style.setProperty('--vsc-selection', '#04395e');
  root.style.setProperty('--vsc-border', '#2b2b2b');
  root.style.setProperty('--vsc-border-strong', '#3c3c3c');
  root.style.setProperty('--vsc-accent', '#0078d4');
  root.style.setProperty('--vsc-accent-hover', '#1f8ad2');
  root.style.setProperty('--vsc-text', '#cccccc');
  root.style.setProperty('--vsc-text-bright', '#ffffff');
  root.style.setProperty('--vsc-text-muted', '#9d9d9d');
  root.style.setProperty('--vsc-input', '#313131');
  root.style.setProperty('--vsc-input-border', '#3c3c3c');
}

export function buildMonacoThemeRules(ext: ExtractedTheme): {
  base: 'vs' | 'vs-dark' | 'hc-black';
  inherit: boolean;
  rules: Array<{ token: string; foreground?: string; background?: string; fontStyle?: string }>;
  colors: Record<string, string>;
} {
  const rules: Array<{ token: string; foreground?: string; background?: string; fontStyle?: string }> = [];
  for (const tc of ext.tokenColors || []) {
    if (!tc.scope || !tc.settings) continue;
    const scopes = Array.isArray(tc.scope) ? tc.scope : String(tc.scope).split(',');
    const fg = tc.settings.foreground?.replace(/^#/, '').slice(0, 6);
    const bg = tc.settings.background?.replace(/^#/, '').slice(0, 6);
    for (const rawScope of scopes) {
      const token = rawScope.trim();
      if (!token) continue;
      if (fg || bg || tc.settings.fontStyle) {
        rules.push({
          token,
          ...(fg ? { foreground: fg } : {}),
          ...(bg ? { background: bg } : {}),
          ...(tc.settings.fontStyle ? { fontStyle: tc.settings.fontStyle } : {}),
        });
      }
    }
  }
  const safeColors: Record<string, string> = {};
  for (const [k, v] of Object.entries(ext.colors || {})) {
    if (/^#[0-9a-fA-F]{3,8}$/.test(v)) safeColors[k] = v;
  }
  return {
    base: ext.uiTheme,
    inherit: true,
    rules,
    colors: safeColors,
  };
}
