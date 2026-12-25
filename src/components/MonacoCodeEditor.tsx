import React from 'react';
import Editor, { DiffEditor, loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker.js?worker';
import cssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import htmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';
import { ChevronRight, GitMerge, Lock, Sparkles } from 'lucide-react';
import { Diagnostic } from '../lib/cyrin/formats';
import {
  CollabLineComment,
  CursorStyle,
  MCP_DELTA_PATH,
  POINTER_ARROW_PATH,
  RemoteCursorDisplay,
  buildHexGradientPair,
  getCursorContrastText,
  isValidHexColor,
} from '../lib/collab';
import { TextPatch } from '../lib/collabCrdt';
import { HeliumSettings } from '../lib/settings';
import {
  ExtractedLanguage,
  ExtractedSnippet,
  ExtractedTheme,
  buildMonacoThemeRules,
  toMonacoThemeName,
} from '../lib/themes';

const g = globalThis as unknown as {
  __heliumMonacoInit?: boolean;
  MonacoEnvironment?: { getWorker: (_moduleId: string, label: string) => Worker };
};

if (!g.__heliumMonacoInit) {
  g.__heliumMonacoInit = true;
  g.MonacoEnvironment = {
    getWorker(_moduleId: string, label: string): Worker {
      if (label === 'json') return new jsonWorker();
      if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
      if (label === 'typescript' || label === 'javascript') return new tsWorker();
      return new editorWorker();
    },
  };
  loader.config({ monaco });

  monaco.editor.defineTheme('he-helium-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#1F1F1F',
      'editor.lineHighlightBackground': '#282828',
      'editorLineNumber.foreground': '#6E7681',
      'editorLineNumber.activeForeground': '#CCCCCC',
      'editor.selectionBackground': '#264F78',
    },
  });
  monaco.editor.defineTheme('he-helium-light', {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#FFFFFF',
    },
  });
  monaco.editor.defineTheme('he-helium-hc', {
    base: 'hc-black',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#000000',
    },
  });
}

function monacoLanguageForPath(path: string, extLanguages: ExtractedLanguage[] = []): string {
  const lower = path.toLowerCase();
  const baseName = lower.split('/').pop() || lower;
  for (const l of extLanguages) {
    if (l.filenames.some((fn) => fn.toLowerCase() === baseName)) return l.id;
    if (l.extensions.some((ext) => lower.endsWith(ext.toLowerCase()))) return l.id;
  }
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) return 'json';
  if (lower.endsWith('.rs')) return 'rust';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.scss')) return 'scss';
  if (lower.endsWith('.svg') || lower.endsWith('.xml')) return 'xml';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.toml') || lower.endsWith('.cfg') || lower.endsWith('.ini')) return 'ini';
  if (lower.endsWith('.sh') || lower.endsWith('.bash')) return 'shell';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'c';
  if (lower.endsWith('.cpp') || lower.endsWith('.hpp')) return 'cpp';
  if (lower.endsWith('.go')) return 'go';
  if (lower.endsWith('.sql')) return 'sql';
  return 'plaintext';
}

function toMonacoCursorStyle(
  customStyle: CursorStyle | undefined,
  fallback: HeliumSettings['cursorStyle']
): monaco.editor.IStandaloneEditorConstructionOptions['cursorStyle'] {
  if (customStyle === 'block') return 'block';
  if (customStyle === 'underline') return 'underline';
  if (customStyle === 'bar') return 'line-thin';
  if (customStyle === 'line') return 'line';
  return fallback;
}

export interface McpLiveCursor {
  file: string;
  line: number;
  tool: string;
  action: 'read' | 'write' | 'delete' | 'search';
  token: number;
}

export interface GitBlameLine {
  line: number;
  hash: string;
  author: string;
  summary: string;
}

export interface ExternalEditPatch {
  path: string;
  patch: TextPatch;
  token: number;
}

interface MonacoCodeEditorProps {
  workspaceName: string;
  path: string;
  content: string;
  diagnostics: Diagnostic[];
  jumpToLine?: { line: number; token: number } | null;
  findToken?: { mode: 'find' | 'replace'; token: number } | null;
  externalInsert?: { text: string; token: number } | null;
  externalEditPatch?: ExternalEditPatch | null;
  settings: HeliumSettings;
  extensionThemes: ExtractedTheme[];
  extensionSnippets: ExtractedSnippet[];
  extensionLanguages?: ExtractedLanguage[];
  remoteCursors?: RemoteCursorDisplay[];
  cursorSpringSmoothing?: boolean;
  cursorIdleFadeSec?: number;
  lineComments?: CollabLineComment[];
  localCursorColor?: string;
  localCursorStyle?: CursorStyle;
  mcpLiveCursor?: McpLiveCursor | null;
  mcpCursorColor?: string;
  blameLines?: GitBlameLine[];
  readOnly?: boolean;
  readOnlyLabel?: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onResolveConflict?: (mode: 'current' | 'incoming' | 'both') => void;
  onApplyQuickFix?: (kind: 'format-json' | 'jump-problem' | 'add-manifest-keys') => void;
  onCursorChange?: (line: number, column: number) => void;
  onSelectionChange?: (pos: {
    line: number;
    column: number;
    selStartLine?: number;
    selStartCol?: number;
    selEndLine?: number;
    selEndCol?: number;
  }) => void;
}

export const MonacoCodeEditor: React.FC<MonacoCodeEditorProps> = ({
  workspaceName,
  path,
  content,
  diagnostics,
  jumpToLine,
  findToken,
  externalInsert,
  externalEditPatch,
  settings,
  extensionThemes,
  extensionSnippets,
  extensionLanguages = [],
  remoteCursors = [],
  cursorSpringSmoothing = true,
  cursorIdleFadeSec = 0,
  lineComments = [],
  localCursorColor,
  localCursorStyle,
  mcpLiveCursor,
  mcpCursorColor = '#1FA2FF',
  blameLines = [],
  readOnly = false,
  readOnlyLabel,
  onChange,
  onSave,
  onResolveConflict,
  onApplyQuickFix,
  onCursorChange,
  onSelectionChange,
}) => {
  const editorRef = React.useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const saveRef = React.useRef(onSave);
  saveRef.current = onSave;
  const selectionCbRef = React.useRef(onSelectionChange);
  selectionCbRef.current = onSelectionChange;
  const isApplyingRemoteRef = React.useRef(false);
  const decorationsRef = React.useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const commentDecosRef = React.useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const mcpDecosRef = React.useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const blameDecosRef = React.useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const cursorStyleElRef = React.useRef<HTMLStyleElement | null>(null);
  const localStyleElRef = React.useRef<HTMLStyleElement | null>(null);
  const commentStyleElRef = React.useRef<HTMLStyleElement | null>(null);
  const mcpStyleElRef = React.useRef<HTMLStyleElement | null>(null);
  const blameStyleElRef = React.useRef<HTMLStyleElement | null>(null);
  const lastMoveMapRef = React.useRef<Map<string, { key: string; ts: number }>>(new Map());
  const [, setFadeTick] = React.useState(0);

  // Register extension languages with Monaco
  React.useEffect(() => {
    for (const lang of extensionLanguages) {
      try {
        if (!monaco.languages.getLanguages().some((x) => x.id === lang.id)) {
          monaco.languages.register({
            id: lang.id,
            aliases: lang.aliases,
            extensions: lang.extensions,
            filenames: lang.filenames,
          });
        }
      } catch {
        // ignore invalid language registrations
      }
    }
  }, [extensionLanguages]);

  React.useEffect(() => {
    for (const ext of extensionThemes) {
      try {
        monaco.editor.defineTheme(toMonacoThemeName(ext.id), buildMonacoThemeRules(ext));
      } catch {
        // ignore invalid theme definitions
      }
    }
  }, [extensionThemes]);

  React.useEffect(() => {
    if (extensionSnippets.length === 0) return;
    const byLang = new Map<string, ExtractedSnippet[]>();
    for (const s of extensionSnippets) {
      const lang = s.language.toLowerCase();
      if (!byLang.has(lang)) byLang.set(lang, []);
      byLang.get(lang)!.push(s);
    }
    const disposables: monaco.IDisposable[] = [];
    byLang.forEach((items, lang) => {
      const d = monaco.languages.registerCompletionItemProvider(lang, {
        provideCompletionItems(model, position) {
          const word = model.getWordUntilPosition(position);
          const range = new monaco.Range(
            position.lineNumber,
            word.startColumn,
            position.lineNumber,
            word.endColumn
          );
          const suggestions: monaco.languages.CompletionItem[] = items.flatMap((snip) => {
            const prefixes = Array.isArray(snip.prefix) ? snip.prefix : [snip.prefix];
            const body = Array.isArray(snip.body) ? snip.body.join('\n') : snip.body;
            return prefixes.map((p) => ({
              label: p,
              kind: monaco.languages.CompletionItemKind.Snippet,
              documentation: snip.description || snip.name,
              detail: `${snip.name} (extension)`,
              insertText: body,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
            }));
          });
          return { suggestions };
        },
      });
      disposables.push(d);
    });
    return () => disposables.forEach((d) => d.dispose());
  }, [extensionSnippets]);

  // Apply incremental remote Yjs edit patch directly via model.applyEdits so local caret stays steady
  React.useEffect(() => {
    if (!externalEditPatch || externalEditPatch.path !== path) return;
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;
    const { index, deleteCount, insertText } = externalEditPatch.patch;
    const startPos = model.getPositionAt(index);
    const endPos = model.getPositionAt(index + deleteCount);
    isApplyingRemoteRef.current = true;
    try {
      model.applyEdits([
        {
          range: new monaco.Range(startPos.lineNumber, startPos.column, endPos.lineNumber, endPos.column),
          text: insertText,
          forceMoveMarkers: true,
        },
      ]);
    } finally {
      isApplyingRemoteRef.current = false;
    }
  }, [externalEditPatch, path]);

  React.useEffect(() => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!model) return;
    const markers: monaco.editor.IMarkerData[] = diagnostics
      .filter((d) => d.file === path)
      .map((d) => ({
        severity:
          d.severity === 'error'
            ? monaco.MarkerSeverity.Error
            : d.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Info,
        message: d.message,
        startLineNumber: Math.max(1, d.line),
        startColumn: Math.max(1, d.column),
        endLineNumber: Math.max(1, d.line),
        endColumn: Math.max(2, d.column + 12),
      }));
    monaco.editor.setModelMarkers(model, 'helium', markers);
  }, [diagnostics, path]);

  React.useEffect(() => {
    if (!jumpToLine || !editorRef.current) return;
    editorRef.current.revealLineInCenter(jumpToLine.line);
    editorRef.current.setPosition({ lineNumber: jumpToLine.line, column: 1 });
    editorRef.current.focus();
  }, [jumpToLine]);

  React.useEffect(() => {
    if (!findToken || !editorRef.current) return;
    const actionId =
      findToken.mode === 'replace'
        ? 'editor.action.startFindReplaceAction'
        : 'actions.find';
    editorRef.current.trigger('helium', actionId, null);
  }, [findToken]);

  React.useEffect(() => {
    if (!externalInsert || !editorRef.current) return;
    const ed = editorRef.current;
    const sel = ed.getSelection();
    if (sel) {
      ed.executeEdits('helium', [{ range: sel, text: externalInsert.text, forceMoveMarkers: true }]);
      ed.focus();
    }
  }, [externalInsert]);

  // Apply local user's custom cursor color inside Monaco
  React.useEffect(() => {
    if (!localStyleElRef.current) {
      const styleEl = document.createElement('style');
      styleEl.dataset.heliumLocalCursor = 'true';
      document.head.appendChild(styleEl);
      localStyleElRef.current = styleEl;
    }
    if (localCursorColor && isValidHexColor(localCursorColor)) {
      localStyleElRef.current.textContent = `.monaco-editor .cursors-layer .cursor { background-color: ${localCursorColor} !important; border-color: ${localCursorColor} !important; }`;
    } else {
      localStyleElRef.current.textContent = '';
    }
  }, [localCursorColor]);

  // Optional periodic refresh for idle cursor fade
  React.useEffect(() => {
    if (!cursorIdleFadeSec || cursorIdleFadeSec <= 0 || remoteCursors.length === 0) return;
    const timer = setInterval(() => setFadeTick((t) => t + 1), 1500);
    return () => clearInterval(timer);
  }, [cursorIdleFadeSec, remoteCursors.length]);

  // Sync remote collaborator cursors (with spring smoothing + optional idle fade)
  React.useEffect(() => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;

    if (!cursorStyleElRef.current) {
      const styleEl = document.createElement('style');
      styleEl.dataset.heliumCollab = 'true';
      document.head.appendChild(styleEl);
      cursorStyleElRef.current = styleEl;
    }

    const now = Date.now();
    const active = remoteCursors.filter((rc) => rc.cursor.file === path);
    const rules: string[] = [];
    const nextDecos: monaco.editor.IModelDeltaDecoration[] = [];

    for (const rc of active) {
      const safeId = rc.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const safeColor = isValidHexColor(rc.color) ? rc.color : '#3794FF';
      const safeLabel = rc.name.replace(/["\\]/g, '').slice(0, 18);
      const caretCls = `he-caret-${safeId}`;
      const selCls = `he-sel-${safeId}`;

      const posKey = `${rc.cursor.file}:${rc.cursor.line}:${rc.cursor.column}`;
      const prevMove = lastMoveMapRef.current.get(rc.id);
      if (!prevMove || prevMove.key !== posKey) {
        lastMoveMapRef.current.set(rc.id, { key: posKey, ts: now });
      }
      const lastTs = lastMoveMapRef.current.get(rc.id)?.ts || now;
      const isFaded = cursorIdleFadeSec > 0 && now - lastTs > cursorIdleFadeSec * 1000;

      const textColor = getCursorContrastText(safeColor);

      let caretShapeCss = `border-left: 2px solid ${safeColor}; border-radius: 999px;`;
      let flagExtraCss = `border-radius: 999px;`;
      let flagBefore = '';
      if (rc.cursorStyle === 'block') {
        caretShapeCss = `background: ${safeColor}44; box-shadow: inset 0 0 0 1.2px ${safeColor}; border-radius: 3px; min-width: 7px; display: inline-block;`;
        flagExtraCss = `border-radius: 5px;`;
      } else if (rc.cursorStyle === 'underline') {
        caretShapeCss = `border-bottom: 3px solid ${safeColor}; border-radius: 999px; min-width: 9px; display: inline-block;`;
        flagExtraCss = `border-radius: 999px;`;
      } else if (rc.cursorStyle === 'bar') {
        caretShapeCss = `border-left: 4px solid ${safeColor}; border-radius: 999px; box-shadow: 0 0 0 2px ${safeColor}26;`;
        flagExtraCss = `border-radius: 999px;`;
      } else if (rc.cursorStyle === 'arrow') {
        const enc = encodeURIComponent(safeColor);
        const badgeUri = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'><path d='${POINTER_ARROW_PATH}' fill='${enc}' stroke='%23FFFFFF' stroke-width='2.2' stroke-linejoin='round'/></svg>`;
        caretShapeCss = `border-left: 2px solid ${safeColor}; border-radius: 999px; box-shadow: 0 0 8px ${safeColor}55;`;
        flagExtraCss = `border-radius: 999px; padding-left: 7px;`;
        flagBefore = `.${caretCls}::before { content: ""; position: absolute; top: -21px; left: -9px; width: 14px; height: 14px; background: url("${badgeUri}") center/contain no-repeat; z-index: 22; pointer-events: none; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.4)); opacity: ${isFaded ? 0.3 : 1}; transition: opacity 350ms ease; }`;
      }

      const transitionCss = cursorSpringSmoothing
        ? `transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 350ms ease;`
        : `transition: opacity 350ms ease;`;

      rules.push(
        `.${caretCls} { ${caretShapeCss} position: relative; margin-left: -1px; z-index: 15; opacity: ${isFaded ? 0.35 : 1}; ${transitionCss} }`,
        `.${caretCls}::after { content: "${safeLabel}"; position: absolute; top: -19px; left: 2px; background: ${safeColor}; color: ${textColor}; font-size: 9.5px; font-weight: 600; line-height: 1; padding: 3px 7px; white-space: nowrap; pointer-events: none; z-index: 20; font-family: "Inter", "Segoe UI", system-ui, sans-serif; box-shadow: 0 2px 6px rgba(0,0,0,0.35); border: 1px solid rgba(255,255,255,0.28); opacity: ${isFaded ? 0.18 : 1}; transition: opacity 350ms ease; ${flagExtraCss} }`,
        ...(flagBefore ? [flagBefore] : []),
        `.${selCls} { background: ${safeColor}2B; border-radius: 3px; }`
      );

      const line = Math.min(Math.max(1, rc.cursor.line), model.getLineCount());
      const col = Math.min(Math.max(1, rc.cursor.column), model.getLineMaxColumn(line));
      nextDecos.push({
        range: new monaco.Range(line, col, line, rc.cursorStyle === 'block' || rc.cursorStyle === 'underline' ? Math.min(col + 1, model.getLineMaxColumn(line)) : col),
        options: {
          className: caretCls,
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });

      if (
        rc.cursor.selStartLine &&
        rc.cursor.selStartCol &&
        rc.cursor.selEndLine &&
        rc.cursor.selEndCol &&
        (rc.cursor.selStartLine !== rc.cursor.selEndLine || rc.cursor.selStartCol !== rc.cursor.selEndCol)
      ) {
        const sLine = Math.min(Math.max(1, rc.cursor.selStartLine), model.getLineCount());
        const eLine = Math.min(Math.max(1, rc.cursor.selEndLine), model.getLineCount());
        const sCol = Math.min(Math.max(1, rc.cursor.selStartCol), model.getLineMaxColumn(sLine));
        const eCol = Math.min(Math.max(1, rc.cursor.selEndCol), model.getLineMaxColumn(eLine));
        nextDecos.push({
          range: new monaco.Range(sLine, sCol, eLine, eCol),
          options: { className: selCls },
        });
      }
    }

    cursorStyleElRef.current.textContent = rules.join('\n');
    if (!decorationsRef.current) {
      decorationsRef.current = ed.createDecorationsCollection(nextDecos);
    } else {
      decorationsRef.current.set(nextDecos);
    }
  }, [remoteCursors, path, cursorSpringSmoothing, cursorIdleFadeSec]);

  // Live animated MCP Delta Cursor gliding to lines an MCP agent touches
  React.useEffect(() => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;

    if (!mcpLiveCursor || mcpLiveCursor.file !== path) {
      mcpDecosRef.current?.clear();
      return;
    }

    if (!mcpStyleElRef.current) {
      const el = document.createElement('style');
      el.dataset.heliumMcpLive = 'true';
      document.head.appendChild(el);
      mcpStyleElRef.current = el;
    }

    const [gStart, gEnd] = buildHexGradientPair(mcpCursorColor, 52);
    const enc1 = encodeURIComponent(gStart);
    const enc2 = encodeURIComponent(gEnd);
    const deltaUri = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'><defs><linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='${enc1}'/><stop offset='100%' stop-color='${enc2}'/></linearGradient></defs><path d='${MCP_DELTA_PATH}' fill='url(%23g)'/></svg>`;
    const safeLabel = `MCP ${mcpLiveCursor.action} · ${mcpLiveCursor.tool}`.slice(0, 26);

    mcpStyleElRef.current.textContent =
      `.he-mcp-live-line { background: linear-gradient(90deg, ${gStart}26, ${gEnd}08); border-left: 2px solid ${gStart}; transition: opacity 500ms ease; } ` +
      `.he-mcp-live-caret { position: relative; display: inline-block; width: 0; } ` +
      `.he-mcp-live-caret::before { content: ""; position: absolute; top: -18px; left: -6px; width: 16px; height: 16px; background: url("${deltaUri}") center/contain no-repeat; filter: drop-shadow(0 2px 5px rgba(0,0,0,0.45)); pointer-events: none; z-index: 25; } ` +
      `.he-mcp-live-caret::after { content: "${safeLabel}"; position: absolute; top: -18px; left: 12px; background: linear-gradient(90deg, ${gStart}, ${gEnd}); color: #FFFFFF; font-size: 9.5px; font-weight: 600; line-height: 1; padding: 3px 7px; border-radius: 999px; white-space: nowrap; pointer-events: none; z-index: 24; box-shadow: 0 2px 8px rgba(0,0,0,0.38); }`;

    const line = Math.min(Math.max(1, mcpLiveCursor.line), model.getLineCount());
    const next: monaco.editor.IModelDeltaDecoration[] = [
      {
        range: new monaco.Range(line, 1, line, model.getLineMaxColumn(line)),
        options: { isWholeLine: true, className: 'he-mcp-live-line' },
      },
      {
        range: new monaco.Range(line, 1, line, 1),
        options: { beforeContentClassName: 'he-mcp-live-caret' },
      },
    ];
    if (!mcpDecosRef.current) {
      mcpDecosRef.current = ed.createDecorationsCollection(next);
    } else {
      mcpDecosRef.current.set(next);
    }

    const fadeTimer = setTimeout(() => {
      mcpDecosRef.current?.clear();
    }, 4500);
    return () => clearTimeout(fadeTimer);
  }, [mcpLiveCursor, mcpCursorColor, path]);

  // Subtle inline Git blame annotations
  React.useEffect(() => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;
    if (!blameLines || blameLines.length === 0) {
      blameDecosRef.current?.clear();
      return;
    }
    if (!blameStyleElRef.current) {
      const el = document.createElement('style');
      el.dataset.heliumBlame = 'true';
      el.textContent = `.he-blame-inline { color: rgba(157,157,157,0.52); font-size: 11px; margin-left: 24px; font-style: italic; pointer-events: none; }`;
      document.head.appendChild(el);
      blameStyleElRef.current = el;
    }
    const maxLine = model.getLineCount();
    const next: monaco.editor.IModelDeltaDecoration[] = blameLines
      .filter((b) => b.line >= 1 && b.line <= maxLine)
      .slice(0, 400)
      .map((b) => ({
        range: new monaco.Range(b.line, model.getLineMaxColumn(b.line), b.line, model.getLineMaxColumn(b.line)),
        options: {
          after: {
            content: `   ${b.author} · ${b.hash}`,
            inlineClassName: 'he-blame-inline',
          },
        },
      }));
    if (!blameDecosRef.current) {
      blameDecosRef.current = ed.createDecorationsCollection(next);
    } else {
      blameDecosRef.current.set(next);
    }
  }, [blameLines, path]);

  // Render subtle gutter dots & hover tooltips for inline line-pinned comments
  React.useEffect(() => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;
    if (!commentStyleElRef.current) {
      const el = document.createElement('style');
      el.dataset.heliumComments = 'true';
      el.textContent = `.he-comment-glyph { background: #3794FF; width: 7px !important; height: 7px !important; border-radius: 999px; margin-left: 5px; margin-top: 6px; box-shadow: 0 0 0 2px rgba(55,148,255,0.22); } .he-comment-glyph-resolved { background: #6E7681; width: 6px !important; height: 6px !important; border-radius: 999px; margin-left: 5px; margin-top: 6px; opacity: 0.7; }`;
      document.head.appendChild(el);
      commentStyleElRef.current = el;
    }
    const forFile = lineComments.filter((c) => c.file === path);
    const byLine = new Map<number, CollabLineComment[]>();
    for (const c of forFile) {
      const lineNum = Math.min(Math.max(1, c.line), model.getLineCount());
      const arr = byLine.get(lineNum) || [];
      arr.push(c);
      byLine.set(lineNum, arr);
    }
    const next: monaco.editor.IModelDeltaDecoration[] = [];
    byLine.forEach((items, lineNum) => {
      const allResolved = items.every((c) => c.resolved);
      const md = items
        .map((c) => `**${c.authorName}**${c.resolved ? ' (resolved)' : ''}: ${c.text}${c.replies.length ? ` _(+${c.replies.length} replies)_` : ''}`)
        .join('\n\n');
      next.push({
        range: new monaco.Range(lineNum, 1, lineNum, 1),
        options: {
          isWholeLine: false,
          glyphMarginClassName: allResolved ? 'he-comment-glyph-resolved' : 'he-comment-glyph',
          glyphMarginHoverMessage: { value: md },
        },
      });
    });
    if (!commentDecosRef.current) {
      commentDecosRef.current = ed.createDecorationsCollection(next);
    } else {
      commentDecosRef.current.set(next);
    }
  }, [lineComments, path]);

  React.useEffect(() => {
    return () => {
      cursorStyleElRef.current?.remove();
      cursorStyleElRef.current = null;
      localStyleElRef.current?.remove();
      localStyleElRef.current = null;
      commentStyleElRef.current?.remove();
      commentStyleElRef.current = null;
      mcpStyleElRef.current?.remove();
      mcpStyleElRef.current = null;
      blameStyleElRef.current?.remove();
      blameStyleElRef.current = null;
      decorationsRef.current?.clear();
      decorationsRef.current = null;
      commentDecosRef.current?.clear();
      commentDecosRef.current = null;
      mcpDecosRef.current?.clear();
      mcpDecosRef.current = null;
      blameDecosRef.current?.clear();
      blameDecosRef.current = null;
    };
  }, []);

  const hasMergeConflict = React.useMemo(
    () => /^<<<<<<< /m.test(content) && /^=======$/m.test(content) && /^>>>>>>> /m.test(content),
    [content]
  );

  const fileDiagnostics = React.useMemo(
    () => diagnostics.filter((d) => d.file === path),
    [diagnostics, path]
  );
  const isJsonFile = /\.jsonc?$/i.test(path);
  const isAppJson = /(^|\/)app\.json$/i.test(path);

  const activeThemeName = toMonacoThemeName(settings.theme);
  const parts = path.split('/');

  return (
    <div className="h-full w-full flex flex-col bg-[#1F1F1F] overflow-hidden">
      {(settings.showBreadcrumbs || readOnly) && (
        <div className="h-[22px] shrink-0 px-3 flex items-center justify-between gap-2 text-[11px] text-[#9D9D9D] border-b border-[#252526] bg-[#1F1F1F] overflow-x-auto">
          <div className="flex items-center gap-1 min-w-0">
            {settings.showBreadcrumbs && (
              <>
                <span className="text-[#CCCCCC]">{workspaceName}</span>
                {parts.map((seg, i) => (
                  <React.Fragment key={`${seg}-${i}`}>
                    <ChevronRight className="w-3 h-3 shrink-0 opacity-60" />
                    <span className={i === parts.length - 1 ? 'text-[#E6E6E6]' : ''}>{seg}</span>
                  </React.Fragment>
                ))}
              </>
            )}
          </div>
          {readOnly && (
            <span className="inline-flex items-center gap-1 text-[10px] text-[#CCA700] shrink-0">
              <Lock className="w-3 h-3" />
              {readOnlyLabel || 'Read-only'}
            </span>
          )}
        </div>
      )}

      {/* Merge Conflict Resolution Bar */}
      {hasMergeConflict && onResolveConflict && (
        <div className="px-3 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[#2B2418] border-b border-[#5A4420] text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#E2C08D]">
            <GitMerge className="w-3.5 h-3.5" />
            Merge conflict markers detected in this file
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onResolveConflict('current')}
              className="px-2 py-0.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white cursor-pointer"
            >
              Accept Current
            </button>
            <button
              type="button"
              onClick={() => onResolveConflict('incoming')}
              className="px-2 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-white cursor-pointer"
            >
              Accept Incoming
            </button>
            <button
              type="button"
              onClick={() => onResolveConflict('both')}
              className="px-2 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] cursor-pointer"
            >
              Accept Both
            </button>
          </div>
        </div>
      )}

      {/* Inline Diagnostic Quick-Fix Bar */}
      {!hasMergeConflict && fileDiagnostics.length > 0 && onApplyQuickFix && (
        <div className="px-3 py-1 shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[#252526] border-b border-[#2B2B2B] text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#CCA700] truncate">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="truncate">
              {fileDiagnostics.length} issue{fileDiagnostics.length === 1 ? '' : 's'}: {fileDiagnostics[0].message}
            </span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {isJsonFile && (
              <button
                type="button"
                onClick={() => onApplyQuickFix('format-json')}
                className="px-2 py-0.5 bg-[#313131] hover:bg-[#0078D4] text-white cursor-pointer"
              >
                Format JSON
              </button>
            )}
            {isAppJson && (
              <button
                type="button"
                onClick={() => onApplyQuickFix('add-manifest-keys')}
                className="px-2 py-0.5 bg-[#313131] hover:bg-[#0078D4] text-white cursor-pointer"
              >
                Fix Missing Keys
              </button>
            )}
            <button
              type="button"
              onClick={() => onApplyQuickFix('jump-problem')}
              className="px-2 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] cursor-pointer"
            >
              Go to Issue
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0">
        <Editor
          path={`${workspaceName}/${path}`}
          language={monacoLanguageForPath(path, extensionLanguages)}
          value={content}
          theme={activeThemeName}
          onChange={(val) => {
            if (isApplyingRemoteRef.current) return;
            onChange(val ?? '');
          }}
          onMount={(editor) => {
            editorRef.current = editor;
            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
              saveRef.current();
            });
            editor.onDidChangeCursorPosition((ev) => {
              onCursorChange?.(ev.position.lineNumber, ev.position.column);
            });
            editor.onDidChangeCursorSelection((ev) => {
              const sel = ev.selection;
              selectionCbRef.current?.({
                line: sel.positionLineNumber,
                column: sel.positionColumn,
                selStartLine: sel.startLineNumber,
                selStartCol: sel.startColumn,
                selEndLine: sel.endLineNumber,
                selEndCol: sel.endColumn,
              });
            });
          }}
          options={{
            readOnly,
            fontSize: settings.fontSize,
            fontFamily: `"${settings.fontFamily}", "Cascadia Code", Consolas, monospace`,
            lineHeight: Math.round(settings.fontSize * settings.lineHeight),
            tabSize: settings.tabSize,
            wordWrap: settings.wordWrap ? 'on' : 'off',
            minimap: { enabled: settings.minimap },
            lineNumbers: settings.lineNumbers,
            autoClosingBrackets: settings.autoCloseBrackets ? 'always' : 'never',
            autoClosingQuotes: settings.autoCloseBrackets ? 'always' : 'never',
            autoIndent: settings.autoIndent ? 'full' : 'none',
            cursorStyle: toMonacoCursorStyle(localCursorStyle, settings.cursorStyle),
            renderWhitespace: settings.renderWhitespace,
            scrollBeyondLastLine: settings.scrollBeyondLastLine,
            bracketPairColorization: { enabled: settings.bracketPairColorization },
            folding: true,
            glyphMargin: lineComments.some((c) => c.file === path),
            multiCursorModifier: 'alt',
            smoothScrolling: true,
            automaticLayout: true,
            padding: { top: 16 },
          }}
        />
      </div>
    </div>
  );
};

interface MonacoDiffViewProps {
  path: string;
  original: string;
  modified: string;
  label?: string;
  settings: HeliumSettings;
}

export const MonacoDiffView: React.FC<MonacoDiffViewProps> = ({
  path,
  original,
  modified,
  label,
  settings,
}) => {
  return (
    <div className="h-full w-full flex flex-col bg-[#1F1F1F] overflow-hidden">
      <div className="h-[26px] shrink-0 px-3 flex items-center justify-between text-[11px] text-[#9D9D9D] border-b border-[#2B2B2B] bg-[#181818]">
        <span className="truncate font-mono">
          DIFF · <span className="text-[#E6E6E6]">{path}</span> ({label || 'HEAD ↔ Working Tree'})
        </span>
      </div>
      <div className="flex-1 min-h-0">
        <DiffEditor
          language={monacoLanguageForPath(path)}
          original={original}
          modified={modified}
          theme={toMonacoThemeName(settings.theme)}
          options={{
            readOnly: true,
            renderSideBySide: true,
            automaticLayout: true,
            fontSize: settings.fontSize,
            fontFamily: `"${settings.fontFamily}", "Cascadia Code", Consolas, monospace`,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
          }}
        />
      </div>
    </div>
  );
};
