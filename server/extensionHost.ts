import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface HostConfig {
  workspacesRoot: string;
  unpackedRoot: string;
  storageRoot: string;
  extensionSettingsFile: string;
  broadcastEvent: (payload: Record<string, unknown>) => void;
  ensureUnpacked?: (extId: string) => Promise<string | null>;
}

export interface HostWorkspaceContext {
  workspace: string;
  activeFile?: string;
  openFiles?: string[];
  selection?: { startLine: number; startCol: number; endLine: number; endCol: number };
}

export interface RegisteredViewMeta {
  extId: string;
  viewId: string;
  resolved: boolean;
  visible: boolean;
  hasHtml: boolean;
  title?: string;
  description?: string;
}

export interface RegisteredPanelMeta {
  extId: string;
  panelId: string;
  viewType: string;
  title: string;
  visible: boolean;
}

export interface ExtensionRuntimeSummary {
  extId: string;
  active: boolean;
  activating: boolean;
  error?: string;
  activatedAt?: number;
  commands: string[];
  views: RegisteredViewMeta[];
  panels: RegisteredPanelMeta[];
  hasFormatter: boolean;
}

class VscodeDisposable {
  private _disposeFn?: () => unknown;
  constructor(callOnDispose?: () => unknown) {
    this._disposeFn = callOnDispose;
  }
  dispose(): unknown {
    const fn = this._disposeFn;
    this._disposeFn = undefined;
    return fn ? fn() : undefined;
  }
  static from(...disposables: Array<{ dispose(): unknown } | undefined>): VscodeDisposable {
    return new VscodeDisposable(() => {
      for (const d of disposables) {
        try {
          d?.dispose();
        } catch {
          // ignore
        }
      }
    });
  }
}

class VscodeEventEmitter<T> {
  private listeners = new Set<{ fn: (e: T) => unknown; thisArg?: unknown }>();
  public readonly event = (listener: (e: T) => unknown, thisArgs?: unknown, disposables?: VscodeDisposable[]) => {
    const entry = { fn: listener, thisArg: thisArgs };
    this.listeners.add(entry);
    const disp = new VscodeDisposable(() => {
      this.listeners.delete(entry);
    });
    if (Array.isArray(disposables)) disposables.push(disp);
    return disp;
  };
  fire(data: T): void {
    for (const entry of Array.from(this.listeners)) {
      try {
        entry.fn.call(entry.thisArg, data);
      } catch (err) {
        console.error('[Helium ExtHost] Event listener error:', err);
      }
    }
  }
  dispose(): void {
    this.listeners.clear();
  }
}

class VscodeCancellationTokenSource {
  private _emitter = new VscodeEventEmitter<void>();
  public isCancellationRequested = false;
  public readonly token = {
    get isCancellationRequested() {
      return false;
    },
    onCancellationRequested: this._emitter.event,
  };
  constructor() {
    const self = this;
    this.token = {
      get isCancellationRequested() {
        return self.isCancellationRequested;
      },
      onCancellationRequested: this._emitter.event,
    };
  }
  cancel(): void {
    if (!this.isCancellationRequested) {
      this.isCancellationRequested = true;
      this._emitter.fire();
    }
  }
  dispose(): void {
    this._emitter.dispose();
  }
}

const NoneCancellationToken = {
  isCancellationRequested: false,
  onCancellationRequested: () => new VscodeDisposable(),
};

class VscodeUri {
  public readonly scheme: string;
  public readonly authority: string;
  public readonly path: string;
  public readonly query: string;
  public readonly fragment: string;
  private readonly _rawOverride?: string;

  constructor(
    scheme: string,
    authority: string,
    uriPath: string,
    query = '',
    fragment = '',
    rawOverride?: string
  ) {
    this.scheme = scheme;
    this.authority = authority;
    this.path = uriPath;
    this.query = query;
    this.fragment = fragment;
    this._rawOverride = rawOverride;
  }

  get fsPath(): string {
    if (this.scheme === 'file' || !this.scheme) {
      return path.normalize(this.path);
    }
    return this.path;
  }

  with(change: { scheme?: string; authority?: string; path?: string; query?: string; fragment?: string }): VscodeUri {
    return new VscodeUri(
      change.scheme ?? this.scheme,
      change.authority ?? this.authority,
      change.path ?? this.path,
      change.query ?? this.query,
      change.fragment ?? this.fragment
    );
  }

  toString(_skipEncoding?: boolean): string {
    if (this._rawOverride) return this._rawOverride;
    if (this.scheme === 'helium-webview') {
      return this.path;
    }
    let out = `${this.scheme}:`;
    if (this.authority || this.scheme === 'file' || this.scheme === 'http' || this.scheme === 'https') {
      out += `//${this.authority}`;
    }
    out += this.path.startsWith('/') || !out.endsWith('//') ? this.path : `/${this.path}`;
    if (this.query) out += `?${this.query}`;
    if (this.fragment) out += `#${this.fragment}`;
    return out;
  }

  toJSON() {
    return {
      scheme: this.scheme,
      authority: this.authority,
      path: this.path,
      query: this.query,
      fragment: this.fragment,
      fsPath: this.fsPath,
    };
  }

  static file(filePath: string): VscodeUri {
    const resolved = path.resolve(filePath).split(path.sep).join('/');
    const normPath = resolved.startsWith('/') ? resolved : `/${resolved}`;
    return new VscodeUri('file', '', normPath);
  }

  static parse(value: string): VscodeUri {
    if (value.startsWith('/api/extensions/runtime-file/')) {
      return new VscodeUri('helium-webview', '', value, '', '', value);
    }
    try {
      const u = new URL(value);
      return new VscodeUri(
        u.protocol.replace(/:$/, ''),
        u.host,
        decodeURIComponent(u.pathname || '/'),
        u.search.replace(/^\?/, ''),
        u.hash.replace(/^#/, '')
      );
    } catch {
      const m = /^([a-zA-Z0-9+.-]+):(.*)$/.exec(value);
      if (m) {
        return new VscodeUri(m[1], '', m[2]);
      }
      return VscodeUri.file(value);
    }
  }

  static from(components: { scheme: string; authority?: string; path?: string; query?: string; fragment?: string }): VscodeUri {
    return new VscodeUri(
      components.scheme,
      components.authority || '',
      components.path || '',
      components.query || '',
      components.fragment || ''
    );
  }

  static joinPath(base: VscodeUri, ...pathSegments: string[]): VscodeUri {
    const joined = path.posix.join(base.path || '/', ...pathSegments.map((s) => s.replace(/\\/g, '/')));
    return base.with({ path: joined });
  }

  static isUri(u: unknown): u is VscodeUri {
    return u instanceof VscodeUri || (Boolean(u) && typeof (u as VscodeUri).scheme === 'string' && typeof (u as VscodeUri).path === 'string');
  }
}

class VscodePosition {
  constructor(public readonly line: number, public readonly character: number) {}
  translate(lineDelta = 0, characterDelta = 0): VscodePosition {
    return new VscodePosition(Math.max(0, this.line + lineDelta), Math.max(0, this.character + characterDelta));
  }
  with(line?: number, character?: number): VscodePosition {
    return new VscodePosition(line ?? this.line, character ?? this.character);
  }
  compareTo(other: VscodePosition): number {
    if (this.line !== other.line) return this.line - other.line;
    return this.character - other.character;
  }
  isEqual(other: VscodePosition): boolean {
    return this.line === other.line && this.character === other.character;
  }
  isBefore(other: VscodePosition): boolean {
    return this.compareTo(other) < 0;
  }
  isBeforeOrEqual(other: VscodePosition): boolean {
    return this.compareTo(other) <= 0;
  }
  isAfter(other: VscodePosition): boolean {
    return this.compareTo(other) > 0;
  }
  isAfterOrEqual(other: VscodePosition): boolean {
    return this.compareTo(other) >= 0;
  }
}

class VscodeRange {
  public readonly start: VscodePosition;
  public readonly end: VscodePosition;
  constructor(
    startOrStartLine: VscodePosition | number,
    endOrStartChar: VscodePosition | number,
    endLine?: number,
    endChar?: number
  ) {
    const a =
      typeof startOrStartLine === 'number'
        ? new VscodePosition(startOrStartLine, Number(endOrStartChar || 0))
        : startOrStartLine;
    const b =
      typeof endOrStartChar === 'number'
        ? new VscodePosition(Number(endLine || 0), Number(endChar || 0))
        : endOrStartChar;
    if (a.isAfter(b)) {
      this.start = b;
      this.end = a;
    } else {
      this.start = a;
      this.end = b;
    }
  }
  get isEmpty(): boolean {
    return this.start.isEqual(this.end);
  }
  get isSingleLine(): boolean {
    return this.start.line === this.end.line;
  }
  contains(posOrRange: VscodePosition | VscodeRange): boolean {
    if (posOrRange instanceof VscodeRange) {
      return this.contains(posOrRange.start) && this.contains(posOrRange.end);
    }
    return posOrRange.isAfterOrEqual(this.start) && posOrRange.isBeforeOrEqual(this.end);
  }
  isEqual(other: VscodeRange): boolean {
    return this.start.isEqual(other.start) && this.end.isEqual(other.end);
  }
  with(start?: VscodePosition, end?: VscodePosition): VscodeRange {
    return new VscodeRange(start ?? this.start, end ?? this.end);
  }
}

class VscodeSelection extends VscodeRange {
  public readonly anchor: VscodePosition;
  public readonly active: VscodePosition;
  constructor(
    anchorOrLine: VscodePosition | number,
    activeOrChar: VscodePosition | number,
    activeLine?: number,
    activeChar?: number
  ) {
    const a =
      typeof anchorOrLine === 'number'
        ? new VscodePosition(anchorOrLine, Number(activeOrChar || 0))
        : anchorOrLine;
    const b =
      typeof activeOrChar === 'number'
        ? new VscodePosition(Number(activeLine || 0), Number(activeChar || 0))
        : activeOrChar;
    super(a, b);
    this.anchor = a;
    this.active = b;
  }
  get isReversed(): boolean {
    return this.active.isBefore(this.anchor);
  }
}

class VscodeLocation {
  public readonly range: VscodeRange;
  constructor(public readonly uri: VscodeUri, rangeOrPosition: VscodeRange | VscodePosition) {
    this.range =
      rangeOrPosition instanceof VscodeRange
        ? rangeOrPosition
        : new VscodeRange(rangeOrPosition, rangeOrPosition);
  }
}

class VscodeTextEdit {
  constructor(public range: VscodeRange, public newText: string) {}
  static replace(range: VscodeRange, newText: string): VscodeTextEdit {
    return new VscodeTextEdit(range, newText);
  }
  static insert(position: VscodePosition, newText: string): VscodeTextEdit {
    return new VscodeTextEdit(new VscodeRange(position, position), newText);
  }
  static delete(range: VscodeRange): VscodeTextEdit {
    return new VscodeTextEdit(range, '');
  }
}

type WorkspaceEditOp =
  | { kind: 'text'; uri: VscodeUri; edit: VscodeTextEdit }
  | { kind: 'create'; uri: VscodeUri; overwrite?: boolean; ignoreIfExists?: boolean }
  | { kind: 'delete'; uri: VscodeUri; recursive?: boolean; ignoreIfNotExists?: boolean }
  | { kind: 'rename'; oldUri: VscodeUri; newUri: VscodeUri; overwrite?: boolean; ignoreIfExists?: boolean };

class VscodeWorkspaceEdit {
  private _ops: WorkspaceEditOp[] = [];
  get size(): number {
    return this._ops.length;
  }
  replace(uri: VscodeUri, range: VscodeRange, newText: string): void {
    this._ops.push({ kind: 'text', uri, edit: VscodeTextEdit.replace(range, newText) });
  }
  insert(uri: VscodeUri, position: VscodePosition, newText: string): void {
    this._ops.push({ kind: 'text', uri, edit: VscodeTextEdit.insert(position, newText) });
  }
  delete(uri: VscodeUri, range: VscodeRange): void {
    this._ops.push({ kind: 'text', uri, edit: VscodeTextEdit.delete(range) });
  }
  set(uri: VscodeUri, edits: VscodeTextEdit[]): void {
    for (const edit of edits) {
      this._ops.push({ kind: 'text', uri, edit });
    }
  }
  createFile(uri: VscodeUri, options?: { overwrite?: boolean; ignoreIfExists?: boolean }): void {
    this._ops.push({ kind: 'create', uri, ...options });
  }
  deleteFile(uri: VscodeUri, options?: { recursive?: boolean; ignoreIfNotExists?: boolean }): void {
    this._ops.push({ kind: 'delete', uri, ...options });
  }
  renameFile(oldUri: VscodeUri, newUri: VscodeUri, options?: { overwrite?: boolean; ignoreIfExists?: boolean }): void {
    this._ops.push({ kind: 'rename', oldUri, newUri, ...options });
  }
  has(uri: VscodeUri): boolean {
    return this._ops.some((o) => o.kind === 'text' && o.uri.toString() === uri.toString());
  }
  get(uri: VscodeUri): VscodeTextEdit[] {
    return this._ops.filter((o): o is Extract<WorkspaceEditOp, { kind: 'text' }> => o.kind === 'text' && o.uri.toString() === uri.toString()).map((o) => o.edit);
  }
  entries(): Array<[VscodeUri, VscodeTextEdit[]]> {
    const map = new Map<string, { uri: VscodeUri; edits: VscodeTextEdit[] }>();
    for (const op of this._ops) {
      if (op.kind !== 'text') continue;
      const k = op.uri.toString();
      const cur = map.get(k) || { uri: op.uri, edits: [] };
      cur.edits.push(op.edit);
      map.set(k, cur);
    }
    return Array.from(map.values()).map((v) => [v.uri, v.edits]);
  }
  _getOps(): WorkspaceEditOp[] {
    return this._ops;
  }
}

class VscodeMarkdownString {
  public value: string;
  public isTrusted?: boolean;
  public supportThemeIcons?: boolean;
  public supportHtml?: boolean;
  constructor(value = '', supportThemeIcons = false) {
    this.value = value;
    this.supportThemeIcons = supportThemeIcons;
  }
  appendText(value: string): VscodeMarkdownString {
    this.value += value;
    return this;
  }
  appendMarkdown(value: string): VscodeMarkdownString {
    this.value += value;
    return this;
  }
  appendCodeblock(value: string, language = ''): VscodeMarkdownString {
    this.value += `\n\`\`\`${language}\n${value}\n\`\`\`\n`;
    return this;
  }
}

class VscodeThemeColor {
  constructor(public readonly id: string) {}
}

class VscodeThemeIcon {
  static readonly File = new VscodeThemeIcon('file');
  static readonly Folder = new VscodeThemeIcon('folder');
  constructor(public readonly id: string, public readonly color?: VscodeThemeColor) {}
}

class VscodeSnippetString {
  constructor(public value = '') {}
  appendText(str: string): VscodeSnippetString {
    this.value += str;
    return this;
  }
  appendTabstop(number = 0): VscodeSnippetString {
    this.value += `$${number}`;
    return this;
  }
  appendPlaceholder(value: string, number = 1): VscodeSnippetString {
    this.value += `\${${number}:${value}}`;
    return this;
  }
}

class VscodeTreeItem {
  public label?: string | { label: string };
  public id?: string;
  public iconPath?: string | VscodeUri | VscodeThemeIcon;
  public description?: string | boolean;
  public tooltip?: string | VscodeMarkdownString;
  public command?: { command: string; title: string; arguments?: unknown[] };
  public contextValue?: string;
  public collapsibleState?: number;
  public resourceUri?: VscodeUri;
  constructor(labelOrUri: string | VscodeUri, collapsibleState = 0) {
    if (typeof labelOrUri === 'string') {
      this.label = labelOrUri;
    } else {
      this.resourceUri = labelOrUri;
      this.label = path.basename(labelOrUri.path);
    }
    this.collapsibleState = collapsibleState;
  }
}

class VscodeDiagnostic {
  public source?: string;
  public code?: string | number | { value: string | number; target: VscodeUri };
  public relatedInformation?: unknown[];
  public tags?: number[];
  constructor(public range: VscodeRange, public message: string, public severity = 0) {}
}

class VscodeFileSystemError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message || code);
    this.name = 'FileSystemError';
  }
  static FileNotFound(msgOrUri?: string | VscodeUri): VscodeFileSystemError {
    const err = new VscodeFileSystemError('FileNotFound', String(msgOrUri || 'File not found'));
    (err as unknown as { code: string }).code = 'FileNotFound';
    return err;
  }
  static FileExists(msgOrUri?: string | VscodeUri): VscodeFileSystemError {
    return new VscodeFileSystemError('FileExists', String(msgOrUri || 'File exists'));
  }
  static FileNotADirectory(msgOrUri?: string | VscodeUri): VscodeFileSystemError {
    return new VscodeFileSystemError('FileNotADirectory', String(msgOrUri || 'Not a directory'));
  }
  static FileIsADirectory(msgOrUri?: string | VscodeUri): VscodeFileSystemError {
    return new VscodeFileSystemError('FileIsADirectory', String(msgOrUri || 'Is a directory'));
  }
  static NoPermissions(msgOrUri?: string | VscodeUri): VscodeFileSystemError {
    return new VscodeFileSystemError('NoPermissions', String(msgOrUri || 'No permissions'));
  }
  static Unavailable(msgOrUri?: string | VscodeUri): VscodeFileSystemError {
    return new VscodeFileSystemError('Unavailable', String(msgOrUri || 'Unavailable'));
  }
}

class TabInputText {
  constructor(public readonly uri: VscodeUri) {}
}
class TabInputTextDiff {
  constructor(public readonly original: VscodeUri, public readonly modified: VscodeUri) {}
}
class TabInputWebview {
  constructor(public readonly viewType: string) {}
}
class TabInputCustom {
  constructor(public readonly uri: VscodeUri, public readonly viewType: string) {}
}

class VscodeCompletionItem {
  public detail?: string;
  public documentation?: string | VscodeMarkdownString;
  public insertText?: string | VscodeSnippetString;
  public sortText?: string;
  public filterText?: string;
  constructor(public label: string | { label: string }, public kind?: number) {}
}

class VscodeCodeAction {
  public edit?: VscodeWorkspaceEdit;
  public diagnostics?: VscodeDiagnostic[];
  public command?: { command: string; title: string; arguments?: unknown[] };
  public isPreferred?: boolean;
  constructor(public title: string, public kind?: unknown) {}
}

const VscodeCodeActionKind = {
  Empty: { value: '' },
  QuickFix: { value: 'quickfix' },
  Refactor: { value: 'refactor' },
  RefactorExtract: { value: 'refactor.extract' },
  RefactorInline: { value: 'refactor.inline' },
  RefactorRewrite: { value: 'refactor.rewrite' },
  Source: { value: 'source' },
  SourceOrganizeImports: { value: 'source.organizeImports' },
  SourceFixAll: { value: 'source.fixAll' },
};

function detectLanguageId(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.ts': 'typescript',
    '.tsx': 'typescriptreact',
    '.js': 'javascript',
    '.jsx': 'javascriptreact',
    '.mjs': 'javascript',
    '.cjs': 'javascript',
    '.json': 'json',
    '.jsonc': 'jsonc',
    '.html': 'html',
    '.css': 'css',
    '.scss': 'scss',
    '.md': 'markdown',
    '.py': 'python',
    '.rs': 'rust',
    '.go': 'go',
    '.yml': 'yaml',
    '.yaml': 'yaml',
    '.sh': 'shellscript',
    '.sql': 'sql',
    '.xml': 'xml',
  };
  return map[ext] || 'plaintext';
}

interface TextDocData {
  uri: VscodeUri;
  fileName: string;
  languageId: string;
  version: number;
  isDirty: boolean;
  isUntitled: boolean;
  eol: number;
  content: string;
  isClosed: boolean;
}

function makeTextDocument(data: TextDocData) {
  const getLines = () => data.content.split(/\r?\n/);
  return {
    uri: data.uri,
    fileName: data.fileName,
    get isUntitled() {
      return data.isUntitled;
    },
    get languageId() {
      return data.languageId;
    },
    get version() {
      return data.version;
    },
    get isDirty() {
      return data.isDirty;
    },
    get isClosed() {
      return data.isClosed;
    },
    get eol() {
      return data.eol;
    },
    get lineCount() {
      return getLines().length;
    },
    getText(range?: VscodeRange): string {
      if (!range) return data.content;
      const lines = getLines();
      const sLine = Math.max(0, Math.min(range.start.line, lines.length - 1));
      const eLine = Math.max(0, Math.min(range.end.line, lines.length - 1));
      if (sLine === eLine) {
        return (lines[sLine] || '').slice(range.start.character, range.end.character);
      }
      const chunks: string[] = [(lines[sLine] || '').slice(range.start.character)];
      for (let i = sLine + 1; i < eLine; i++) chunks.push(lines[i] || '');
      chunks.push((lines[eLine] || '').slice(0, range.end.character));
      return chunks.join('\n');
    },
    lineAt(lineOrPos: number | VscodePosition) {
      const lines = getLines();
      const lineNum = typeof lineOrPos === 'number' ? lineOrPos : lineOrPos.line;
      const clamped = Math.max(0, Math.min(lineNum, lines.length - 1));
      const text = lines[clamped] || '';
      const firstNonWs = text.search(/\S/);
      return {
        lineNumber: clamped,
        text,
        range: new VscodeRange(clamped, 0, clamped, text.length),
        rangeIncludingLineBreak: new VscodeRange(clamped, 0, clamped + 1, 0),
        firstNonWhitespaceCharacterIndex: firstNonWs === -1 ? text.length : firstNonWs,
        isEmptyOrWhitespace: firstNonWs === -1,
      };
    },
    offsetAt(position: VscodePosition): number {
      const lines = getLines();
      let offset = 0;
      const target = Math.max(0, Math.min(position.line, lines.length - 1));
      for (let i = 0; i < target; i++) offset += lines[i].length + 1;
      return offset + Math.min(position.character, (lines[target] || '').length);
    },
    positionAt(offset: number): VscodePosition {
      const clamped = Math.max(0, Math.min(offset, data.content.length));
      const before = data.content.slice(0, clamped).split('\n');
      return new VscodePosition(before.length - 1, before[before.length - 1].length);
    },
    validateRange(range: VscodeRange): VscodeRange {
      return range;
    },
    validatePosition(pos: VscodePosition): VscodePosition {
      return pos;
    },
    getWordRangeAtPosition(): VscodeRange | undefined {
      return undefined;
    },
    async save(): Promise<boolean> {
      if (data.uri.scheme === 'file') {
        await fsp.mkdir(path.dirname(data.uri.fsPath), { recursive: true });
        await fsp.writeFile(data.uri.fsPath, data.content, 'utf8');
        data.isDirty = false;
        return true;
      }
      return false;
    },
  };
}

function applyTextEditsToString(content: string, edits: VscodeTextEdit[]): string {
  const lines = content.split(/\r?\n/);
  const toOffset = (pos: VscodePosition) => {
    let off = 0;
    const target = Math.max(0, Math.min(pos.line, lines.length - 1));
    for (let i = 0; i < target; i++) off += lines[i].length + 1;
    return off + Math.min(pos.character, (lines[target] || '').length);
  };
  const sorted = [...edits]
    .map((e) => ({ start: toOffset(e.range.start), end: toOffset(e.range.end), text: e.newText }))
    .sort((a, b) => b.start - a.start || b.end - a.end);
  let out = content;
  for (const e of sorted) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}

class MementoStore {
  private data: Record<string, unknown> = {};
  constructor(private readonly filePath: string) {
    try {
      if (fs.existsSync(filePath)) {
        this.data = JSON.parse(fs.readFileSync(filePath, 'utf8')) || {};
      }
    } catch {
      this.data = {};
    }
  }
  keys(): readonly string[] {
    return Object.keys(this.data);
  }
  get<T>(key: string, defaultValue?: T): T | undefined {
    return key in this.data ? (this.data[key] as T) : defaultValue;
  }
  async update(key: string, value: unknown): Promise<void> {
    if (value === undefined) {
      delete this.data[key];
    } else {
      this.data[key] = value;
    }
    await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
    await fsp.writeFile(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
  }
  setKeysForSync(): void {
    // no-op sync declaration
  }
}

class SecretStore {
  private data: Record<string, string> = {};
  private emitter = new VscodeEventEmitter<{ key: string }>();
  public readonly onDidChange = this.emitter.event;
  constructor(private readonly filePath: string) {
    try {
      if (fs.existsSync(filePath)) {
        this.data = JSON.parse(fs.readFileSync(filePath, 'utf8')) || {};
      }
    } catch {
      this.data = {};
    }
  }
  async get(key: string): Promise<string | undefined> {
    return key in this.data ? this.data[key] : undefined;
  }
  async store(key: string, value: string): Promise<void> {
    this.data[key] = value;
    await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
    await fsp.writeFile(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
    this.emitter.fire({ key });
  }
  async delete(key: string): Promise<void> {
    delete this.data[key];
    await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
    await fsp.writeFile(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
    this.emitter.fire({ key });
  }
}

interface WebviewSequencedMessage {
  seq: number;
  message: unknown;
}

interface WebviewViewInstance {
  extId: string;
  viewId: string;
  html: string;
  title?: string;
  description?: string;
  visible: boolean;
  messageQueue: unknown[];
  drainAfterSeq: (afterSeq?: number) => WebviewSequencedMessage[];
  subscribe: (listener: (item: WebviewSequencedMessage) => void, afterSeq?: number) => () => void;
  receiveEmitter: VscodeEventEmitter<unknown>;
  disposeEmitter: VscodeEventEmitter<void>;
  visibilityEmitter: VscodeEventEmitter<void>;
  webviewObj: {
    options: Record<string, unknown>;
    html: string;
    cspSource: string;
    asWebviewUri: (localUri: VscodeUri) => VscodeUri;
    postMessage: (message: unknown) => Promise<boolean>;
    onDidReceiveMessage: VscodeEventEmitter<unknown>['event'];
  };
  viewObj: {
    viewType: string;
    webview: WebviewViewInstance['webviewObj'];
    visible: boolean;
    title?: string;
    description?: string;
    badge?: { tooltip: string; value: number };
    onDidDispose: VscodeEventEmitter<void>['event'];
    onDidChangeVisibility: VscodeEventEmitter<void>['event'];
    show: (preserveFocus?: boolean) => void;
  };
}

interface WebviewPanelInstance {
  extId: string;
  panelId: string;
  viewType: string;
  title: string;
  html: string;
  visible: boolean;
  active: boolean;
  messageQueue: unknown[];
  drainAfterSeq: (afterSeq?: number) => WebviewSequencedMessage[];
  subscribe: (listener: (item: WebviewSequencedMessage) => void, afterSeq?: number) => () => void;
  receiveEmitter: VscodeEventEmitter<unknown>;
  disposeEmitter: VscodeEventEmitter<void>;
  viewStateEmitter: VscodeEventEmitter<{ webviewPanel: unknown }>;
  webviewObj: WebviewViewInstance['webviewObj'];
  panelObj: unknown;
}

interface ActiveExtRecord {
  extId: string;
  extDir: string;
  packageJson: Record<string, unknown>;
  active: boolean;
  activating: boolean;
  activatedAt?: number;
  error?: string;
  exports?: unknown;
  subscriptions: Array<{ dispose?: () => unknown }>;
  disposables: VscodeDisposable[];
}

export class HeliumExtensionHost {
  private cfg: HostConfig;
  private patchInstalled = false;
  private contextState: HostWorkspaceContext = { workspace: '' };
  private machineId: string;
  private sessionId = crypto.randomUUID();
  private activeExtensions = new Map<string, ActiveExtRecord>();
  private activationPromises = new Map<string, Promise<ActiveExtRecord>>();
  private commands = new Map<string, { extId: string; handler: (...args: unknown[]) => unknown }>();
  private webviewProviders = new Map<
    string,
    { extId: string; provider: { resolveWebviewView: (view: unknown, ctx: unknown, token: unknown) => unknown }; options?: Record<string, unknown> }
  >();
  private webviewViews = new Map<string, WebviewViewInstance>();
  private webviewPanels = new Map<string, WebviewPanelInstance>();
  private contentProviders = new Map<string, { provideTextDocumentContent: (uri: VscodeUri, token: unknown) => unknown }>();
  private formattingProviders: Array<{
    extId: string;
    selector: unknown;
    provider: { provideDocumentFormattingEdits: (doc: unknown, options: unknown, token: unknown) => unknown };
  }> = [];
  private diagnosticCollections = new Map<string, Map<string, VscodeDiagnostic[]>>();
  private openDocs = new Map<string, ReturnType<typeof makeTextDocument>>();
  private statusBarItems = new Map<string, { extId: string; id: string; text: string; tooltip?: string; command?: string }>();
  private outputChannels = new Map<string, string[]>();
  private terminals: Array<{
    id: string;
    name: string;
    cwd: string;
    exitStatus?: { code: number | undefined };
    shellIntegration: {
      cwd: VscodeUri;
      executeCommand: (cmd: string) => {
        commandLine: { value: string };
        cwd: VscodeUri;
        read: () => AsyncIterable<string>;
      };
    };
    sendText: (text: string, addNewLine?: boolean) => void;
    show: () => void;
    hide: () => void;
    dispose: () => void;
  }> = [];

  // Shared emitters
  private onDidChangeWorkspaceFoldersEmitter = new VscodeEventEmitter<{ added: unknown[]; removed: unknown[] }>();
  private onDidChangeConfigurationEmitter = new VscodeEventEmitter<{ affectsConfiguration: (section: string) => boolean }>();
  private onDidChangeActiveTextEditorEmitter = new VscodeEventEmitter<unknown>();
  private onDidChangeVisibleTextEditorsEmitter = new VscodeEventEmitter<unknown[]>();
  private onDidOpenTextDocumentEmitter = new VscodeEventEmitter<unknown>();
  private onDidChangeTextDocumentEmitter = new VscodeEventEmitter<unknown>();
  private onDidSaveTextDocumentEmitter = new VscodeEventEmitter<unknown>();
  private onDidCloseTextDocumentEmitter = new VscodeEventEmitter<unknown>();
  private onDidChangeDiagnosticsEmitter = new VscodeEventEmitter<{ uris: VscodeUri[] }>();
  private onDidChangeTabsEmitter = new VscodeEventEmitter<unknown>();
  private onDidChangeTabGroupsEmitter = new VscodeEventEmitter<unknown>();
  private onDidStartTerminalShellExecEmitter = new VscodeEventEmitter<unknown>();
  private onDidEndTerminalShellExecEmitter = new VscodeEventEmitter<unknown>();
  private onDidOpenTerminalEmitter = new VscodeEventEmitter<unknown>();
  private onDidCloseTerminalEmitter = new VscodeEventEmitter<unknown>();

  private currentActivatingExtId: string | null = null;
  private contextKeys = new Map<string, unknown>();
  private clipboardText = '';
  private vscodeApiCache: Record<string, unknown> | null = null;

  constructor(cfg: HostConfig) {
    this.cfg = cfg;
    fs.mkdirSync(cfg.storageRoot, { recursive: true });
    const machineFile = path.join(cfg.storageRoot, '.machine-id');
    if (fs.existsSync(machineFile)) {
      this.machineId = fs.readFileSync(machineFile, 'utf8').trim() || crypto.randomUUID();
    } else {
      this.machineId = crypto.randomUUID();
      fs.writeFileSync(machineFile, this.machineId, 'utf8');
    }
    this.installModuleHook();
  }

  private getActiveWorkspaceDir(): string {
    if (this.contextState.workspace) {
      const candidate = path.resolve(this.cfg.workspacesRoot, path.basename(this.contextState.workspace));
      if (fs.existsSync(candidate)) return candidate;
    }
    if (fs.existsSync(this.cfg.workspacesRoot)) {
      const dirs = fs.readdirSync(this.cfg.workspacesRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
      if (dirs[0]) return path.join(this.cfg.workspacesRoot, dirs[0].name);
    }
    fs.mkdirSync(this.cfg.workspacesRoot, { recursive: true });
    return this.cfg.workspacesRoot;
  }

  private emitWorkspaceFileChanged(fullPath: string, action: 'write' | 'delete' | 'mkdir'): void {
    const wsDir = this.getActiveWorkspaceDir();
    const wsName = path.basename(wsDir);
    const normFull = path.resolve(fullPath);
    if (normFull.startsWith(wsDir + path.sep)) {
      const rel = path.relative(wsDir, normFull).split(path.sep).join('/');
      this.cfg.broadcastEvent({ type: 'workspace:file-changed', workspace: wsName, path: rel, action });
    }
  }

  private readAllExtensionSettings(): Record<string, unknown> {
    try {
      if (fs.existsSync(this.cfg.extensionSettingsFile)) {
        return JSON.parse(fs.readFileSync(this.cfg.extensionSettingsFile, 'utf8')) || {};
      }
    } catch {
      // ignore
    }
    return {};
  }

  private async writeExtensionSetting(key: string, value: unknown): Promise<void> {
    const cur = this.readAllExtensionSettings();
    if (value === undefined) delete cur[key];
    else cur[key] = value;
    await fsp.mkdir(path.dirname(this.cfg.extensionSettingsFile), { recursive: true });
    await fsp.writeFile(this.cfg.extensionSettingsFile, JSON.stringify(cur, null, 2), 'utf8');
    this.onDidChangeConfigurationEmitter.fire({
      affectsConfiguration: (sec: string) => key === sec || key.startsWith(`${sec}.`) || sec.startsWith(`${key}.`),
    });
  }

  private createWebviewFacade(
    extId: string,
    targetKind: 'view' | 'panel',
    targetId: string,
    onHtmlChange: (html: string) => void
  ) {
    const receiveEmitter = new VscodeEventEmitter<unknown>();
    const messageQueue: unknown[] = [];
    const messageHistory: WebviewSequencedMessage[] = [];
    const sseListeners = new Set<(item: WebviewSequencedMessage) => void>();
    const extDir = path.resolve(this.cfg.unpackedRoot, extId);
    let currentHtml = '';
    let seqCounter = 0;

    const drainAfterSeq = (afterSeq = 0): WebviewSequencedMessage[] => {
      return messageHistory.filter((item) => item.seq > afterSeq);
    };

    const subscribe = (listener: (item: WebviewSequencedMessage) => void, afterSeq = 0) => {
      for (const item of drainAfterSeq(afterSeq)) {
        try {
          listener(item);
        } catch {
          // ignore
        }
      }
      sseListeners.add(listener);
      return () => {
        sseListeners.delete(listener);
      };
    };

    const webviewObj = {
      options: { enableScripts: true } as Record<string, unknown>,
      get html() {
        return currentHtml;
      },
      set html(val: string) {
        currentHtml = typeof val === 'string' ? val : String(val ?? '');
        onHtmlChange(currentHtml);
      },
      cspSource: "'self' https: http: data: blob:",
      asWebviewUri: (localUri: VscodeUri) => {
        const fsPath = path.resolve(localUri.fsPath || localUri.path);
        const normExt = path.resolve(extDir);
        let rel = '';
        if (fsPath.startsWith(normExt + path.sep)) {
          rel = path.relative(normExt, fsPath).split(path.sep).join('/');
        } else {
          // If pointing inside unpackedRoot in general, allow resolving via that ext
          const normUnpacked = path.resolve(this.cfg.unpackedRoot);
          if (fsPath.startsWith(normUnpacked + path.sep)) {
            const sub = path.relative(normUnpacked, fsPath).split(path.sep).join('/');
            const uriStr = `/api/extensions/runtime-file/${sub.split('/').map(encodeURIComponent).join('/')}`;
            return new VscodeUri('helium-webview', '', uriStr, '', '', uriStr);
          }
          rel = path.basename(fsPath);
        }
        const encodedRel = rel.split('/').map(encodeURIComponent).join('/');
        const uriStr = `/api/extensions/runtime-file/${encodeURIComponent(extId)}/${encodedRel}`;
        return new VscodeUri('helium-webview', '', uriStr, '', '', uriStr);
      },
      postMessage: async (message: unknown) => {
        const envelope: WebviewSequencedMessage = { seq: ++seqCounter, message };
        messageQueue.push(message);
        if (messageQueue.length > 300) messageQueue.shift();
        messageHistory.push(envelope);
        if (messageHistory.length > 300) messageHistory.shift();
        for (const listener of sseListeners) {
          try {
            listener(envelope);
          } catch {
            // ignore
          }
        }
        this.cfg.broadcastEvent({
          type: 'ext:webview-message',
          extId,
          targetKind,
          targetId,
          seq: envelope.seq,
          message,
        });
        return true;
      },
      onDidReceiveMessage: receiveEmitter.event,
    };

    return { webviewObj, receiveEmitter, messageQueue, drainAfterSeq, subscribe };
  }

  private createTextEditorForPath(absPath: string, viewColumn = 1) {
    let content = '';
    try {
      if (fs.existsSync(absPath)) content = fs.readFileSync(absPath, 'utf8');
    } catch {
      content = '';
    }
    const uri = VscodeUri.file(absPath);
    const doc = makeTextDocument({
      uri,
      fileName: absPath,
      languageId: detectLanguageId(absPath),
      version: 1,
      isDirty: false,
      isUntitled: false,
      eol: 1,
      content,
      isClosed: false,
    });
    const sel = this.contextState.selection
      ? new VscodeSelection(
          Math.max(0, this.contextState.selection.startLine - 1),
          Math.max(0, this.contextState.selection.startCol - 1),
          Math.max(0, this.contextState.selection.endLine - 1),
          Math.max(0, this.contextState.selection.endCol - 1)
        )
      : new VscodeSelection(0, 0, 0, 0);
    return {
      document: doc,
      selection: sel,
      selections: [sel],
      visibleRanges: [new VscodeRange(0, 0, Math.max(1, doc.lineCount - 1), 0)],
      options: { tabSize: 2, insertSpaces: true },
      viewColumn,
      async edit(callback: (editBuilder: { replace: (r: VscodeRange, t: string) => void; insert: (p: VscodePosition, t: string) => void; delete: (r: VscodeRange) => void }) => void) {
        const edits: VscodeTextEdit[] = [];
        callback({
          replace: (r, t) => edits.push(VscodeTextEdit.replace(r, t)),
          insert: (p, t) => edits.push(VscodeTextEdit.insert(p, t)),
          delete: (r) => edits.push(VscodeTextEdit.delete(r)),
        });
        const nextContent = applyTextEditsToString(doc.getText(), edits);
        await fsp.writeFile(absPath, nextContent, 'utf8');
        return true;
      },
      async insertSnippet() {
        return true;
      },
      setDecorations() {},
      revealRange() {},
      show() {},
      hide() {},
    };
  }

  private async openDocumentFromUri(uriOrPath: VscodeUri | string | { content?: string; language?: string }) {
    if (typeof uriOrPath === 'object' && !VscodeUri.isUri(uriOrPath)) {
      const fakeUri = new VscodeUri('untitled', '', `Untitled-${Date.now()}`);
      return makeTextDocument({
        uri: fakeUri,
        fileName: fakeUri.fsPath,
        languageId: uriOrPath.language || 'plaintext',
        version: 1,
        isDirty: true,
        isUntitled: true,
        eol: 1,
        content: uriOrPath.content || '',
        isClosed: false,
      });
    }
    const uri = typeof uriOrPath === 'string' ? VscodeUri.file(uriOrPath) : uriOrPath;
    if (uri.scheme !== 'file') {
      const provider = this.contentProviders.get(uri.scheme);
      const customContent = provider
        ? String((await provider.provideTextDocumentContent(uri, NoneCancellationToken)) ?? '')
        : '';
      return makeTextDocument({
        uri,
        fileName: uri.fsPath,
        languageId: detectLanguageId(uri.path),
        version: 1,
        isDirty: false,
        isUntitled: false,
        eol: 1,
        content: customContent,
        isClosed: false,
      });
    }
    const abs = path.resolve(uri.fsPath);
    const content = fs.existsSync(abs) ? await fsp.readFile(abs, 'utf8') : '';
    const doc = makeTextDocument({
      uri: VscodeUri.file(abs),
      fileName: abs,
      languageId: detectLanguageId(abs),
      version: 1,
      isDirty: false,
      isUntitled: false,
      eol: 1,
      content,
      isClosed: false,
    });
    this.openDocs.set(uri.toString(), doc);
    this.onDidOpenTextDocumentEmitter.fire(doc);
    return doc;
  }

  private getVscodeApi(): Record<string, unknown> {
    if (this.vscodeApiCache) return this.vscodeApiCache;
    const host = this;

    const getWorkspaceFolderList = () => {
      const wsDir = host.getActiveWorkspaceDir();
      return [
        {
          uri: VscodeUri.file(wsDir),
          name: path.basename(wsDir),
          index: 0,
        },
      ];
    };

    const vsFs = {
      async stat(uri: VscodeUri) {
        const s = await fsp.stat(uri.fsPath).catch(() => null);
        if (!s) throw VscodeFileSystemError.FileNotFound(uri);
        return {
          type: s.isDirectory() ? 2 : s.isSymbolicLink() ? 64 : 1,
          ctime: s.birthtimeMs,
          mtime: s.mtimeMs,
          size: s.size,
        };
      },
      async readDirectory(uri: VscodeUri): Promise<Array<[string, number]>> {
        const entries = await fsp.readdir(uri.fsPath, { withFileTypes: true }).catch(() => null);
        if (!entries) throw VscodeFileSystemError.FileNotFound(uri);
        return entries.map((e) => [e.name, e.isDirectory() ? 2 : e.isSymbolicLink() ? 64 : 1]);
      },
      async createDirectory(uri: VscodeUri): Promise<void> {
        await fsp.mkdir(uri.fsPath, { recursive: true });
        host.emitWorkspaceFileChanged(uri.fsPath, 'mkdir');
      },
      async readFile(uri: VscodeUri): Promise<Uint8Array> {
        try {
          return new Uint8Array(await fsp.readFile(uri.fsPath));
        } catch {
          throw VscodeFileSystemError.FileNotFound(uri);
        }
      },
      async writeFile(uri: VscodeUri, content: Uint8Array): Promise<void> {
        await fsp.mkdir(path.dirname(uri.fsPath), { recursive: true });
        await fsp.writeFile(uri.fsPath, Buffer.from(content));
        host.emitWorkspaceFileChanged(uri.fsPath, 'write');
      },
      async delete(uri: VscodeUri, options?: { recursive?: boolean }): Promise<void> {
        await fsp.rm(uri.fsPath, { recursive: Boolean(options?.recursive), force: true });
        host.emitWorkspaceFileChanged(uri.fsPath, 'delete');
      },
      async rename(source: VscodeUri, target: VscodeUri, options?: { overwrite?: boolean }): Promise<void> {
        if (!options?.overwrite && fs.existsSync(target.fsPath)) throw VscodeFileSystemError.FileExists(target);
        await fsp.mkdir(path.dirname(target.fsPath), { recursive: true });
        await fsp.rename(source.fsPath, target.fsPath);
        host.emitWorkspaceFileChanged(source.fsPath, 'delete');
        host.emitWorkspaceFileChanged(target.fsPath, 'write');
      },
      async copy(source: VscodeUri, target: VscodeUri, options?: { overwrite?: boolean }): Promise<void> {
        if (!options?.overwrite && fs.existsSync(target.fsPath)) throw VscodeFileSystemError.FileExists(target);
        await fsp.mkdir(path.dirname(target.fsPath), { recursive: true });
        await fsp.cp(source.fsPath, target.fsPath, { recursive: true, force: Boolean(options?.overwrite) });
        host.emitWorkspaceFileChanged(target.fsPath, 'write');
      },
      isWritableFileSystem: () => true,
    };

    const workspaceNs = {
      get workspaceFolders() {
        return getWorkspaceFolderList();
      },
      get name() {
        return path.basename(host.getActiveWorkspaceDir());
      },
      workspaceFile: undefined,
      get textDocuments() {
        return Array.from(host.openDocs.values());
      },
      fs: vsFs,
      getWorkspaceFolder(uri: VscodeUri) {
        const folders = getWorkspaceFolderList();
        const fp = path.resolve(uri.fsPath);
        return folders.find((f) => fp === f.uri.fsPath || fp.startsWith(f.uri.fsPath + path.sep));
      },
      asRelativePath(pathOrUri: string | VscodeUri, _includeWorkspaceFolder?: boolean): string {
        const raw = typeof pathOrUri === 'string' ? pathOrUri : pathOrUri.fsPath;
        const wsDir = host.getActiveWorkspaceDir();
        if (raw.startsWith(wsDir + path.sep)) return path.relative(wsDir, raw).split(path.sep).join('/');
        return raw;
      },
      getConfiguration(section?: string) {
        const prefix = section ? `${section}.` : '';
        return {
          get<T>(key: string, defaultValue?: T): T | undefined {
            const all = host.readAllExtensionSettings();
            const fullKey = `${prefix}${key}`;
            if (fullKey in all) return all[fullKey] as T;
            if (key in all) return all[key] as T;
            return defaultValue;
          },
          has(key: string): boolean {
            const all = host.readAllExtensionSettings();
            return `${prefix}${key}` in all || key in all;
          },
          inspect<T>(key: string) {
            const all = host.readAllExtensionSettings();
            const fullKey = `${prefix}${key}`;
            const val = fullKey in all ? (all[fullKey] as T) : undefined;
            return { key: fullKey, globalValue: val, workspaceValue: val, defaultValue: undefined };
          },
          async update(key: string, value: unknown): Promise<void> {
            await host.writeExtensionSetting(`${prefix}${key}`, value);
          },
        };
      },
      async openTextDocument(uriOrPath: VscodeUri | string | { content?: string; language?: string }) {
        return host.openDocumentFromUri(uriOrPath);
      },
      async applyEdit(edit: VscodeWorkspaceEdit): Promise<boolean> {
        for (const op of edit._getOps()) {
          if (op.kind === 'text') {
            const abs = path.resolve(op.uri.fsPath);
            const cur = fs.existsSync(abs) ? await fsp.readFile(abs, 'utf8') : '';
            const next = applyTextEditsToString(cur, [op.edit]);
            await fsp.mkdir(path.dirname(abs), { recursive: true });
            await fsp.writeFile(abs, next, 'utf8');
            host.emitWorkspaceFileChanged(abs, 'write');
          } else if (op.kind === 'create') {
            if (!fs.existsSync(op.uri.fsPath) || op.overwrite) {
              await fsp.mkdir(path.dirname(op.uri.fsPath), { recursive: true });
              await fsp.writeFile(op.uri.fsPath, '', 'utf8');
              host.emitWorkspaceFileChanged(op.uri.fsPath, 'write');
            }
          } else if (op.kind === 'delete') {
            await fsp.rm(op.uri.fsPath, { recursive: Boolean(op.recursive), force: true });
            host.emitWorkspaceFileChanged(op.uri.fsPath, 'delete');
          } else if (op.kind === 'rename') {
            await fsp.mkdir(path.dirname(op.newUri.fsPath), { recursive: true });
            await fsp.rename(op.oldUri.fsPath, op.newUri.fsPath);
            host.emitWorkspaceFileChanged(op.oldUri.fsPath, 'delete');
            host.emitWorkspaceFileChanged(op.newUri.fsPath, 'write');
          }
        }
        return true;
      },
      async findFiles(include: string | { pattern?: string; baseUri?: VscodeUri }, _exclude?: string | null, maxResults = 500) {
        const baseDir =
          typeof include === 'object' && include.baseUri ? include.baseUri.fsPath : host.getActiveWorkspaceDir();
        const pattern = typeof include === 'string' ? include : include?.pattern || '**/*';
        const results: VscodeUri[] = [];
        const matchExt = /\*\.(\w+|\{[^}]+\})$/.exec(pattern);
        const allowedExts = matchExt
          ? matchExt[1].replace(/^\{|\}$/g, '').split(',').map((e) => `.${e.trim().toLowerCase()}`)
          : null;
        const walk = (dir: string) => {
          if (results.length >= maxResults || !fs.existsSync(dir)) return;
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (results.length >= maxResults) return;
            if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.isFile()) {
              if (allowedExts && !allowedExts.some((ext) => entry.name.toLowerCase().endsWith(ext))) continue;
              results.push(VscodeUri.file(full));
            }
          }
        };
        walk(baseDir);
        return results;
      },
      createFileSystemWatcher() {
        const c = new VscodeEventEmitter<VscodeUri>();
        const ch = new VscodeEventEmitter<VscodeUri>();
        const d = new VscodeEventEmitter<VscodeUri>();
        return {
          ignoreCreateEvents: false,
          ignoreChangeEvents: false,
          ignoreDeleteEvents: false,
          onDidCreate: c.event,
          onDidChange: ch.event,
          onDidDelete: d.event,
          dispose: () => {
            c.dispose();
            ch.dispose();
            d.dispose();
          },
        };
      },
      registerTextDocumentContentProvider(scheme: string, provider: { provideTextDocumentContent: (uri: VscodeUri, token: unknown) => unknown }) {
        host.contentProviders.set(scheme, provider);
        return new VscodeDisposable(() => host.contentProviders.delete(scheme));
      },
      registerFileSystemProvider() {
        return new VscodeDisposable();
      },
      onDidChangeWorkspaceFolders: host.onDidChangeWorkspaceFoldersEmitter.event,
      onDidChangeConfiguration: host.onDidChangeConfigurationEmitter.event,
      onDidOpenTextDocument: host.onDidOpenTextDocumentEmitter.event,
      onDidChangeTextDocument: host.onDidChangeTextDocumentEmitter.event,
      onDidSaveTextDocument: host.onDidSaveTextDocumentEmitter.event,
      onDidCloseTextDocument: host.onDidCloseTextDocumentEmitter.event,
      onWillSaveTextDocument: new VscodeEventEmitter().event,
    };

    const windowNs = {
      get activeTextEditor() {
        if (!host.contextState.activeFile) return undefined;
        const abs = path.resolve(host.getActiveWorkspaceDir(), host.contextState.activeFile);
        return fs.existsSync(abs) ? host.createTextEditorForPath(abs) : undefined;
      },
      get visibleTextEditors() {
        const ed = windowNs.activeTextEditor;
        return ed ? [ed] : [];
      },
      get terminals() {
        return host.terminals;
      },
      get activeTerminal() {
        return host.terminals[host.terminals.length - 1];
      },
      activeNotebookEditor: undefined,
      visibleNotebookEditors: [] as unknown[],
      registerUriHandler() {
        return new VscodeDisposable();
      },
      registerCustomEditorProvider() {
        return new VscodeDisposable();
      },
      registerWebviewPanelSerializer() {
        return new VscodeDisposable();
      },
      registerFileDecorationProvider() {
        return new VscodeDisposable();
      },
      registerTerminalProfileProvider() {
        return new VscodeDisposable();
      },
      get tabGroups() {
        const wsDir = host.getActiveWorkspaceDir();
        const tabs = (host.contextState.openFiles || [])
          .filter((p) => p && !p.startsWith('__helium_'))
          .map((rel) => {
            const abs = path.resolve(wsDir, rel);
            return {
              label: path.basename(rel),
              input: new TabInputText(VscodeUri.file(abs)),
              isActive: rel === host.contextState.activeFile,
              isDirty: false,
              isPinned: false,
              isPreview: false,
              group: undefined as unknown,
            };
          });
        const activeGroup = {
          isActive: true,
          viewColumn: 1,
          activeTab: tabs.find((t) => t.isActive) || tabs[0],
          tabs,
        };
        for (const t of tabs) t.group = activeGroup;
        return {
          all: [activeGroup],
          activeTabGroup: activeGroup,
          onDidChangeTabs: host.onDidChangeTabsEmitter.event,
          onDidChangeTabGroups: host.onDidChangeTabGroupsEmitter.event,
          close: async () => true,
        };
      },
      state: { focused: true },
      registerWebviewViewProvider(
        viewId: string,
        provider: { resolveWebviewView: (view: unknown, ctx: unknown, token: unknown) => unknown },
        options?: Record<string, unknown>
      ) {
        const extId = host.currentActivatingExtId || viewId.split('.')[0] || 'unknown';
        host.webviewProviders.set(viewId, { extId, provider, options });
        host.cfg.broadcastEvent({ type: 'ext:view-registered', extId, viewId });
        return new VscodeDisposable(() => host.webviewProviders.delete(viewId));
      },
      createWebviewPanel(viewType: string, title: string, _showOptions: unknown, options?: Record<string, unknown>) {
        const extId = host.currentActivatingExtId || viewType.split('.')[0] || 'extension';
        const panelId = `panel-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
        const receiveEmitter = new VscodeEventEmitter<unknown>();
        const disposeEmitter = new VscodeEventEmitter<void>();
        const viewStateEmitter = new VscodeEventEmitter<{ webviewPanel: unknown }>();
        const facade = host.createWebviewFacade(extId, 'panel', panelId, (html) => {
          const inst = host.webviewPanels.get(panelId);
          if (inst) inst.html = html;
          host.cfg.broadcastEvent({ type: 'ext:webview-html', extId, targetKind: 'panel', targetId: panelId, title });
        });
        if (options) facade.webviewObj.options = options;

        const panelObj = {
          viewType,
          title,
          webview: facade.webviewObj,
          visible: true,
          active: true,
          viewColumn: 1,
          onDidDispose: disposeEmitter.event,
          onDidChangeViewState: viewStateEmitter.event,
          reveal() {
            host.cfg.broadcastEvent({ type: 'ext:webview-panel-open', extId, panelId, viewType, title });
          },
          dispose() {
            host.webviewPanels.delete(panelId);
            disposeEmitter.fire();
            host.cfg.broadcastEvent({ type: 'ext:webview-panel-close', extId, panelId });
          },
        };
        host.webviewPanels.set(panelId, {
          extId,
          panelId,
          viewType,
          title,
          html: '',
          visible: true,
          active: true,
          messageQueue: facade.messageQueue,
          drainAfterSeq: facade.drainAfterSeq,
          subscribe: facade.subscribe,
          receiveEmitter: facade.receiveEmitter,
          disposeEmitter,
          viewStateEmitter,
          webviewObj: facade.webviewObj,
          panelObj,
        });
        host.cfg.broadcastEvent({ type: 'ext:webview-panel-open', extId, panelId, viewType, title });
        return panelObj;
      },
      async showTextDocument(docOrUri: VscodeUri | { uri?: VscodeUri }, _options?: unknown) {
        const uri = VscodeUri.isUri(docOrUri) ? docOrUri : docOrUri?.uri;
        if (uri && uri.scheme === 'file') {
          const wsDir = host.getActiveWorkspaceDir();
          const abs = path.resolve(uri.fsPath);
          const rel = abs.startsWith(wsDir + path.sep) ? path.relative(wsDir, abs).split(path.sep).join('/') : abs;
          host.cfg.broadcastEvent({ type: 'ext:open-file', path: rel, absPath: abs });
          return host.createTextEditorForPath(abs);
        }
        return undefined;
      },
      showInformationMessage(message: string, ...items: unknown[]) {
        const actions = items.filter((i): i is string => typeof i === 'string');
        host.cfg.broadcastEvent({ type: 'ext:notification', level: 'info', message, actions });
        return Promise.resolve(actions[0]);
      },
      showWarningMessage(message: string, ...items: unknown[]) {
        const actions = items.filter((i): i is string => typeof i === 'string');
        host.cfg.broadcastEvent({ type: 'ext:notification', level: 'warn', message, actions });
        return Promise.resolve(actions[0]);
      },
      showErrorMessage(message: string, ...items: unknown[]) {
        const actions = items.filter((i): i is string => typeof i === 'string');
        host.cfg.broadcastEvent({ type: 'ext:notification', level: 'error', message, actions });
        return Promise.resolve(actions[0]);
      },
      showInputBox() {
        return Promise.resolve(undefined);
      },
      showQuickPick(items: unknown[]) {
        return Promise.resolve(Array.isArray(items) ? items[0] : undefined);
      },
      showWorkspaceFolderPick() {
        const list = getWorkspaceFolderList();
        return Promise.resolve(list[0]);
      },
      createQuickPick<T = unknown>() {
        const onChangeVal = new VscodeEventEmitter<string>();
        const onChangeSel = new VscodeEventEmitter<readonly T[]>();
        const onChangeAct = new VscodeEventEmitter<readonly T[]>();
        const onAccept = new VscodeEventEmitter<void>();
        const onHide = new VscodeEventEmitter<void>();
        const qp = {
          title: '',
          step: undefined as number | undefined,
          totalSteps: undefined as number | undefined,
          enabled: true,
          busy: false,
          ignoreFocusOut: false,
          value: '',
          placeholder: '',
          canSelectMany: false,
          matchOnDescription: false,
          matchOnDetail: false,
          items: [] as readonly T[],
          activeItems: [] as readonly T[],
          selectedItems: [] as readonly T[],
          buttons: [] as unknown[],
          onDidChangeValue: onChangeVal.event,
          onDidChangeSelection: onChangeSel.event,
          onDidChangeActive: onChangeAct.event,
          onDidAccept: onAccept.event,
          onDidHide: onHide.event,
          onDidTriggerButton: new VscodeEventEmitter().event,
          show: () => {},
          hide: () => {
            onHide.fire();
          },
          dispose: () => {
            onChangeVal.dispose();
            onChangeSel.dispose();
            onChangeAct.dispose();
            onAccept.dispose();
            onHide.dispose();
          },
        };
        return qp;
      },
      showOpenDialog() {
        return Promise.resolve(undefined);
      },
      showSaveDialog() {
        return Promise.resolve(undefined);
      },
      async withProgress<T>(
        options: { title?: string },
        task: (progress: { report: (v: { message?: string; increment?: number }) => void }, token: unknown) => Promise<T>
      ): Promise<T> {
        if (options?.title) {
          host.cfg.broadcastEvent({ type: 'ext:log', level: 'info', channel: 'Progress', message: options.title });
        }
        return task({ report: () => {} }, NoneCancellationToken);
      },
      createOutputChannel(name: string) {
        if (!host.outputChannels.has(name)) host.outputChannels.set(name, []);
        const append = (text: string) => {
          const buf = host.outputChannels.get(name)!;
          buf.push(text);
          if (buf.length > 300) buf.shift();
          host.cfg.broadcastEvent({ type: 'ext:log', level: 'info', channel: name, message: text });
        };
        return {
          name,
          append,
          appendLine: (val: string) => append(`${val}\n`),
          replace: (val: string) => {
            host.outputChannels.set(name, [val]);
          },
          clear: () => host.outputChannels.set(name, []),
          show: () => {},
          hide: () => {},
          dispose: () => host.outputChannels.delete(name),
          trace: (m: string) => append(`[trace] ${m}\n`),
          debug: (m: string) => append(`[debug] ${m}\n`),
          info: (m: string) => append(`[info] ${m}\n`),
          warn: (m: string) => append(`[warn] ${m}\n`),
          error: (m: string) => append(`[error] ${m}\n`),
        };
      },
      createStatusBarItem(alignment = 1, priority = 0) {
        const id = `sb-${crypto.randomBytes(3).toString('hex')}`;
        const extId = host.currentActivatingExtId || 'extension';
        const state = { extId, id, text: '', tooltip: undefined as string | undefined, command: undefined as string | undefined };
        return {
          alignment,
          priority,
          get text() {
            return state.text;
          },
          set text(v: string) {
            state.text = v;
            host.statusBarItems.set(id, { ...state });
          },
          get tooltip() {
            return state.tooltip;
          },
          set tooltip(v: string | undefined) {
            state.tooltip = v;
          },
          get command() {
            return state.command;
          },
          set command(v: string | undefined) {
            state.command = v;
          },
          show() {
            host.statusBarItems.set(id, { ...state });
            host.cfg.broadcastEvent({ type: 'ext:statusbar', items: Array.from(host.statusBarItems.values()) });
          },
          hide() {
            host.statusBarItems.delete(id);
            host.cfg.broadcastEvent({ type: 'ext:statusbar', items: Array.from(host.statusBarItems.values()) });
          },
          dispose() {
            host.statusBarItems.delete(id);
          },
        };
      },
      createTerminal(nameOrOptions?: string | { name?: string; cwd?: string | VscodeUri }) {
        const name = typeof nameOrOptions === 'string' ? nameOrOptions : nameOrOptions?.name || 'Helium Terminal';
        const rawCwd = typeof nameOrOptions === 'object' ? nameOrOptions?.cwd : undefined;
        const cwd = rawCwd ? (VscodeUri.isUri(rawCwd) ? rawCwd.fsPath : rawCwd) : host.getActiveWorkspaceDir();
        const termId = `term-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;

        const runShellCommand = (cmd: string) => {
          const chunks: string[] = [];
          const waiters: Array<() => void> = [];
          let done = false;
          let exitCode: number | undefined = 0;

          const child = spawn(cmd, { cwd, shell: true, env: process.env });
          const pushChunk = (s: string) => {
            chunks.push(s);
            host.cfg.broadcastEvent({ type: 'ext:log', level: 'info', channel: `Terminal (${name})`, message: s });
            while (waiters.length) waiters.shift()?.();
          };
          child.stdout?.on('data', (d) => pushChunk(d.toString()));
          child.stderr?.on('data', (d) => pushChunk(d.toString()));
          child.on('close', (code) => {
            exitCode = code ?? 0;
            done = true;
            while (waiters.length) waiters.shift()?.();
            host.onDidEndTerminalShellExecEmitter.fire({ terminal: termObj, execution: execObj, exitCode });
          });

          const execObj = {
            commandLine: { value: cmd },
            cwd: VscodeUri.file(cwd),
            async *read() {
              let idx = 0;
              while (!done || idx < chunks.length) {
                if (idx < chunks.length) {
                  yield chunks[idx++];
                } else {
                  await new Promise<void>((r) => waiters.push(r));
                }
              }
            },
          };
          host.onDidStartTerminalShellExecEmitter.fire({ terminal: termObj, execution: execObj, shellIntegration: termObj.shellIntegration });
          return execObj;
        };

        const termObj = {
          id: termId,
          name,
          cwd,
          exitStatus: undefined as { code: number | undefined } | undefined,
          shellIntegration: {
            cwd: VscodeUri.file(cwd),
            executeCommand: runShellCommand,
          },
          sendText(text: string) {
            runShellCommand(text.replace(/\r?\n$/, ''));
          },
          show() {},
          hide() {},
          dispose() {
            host.terminals = host.terminals.filter((t) => t.id !== termId);
            host.onDidCloseTerminalEmitter.fire(termObj);
          },
        };
        host.terminals.push(termObj);
        host.onDidOpenTerminalEmitter.fire(termObj);
        return termObj;
      },
      createTextEditorDecorationType() {
        return new VscodeDisposable();
      },
      registerTreeDataProvider() {
        return new VscodeDisposable();
      },
      createTreeView() {
        const onDidExpandElement = new VscodeEventEmitter();
        const onDidCollapseElement = new VscodeEventEmitter();
        const onDidChangeSelection = new VscodeEventEmitter();
        const onDidChangeVisibility = new VscodeEventEmitter();
        const onDidChangeCheckboxState = new VscodeEventEmitter();
        return {
          visible: false,
          selection: [] as unknown[],
          title: undefined as string | undefined,
          description: undefined as string | undefined,
          message: undefined as string | undefined,
          badge: undefined as { tooltip: string; value: number } | undefined,
          onDidExpandElement: onDidExpandElement.event,
          onDidCollapseElement: onDidCollapseElement.event,
          onDidChangeSelection: onDidChangeSelection.event,
          onDidChangeVisibility: onDidChangeVisibility.event,
          onDidChangeCheckboxState: onDidChangeCheckboxState.event,
          reveal: async () => {},
          dispose: () => {
            onDidExpandElement.dispose();
            onDidCollapseElement.dispose();
            onDidChangeSelection.dispose();
            onDidChangeVisibility.dispose();
            onDidChangeCheckboxState.dispose();
          },
        };
      },
      activeColorTheme: { kind: 2 },
      onDidChangeActiveColorTheme: new VscodeEventEmitter().event,
      onDidChangeActiveTextEditor: host.onDidChangeActiveTextEditorEmitter.event,
      onDidChangeVisibleTextEditors: host.onDidChangeVisibleTextEditorsEmitter.event,
      onDidChangeActiveNotebookEditor: new VscodeEventEmitter().event,
      onDidChangeVisibleNotebookEditors: new VscodeEventEmitter().event,
      onDidChangeTextEditorSelection: new VscodeEventEmitter().event,
      onDidChangeTextEditorVisibleRanges: new VscodeEventEmitter().event,
      onDidChangeWindowState: new VscodeEventEmitter().event,
      onDidChangeTerminalState: new VscodeEventEmitter().event,
      onDidStartTerminalShellExecution: host.onDidStartTerminalShellExecEmitter.event,
      onDidEndTerminalShellExecution: host.onDidEndTerminalShellExecEmitter.event,
      onDidOpenTerminal: host.onDidOpenTerminalEmitter.event,
      onDidCloseTerminal: host.onDidCloseTerminalEmitter.event,
    };

    const commandsNs = {
      registerCommand(command: string, callback: (...args: unknown[]) => unknown, thisArg?: unknown) {
        const extId = host.currentActivatingExtId || 'extension';
        host.commands.set(command, { extId, handler: (...args) => callback.apply(thisArg, args) });
        return new VscodeDisposable(() => host.commands.delete(command));
      },
      registerTextEditorCommand(command: string, callback: (editor: unknown, edit: unknown, ...args: unknown[]) => unknown, thisArg?: unknown) {
        const extId = host.currentActivatingExtId || 'extension';
        host.commands.set(command, {
          extId,
          handler: (...args) => {
            const editor = windowNs.activeTextEditor;
            if (!editor) return undefined;
            return callback.apply(thisArg, [editor, {}, ...args]);
          },
        });
        return new VscodeDisposable(() => host.commands.delete(command));
      },
      async executeCommand<T = unknown>(command: string, ...rest: unknown[]): Promise<T | undefined> {
        const registered = host.commands.get(command);
        if (registered) {
          return (await registered.handler(...rest)) as T;
        }
        if (command === 'vscode.diff') {
          const [leftUri, rightUri, title] = rest as [VscodeUri, VscodeUri, string?];
          const leftDoc = leftUri ? await host.openDocumentFromUri(leftUri) : null;
          const rightDoc = rightUri ? await host.openDocumentFromUri(rightUri) : null;
          const wsDir = host.getActiveWorkspaceDir();
          const targetUri = rightUri || leftUri;
          const abs = targetUri?.fsPath || '';
          const rel = abs.startsWith(wsDir + path.sep) ? path.relative(wsDir, abs).split(path.sep).join('/') : abs;
          host.cfg.broadcastEvent({
            type: 'ext:open-diff',
            path: rel || 'diff',
            original: leftDoc?.getText() || '',
            modified: rightDoc?.getText() || '',
            title: title || `Diff: ${path.basename(rel || 'file')}`,
          });
          return undefined;
        }
        if (command === 'vscode.open') {
          const [target] = rest as [VscodeUri];
          if (target) {
            if (target.scheme === 'http' || target.scheme === 'https' || target.scheme === 'mailto') {
              await envNs.openExternal(target);
            } else {
              await windowNs.showTextDocument(target);
            }
          }
          return undefined;
        }
        if (command === 'setContext') {
          const [key, value] = rest as [string, unknown];
          if (typeof key === 'string' && key) {
            host.contextKeys.set(key, value);
            host.cfg.broadcastEvent({ type: 'ext:context', key, value });
          }
          return undefined;
        }
        return undefined;
      },
      async getCommands(_filterInternal?: boolean): Promise<string[]> {
        return Array.from(host.commands.keys());
      },
    };

    const languagesNs = {
      createDiagnosticCollection(name = 'default') {
        const col = new Map<string, VscodeDiagnostic[]>();
        host.diagnosticCollections.set(name, col);
        const broadcastDiags = () => {
          const wsDir = host.getActiveWorkspaceDir();
          const items: Array<{ path: string; line: number; col: number; message: string; severity: 'error' | 'warning' | 'info' }> = [];
          for (const [, uriMap] of host.diagnosticCollections) {
            for (const [uriStr, diags] of uriMap) {
              const u = VscodeUri.parse(uriStr);
              const abs = path.resolve(u.fsPath);
              const rel = abs.startsWith(wsDir + path.sep) ? path.relative(wsDir, abs).split(path.sep).join('/') : abs;
              for (const d of diags) {
                items.push({
                  path: rel,
                  line: d.range.start.line + 1,
                  col: d.range.start.character + 1,
                  message: d.message,
                  severity: d.severity === 0 ? 'error' : d.severity === 1 ? 'warning' : 'info',
                });
              }
            }
          }
          host.cfg.broadcastEvent({ type: 'ext:diagnostics', diagnostics: items.slice(0, 200) });
        };
        return {
          name,
          set(uri: VscodeUri | Array<[VscodeUri, VscodeDiagnostic[]]>, diagnostics?: VscodeDiagnostic[]) {
            if (Array.isArray(uri)) {
              for (const [u, ds] of uri) col.set(u.toString(), ds || []);
            } else {
              col.set(uri.toString(), diagnostics || []);
            }
            broadcastDiags();
          },
          delete(uri: VscodeUri) {
            col.delete(uri.toString());
            broadcastDiags();
          },
          clear() {
            col.clear();
            broadcastDiags();
          },
          forEach(cb: (uri: VscodeUri, diags: VscodeDiagnostic[]) => void) {
            for (const [k, v] of col) cb(VscodeUri.parse(k), v);
          },
          get: (uri: VscodeUri) => col.get(uri.toString()),
          has: (uri: VscodeUri) => col.has(uri.toString()),
          dispose() {
            host.diagnosticCollections.delete(name);
            broadcastDiags();
          },
        };
      },
      getDiagnostics(resource?: VscodeUri) {
        if (resource) {
          const out: VscodeDiagnostic[] = [];
          for (const col of host.diagnosticCollections.values()) {
            const list = col.get(resource.toString());
            if (list) out.push(...list);
          }
          return out;
        }
        const pairs: Array<[VscodeUri, VscodeDiagnostic[]]> = [];
        for (const col of host.diagnosticCollections.values()) {
          for (const [k, v] of col) pairs.push([VscodeUri.parse(k), v]);
        }
        return pairs;
      },
      registerDocumentFormattingEditProvider(
        selector: unknown,
        provider: { provideDocumentFormattingEdits: (doc: unknown, options: unknown, token: unknown) => unknown }
      ) {
        const extId = host.currentActivatingExtId || 'extension';
        const entry = { extId, selector, provider };
        host.formattingProviders.push(entry);
        return new VscodeDisposable(() => {
          host.formattingProviders = host.formattingProviders.filter((p) => p !== entry);
        });
      },
      registerDocumentRangeFormattingEditProvider() {
        return new VscodeDisposable();
      },
      registerCodeActionsProvider() {
        return new VscodeDisposable();
      },
      registerCompletionItemProvider() {
        return new VscodeDisposable();
      },
      registerHoverProvider() {
        return new VscodeDisposable();
      },
      registerDefinitionProvider() {
        return new VscodeDisposable();
      },
      getLanguages: async () => ['typescript', 'javascript', 'json', 'markdown', 'html', 'css', 'python', 'rust'],
      onDidChangeDiagnostics: host.onDidChangeDiagnosticsEmitter.event,
    };

    const extensionsNs = {
      get all() {
        return Array.from(host.activeExtensions.values()).map((rec) => ({
          id: rec.extId,
          extensionUri: VscodeUri.file(rec.extDir),
          extensionPath: rec.extDir,
          isActive: rec.active,
          packageJSON: rec.packageJson,
          extensionKind: 1,
          exports: rec.exports,
          activate: async () => rec.exports,
        }));
      },
      getExtension(id: string) {
        return this.all.find((e) => e.id.toLowerCase() === id.toLowerCase());
      },
      onDidChange: new VscodeEventEmitter().event,
    };

    const envNs = {
      appName: 'Visual Studio Code',
      appRoot: process.cwd(),
      appHost: 'desktop',
      language: 'en',
      machineId: host.machineId,
      sessionId: host.sessionId,
      uriScheme: 'vscode',
      uiKind: 1,
      isTelemetryEnabled: false,
      shell: process.env.SHELL || '/bin/bash',
      remoteName: undefined,
      clipboard: {
        readText: async () => host.clipboardText,
        writeText: async (text: string) => {
          host.clipboardText = String(text ?? '');
          host.cfg.broadcastEvent({ type: 'ext:clipboard-write', text: host.clipboardText });
        },
      },
      openExternal: async (target: VscodeUri | string) => {
        const raw = typeof target === 'string' ? target : target?.toString?.() || '';
        if (!raw) return false;
        try {
          const parsed = new URL(raw);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'mailto:') {
            return false;
          }
          host.cfg.broadcastEvent({
            type: 'ext:open-external',
            extId: host.currentActivatingExtId || undefined,
            url: parsed.href,
          });
          return true;
        } catch {
          return false;
        }
      },
      asExternalUri: async (uri: VscodeUri) => uri,
      onDidChangeTelemetryEnabled: new VscodeEventEmitter().event,
    };

    this.vscodeApiCache = {
      version: '1.96.0',
      Uri: VscodeUri,
      Position: VscodePosition,
      Range: VscodeRange,
      Selection: VscodeSelection,
      Location: VscodeLocation,
      TextEdit: VscodeTextEdit,
      WorkspaceEdit: VscodeWorkspaceEdit,
      EventEmitter: VscodeEventEmitter,
      Disposable: VscodeDisposable,
      CancellationTokenSource: VscodeCancellationTokenSource,
      CancellationToken: NoneCancellationToken,
      MarkdownString: VscodeMarkdownString,
      ThemeColor: VscodeThemeColor,
      ThemeIcon: VscodeThemeIcon,
      SnippetString: VscodeSnippetString,
      TreeItem: VscodeTreeItem,
      Diagnostic: VscodeDiagnostic,
      FileSystemError: VscodeFileSystemError,
      TabInputText,
      TabInputTextDiff,
      TabInputWebview,
      TabInputCustom,
      CompletionItem: VscodeCompletionItem,
      CodeAction: VscodeCodeAction,
      CodeActionKind: VscodeCodeActionKind,
      TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
      StatusBarAlignment: { Left: 1, Right: 2 },
      ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2, Three: 3 },
      EndOfLine: { LF: 1, CRLF: 2 },
      ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
      ExtensionMode: { Production: 1, Development: 2, Test: 3 },
      ExtensionKind: { UI: 1, Workspace: 2 },
      UIKind: { Desktop: 1, Web: 2 },
      ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
      DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
      FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
      FileChangeType: { Changed: 1, Created: 2, Deleted: 3 },
      TextDocumentSaveReason: { Manual: 1, AfterDelay: 2, FocusOut: 3 },
      QuickPickItemKind: { Separator: -1, Default: 0 },
      OverviewRulerLane: { Left: 1, Center: 2, Right: 4, Full: 7 },
      DecorationRangeBehavior: { OpenOpen: 0, ClosedClosed: 1, OpenClosed: 2, ClosedOpen: 3 },
      TextEditorRevealType: { Default: 0, InCenter: 1, InCenterIfOutsideViewport: 2, AtTop: 3 },
      ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
      SymbolKind: { File: 0, Module: 1, Namespace: 2, Package: 3, Class: 4, Method: 5, Property: 6, Field: 7, Constructor: 8, Enum: 9, Interface: 10, Function: 11, Variable: 12 },
      CompletionItemKind: { Text: 0, Method: 1, Function: 2, Constructor: 3, Field: 4, Variable: 5, Class: 6, Interface: 7, Module: 8, Property: 9, Snippet: 14, Keyword: 13 },
      CodeActionTriggerKind: { Invoke: 1, Automatic: 2 },
      workspace: workspaceNs,
      window: windowNs,
      commands: commandsNs,
      languages: languagesNs,
      extensions: extensionsNs,
      env: envNs,
      authentication: {
        getSession: async () => undefined,
        onDidChangeSessions: new VscodeEventEmitter().event,
      },
      tasks: {
        taskExecutions: [] as unknown[],
        registerTaskProvider: () => new VscodeDisposable(),
        fetchTasks: async () => [],
        executeTask: async () => ({ terminate: () => {} }),
        onDidStartTask: new VscodeEventEmitter().event,
        onDidEndTask: new VscodeEventEmitter().event,
        onDidStartTaskProcess: new VscodeEventEmitter().event,
        onDidEndTaskProcess: new VscodeEventEmitter().event,
      },
      debug: {
        activeDebugSession: undefined,
        breakpoints: [] as unknown[],
        startDebugging: async () => false,
        stopDebugging: async () => {},
        registerDebugConfigurationProvider: () => new VscodeDisposable(),
        registerDebugAdapterDescriptorFactory: () => new VscodeDisposable(),
        onDidStartDebugSession: new VscodeEventEmitter().event,
        onDidTerminateDebugSession: new VscodeEventEmitter().event,
        onDidChangeActiveDebugSession: new VscodeEventEmitter().event,
        onDidReceiveDebugSessionCustomEvent: new VscodeEventEmitter().event,
      },
      scm: {
        createSourceControl: (_id: string, _label: string) => ({
          inputBox: { value: '', placeholder: '' },
          dispose: () => {},
        }),
      },
      lm: {
        selectChatModels: async () => [],
      },
    };
    return this.vscodeApiCache;
  }

  private installModuleHook(): void {
    if (this.patchInstalled) return;
    this.patchInstalled = true;
    const host = this;
    const Mod = Module as unknown as {
      _load: (request: string, parent: unknown, isMain: boolean) => unknown;
    };
    const origLoad = Mod._load;
    Mod._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
      if (request === 'vscode') {
        return host.getVscodeApi();
      }
      return origLoad.call(this, request, parent, isMain);
    };
  }

  setWorkspaceContext(ctx: HostWorkspaceContext): void {
    const prevWs = this.contextState.workspace;
    const prevFile = this.contextState.activeFile;
    this.contextState = {
      workspace: ctx.workspace || this.contextState.workspace,
      activeFile: ctx.activeFile,
      openFiles: ctx.openFiles,
      selection: ctx.selection,
    };
    if (ctx.workspace && ctx.workspace !== prevWs) {
      this.onDidChangeWorkspaceFoldersEmitter.fire({ added: [], removed: [] });
    }
    if (ctx.activeFile && ctx.activeFile !== prevFile) {
      const abs = path.resolve(this.getActiveWorkspaceDir(), ctx.activeFile);
      if (fs.existsSync(abs)) {
        this.onDidChangeActiveTextEditorEmitter.fire(this.createTextEditorForPath(abs));
      }
    }
  }

  async activateExtension(extId: string): Promise<ExtensionRuntimeSummary> {
    const existing = this.activeExtensions.get(extId);
    if (existing?.active) {
      return this.getExtensionSummary(extId);
    }
    const inflight = this.activationPromises.get(extId);
    if (inflight) {
      await inflight;
      return this.getExtensionSummary(extId);
    }

    const promise = (async () => {
      let extDir = path.resolve(this.cfg.unpackedRoot, extId);
      if (!fs.existsSync(path.join(extDir, 'package.json')) && this.cfg.ensureUnpacked) {
        const unpacked = await this.cfg.ensureUnpacked(extId);
        if (unpacked) extDir = unpacked;
      }
      const pkgPath = path.join(extDir, 'package.json');
      if (!fs.existsSync(pkgPath)) {
        const rec: ActiveExtRecord = {
          extId,
          extDir,
          packageJson: {},
          active: false,
          activating: false,
          error: 'Extension package is not unpacked on disk yet.',
          subscriptions: [],
          disposables: [],
        };
        this.activeExtensions.set(extId, rec);
        return rec;
      }

      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as Record<string, unknown>;
      const rec: ActiveExtRecord = {
        extId,
        extDir,
        packageJson: pkg,
        active: false,
        activating: true,
        subscriptions: [],
        disposables: [],
      };
      this.activeExtensions.set(extId, rec);

      const mainRel = typeof pkg.main === 'string' && pkg.main.trim() ? pkg.main.trim() : '';
      if (!mainRel) {
        // Declarative extension (themes, snippets, languages) — active immediately
        rec.active = true;
        rec.activating = false;
        rec.activatedAt = Date.now();
        return rec;
      }

      const mainAbs = path.resolve(extDir, mainRel);
      if (!fs.existsSync(mainAbs)) {
        rec.activating = false;
        rec.error = `Entrypoint ${mainRel} was not found inside extension package.`;
        return rec;
      }

      const storageDir = path.join(this.cfg.storageRoot, extId);
      const globalStoragePath = path.join(storageDir, 'global');
      const workspaceStoragePath = path.join(storageDir, 'workspace');
      const logPath = path.join(storageDir, 'logs');
      fs.mkdirSync(globalStoragePath, { recursive: true });
      fs.mkdirSync(workspaceStoragePath, { recursive: true });
      fs.mkdirSync(logPath, { recursive: true });

      const globalState = new MementoStore(path.join(storageDir, 'globalState.json'));
      const workspaceState = new MementoStore(path.join(storageDir, 'workspaceState.json'));
      const secrets = new SecretStore(path.join(storageDir, 'secrets.json'));

      const context = {
        subscriptions: rec.subscriptions,
        extensionPath: extDir,
        extensionUri: VscodeUri.file(extDir),
        globalStoragePath,
        globalStorageUri: VscodeUri.file(globalStoragePath),
        storagePath: workspaceStoragePath,
        storageUri: VscodeUri.file(workspaceStoragePath),
        logPath,
        logUri: VscodeUri.file(logPath),
        globalState,
        workspaceState,
        secrets,
        extensionMode: 1,
        environmentVariableCollection: {
          persistent: true,
          description: '',
          replace: () => {},
          append: () => {},
          prepend: () => {},
          get: () => undefined,
          forEach: () => {},
          delete: () => {},
          clear: () => {},
          getScoped: () => ({}),
        },
        asAbsolutePath: (relPath: string) => path.resolve(extDir, relPath),
        extension: {
          id: extId,
          extensionUri: VscodeUri.file(extDir),
          extensionPath: extDir,
          isActive: true,
          packageJSON: pkg,
          extensionKind: 1,
          exports: undefined,
        },
      };

      const prevExtId = this.currentActivatingExtId;
      this.currentActivatingExtId = extId;
      const req = createRequire(mainAbs);
      const normExtDir = path.resolve(extDir) + path.sep;
      const clearExtRequireCache = () => {
        for (const k of Object.keys(req.cache)) {
          if (k === mainAbs || k.startsWith(normExtDir)) {
            delete req.cache[k];
          }
        }
      };
      try {
        clearExtRequireCache();
        const mod = req(mainAbs) as { activate?: (ctx: unknown) => Promise<unknown> | unknown };
        if (typeof mod?.activate === 'function') {
          rec.exports = await mod.activate(context);
        }
        rec.active = true;
        rec.activating = false;
        rec.activatedAt = Date.now();
        rec.error = undefined;
      } catch (err) {
        rec.activating = false;
        rec.active = false;
        rec.error = err instanceof Error ? err.message : String(err);
        clearExtRequireCache();
        console.error(`[Helium ExtHost] Failed activating ${extId}:`, err);
      } finally {
        this.currentActivatingExtId = prevExtId;
      }
      return rec;
    })();

    this.activationPromises.set(extId, promise);
    try {
      await promise;
    } finally {
      this.activationPromises.delete(extId);
    }
    return this.getExtensionSummary(extId);
  }

  async deactivateExtension(extId: string): Promise<void> {
    const rec = this.activeExtensions.get(extId);
    if (!rec) return;
    for (const sub of rec.subscriptions) {
      try {
        sub?.dispose?.();
      } catch {
        // ignore
      }
    }
    for (const [cmdId, entry] of this.commands) {
      if (entry.extId === extId) this.commands.delete(cmdId);
    }
    for (const [viewId, entry] of this.webviewProviders) {
      if (entry.extId === extId) this.webviewProviders.delete(viewId);
    }
    for (const [viewId, view] of this.webviewViews) {
      if (view.extId === extId) this.webviewViews.delete(viewId);
    }
    for (const [panelId, panel] of this.webviewPanels) {
      if (panel.extId === extId) this.webviewPanels.delete(panelId);
    }
    this.formattingProviders = this.formattingProviders.filter((p) => p.extId !== extId);
    this.activeExtensions.delete(extId);
  }

  async resolveWebviewView(extId: string, viewId: string): Promise<{ html: string; title?: string; error?: string }> {
    const summary = await this.activateExtension(extId);
    if (summary.error && !this.webviewProviders.has(viewId)) {
      return { html: '', error: summary.error };
    }
    const existingView = this.webviewViews.get(viewId);
    if (existingView && existingView.html) {
      existingView.visible = true;
      existingView.viewObj.visible = true;
      existingView.visibilityEmitter.fire();
      return { html: existingView.html, title: existingView.title };
    }

    const reg = this.webviewProviders.get(viewId);
    if (!reg) {
      // Fallback: check if this extension registered any view provider at all
      const alt = Array.from(this.webviewProviders.entries()).find(([, v]) => v.extId === extId);
      if (!alt) {
        return {
          html: '',
          error: summary.error || `Extension "${extId}" did not register WebviewViewProvider "${viewId}".`,
        };
      }
      return this.resolveWebviewView(extId, alt[0]);
    }

    const disposeEmitter = new VscodeEventEmitter<void>();
    const visibilityEmitter = new VscodeEventEmitter<void>();
    const facade = this.createWebviewFacade(extId, 'view', viewId, (html) => {
      const inst = this.webviewViews.get(viewId);
      if (inst) inst.html = html;
      this.cfg.broadcastEvent({ type: 'ext:webview-html', extId, targetKind: 'view', targetId: viewId });
    });

    const viewObj = {
      viewType: viewId,
      webview: facade.webviewObj,
      visible: true,
      title: undefined as string | undefined,
      description: undefined as string | undefined,
      badge: undefined as { tooltip: string; value: number } | undefined,
      onDidDispose: disposeEmitter.event,
      onDidChangeVisibility: visibilityEmitter.event,
      show: () => {
        const inst = this.webviewViews.get(viewId);
        if (inst) {
          inst.visible = true;
          inst.visibilityEmitter.fire();
        }
      },
    };

    const inst: WebviewViewInstance = {
      extId,
      viewId,
      html: '',
      visible: true,
      messageQueue: facade.messageQueue,
      drainAfterSeq: facade.drainAfterSeq,
      subscribe: facade.subscribe,
      receiveEmitter: facade.receiveEmitter,
      disposeEmitter,
      visibilityEmitter,
      webviewObj: facade.webviewObj,
      viewObj,
    };
    this.webviewViews.set(viewId, inst);

    const prevExt = this.currentActivatingExtId;
    this.currentActivatingExtId = extId;
    try {
      await reg.provider.resolveWebviewView(viewObj, { state: undefined }, NoneCancellationToken);
    } catch (err) {
      return { html: '', error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.currentActivatingExtId = prevExt;
    }

    return { html: inst.html || viewObj.webview.html, title: viewObj.title };
  }

  getWebviewHtml(extId: string, targetKind: 'view' | 'panel', targetId: string): string {
    if (targetKind === 'panel') {
      return this.webviewPanels.get(targetId)?.html || '';
    }
    const direct = this.webviewViews.get(targetId);
    if (direct && direct.extId === extId) return direct.html;
    for (const v of this.webviewViews.values()) {
      if (v.extId === extId && v.html) return v.html;
    }
    return '';
  }

  private resolveWebviewTarget(extId: string, targetKind: 'view' | 'panel', targetId: string) {
    if (targetKind === 'panel') {
      return this.webviewPanels.get(targetId) || null;
    }
    let view = this.webviewViews.get(targetId);
    if (!view || view.extId !== extId) {
      view = Array.from(this.webviewViews.values()).find((v) => v.extId === extId);
    }
    return view || null;
  }

  subscribeWebviewEvents(
    extId: string,
    targetKind: 'view' | 'panel',
    targetId: string,
    listener: (item: WebviewSequencedMessage) => void,
    afterSeq = 0
  ): () => void {
    const target = this.resolveWebviewTarget(extId, targetKind, targetId);
    if (!target) return () => {};
    return target.subscribe(listener, afterSeq);
  }

  async postMessageFromWebview(
    extId: string,
    targetKind: 'view' | 'panel',
    targetId: string,
    message: unknown,
    afterSeq = 0
  ): Promise<{ ok: boolean; messages: WebviewSequencedMessage[] }> {
    const target = this.resolveWebviewTarget(extId, targetKind, targetId);
    if (!target) return { ok: false, messages: [] };
    const existingCount = target.drainAfterSeq(afterSeq).length;
    await new Promise<void>((resolve) => {
      let settled = false;
      let batchTimer: ReturnType<typeof setTimeout> | null = null;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(maxTimer);
        if (batchTimer) clearTimeout(batchTimer);
        unsub();
        resolve();
      };
      const maxTimer = setTimeout(done, 180);
      const unsub = target.subscribe((item) => {
        if (item.seq > afterSeq && !batchTimer) {
          batchTimer = setTimeout(done, 25);
        }
      }, afterSeq);
      target.receiveEmitter.fire(message);
      if (existingCount > 0 || target.drainAfterSeq(afterSeq).length > 0) {
        if (!batchTimer) batchTimer = setTimeout(done, 25);
      }
    });
    return { ok: true, messages: target.drainAfterSeq(afterSeq) };
  }

  drainPendingWebviewMessages(extId: string, targetKind: 'view' | 'panel', targetId: string, afterSeq = 0): WebviewSequencedMessage[] {
    const target = this.resolveWebviewTarget(extId, targetKind, targetId);
    if (!target) return [];
    return target.drainAfterSeq(afterSeq);
  }

  async executeCommand(extId: string | undefined, command: string, args: unknown[] = []): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    if (extId) {
      await this.activateExtension(extId);
    }
    try {
      const vs = this.getVscodeApi() as {
        commands: { executeCommand: (c: string, ...a: unknown[]) => Promise<unknown> };
      };
      const result = await vs.commands.executeCommand(command, ...args);
      return { ok: true, result };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async formatDocument(relPath: string, content: string): Promise<{ formatted: boolean; content: string; providerExtId?: string }> {
    if (this.formattingProviders.length === 0) {
      return { formatted: false, content };
    }
    const abs = path.resolve(this.getActiveWorkspaceDir(), relPath);
    const doc = makeTextDocument({
      uri: VscodeUri.file(abs),
      fileName: abs,
      languageId: detectLanguageId(abs),
      version: 1,
      isDirty: true,
      isUntitled: false,
      eol: 1,
      content,
      isClosed: false,
    });
    for (const entry of this.formattingProviders) {
      try {
        const edits = (await entry.provider.provideDocumentFormattingEdits(
          doc,
          { tabSize: 2, insertSpaces: true },
          NoneCancellationToken
        )) as VscodeTextEdit[] | undefined;
        if (Array.isArray(edits) && edits.length > 0) {
          return {
            formatted: true,
            content: applyTextEditsToString(content, edits),
            providerExtId: entry.extId,
          };
        }
      } catch {
        // try next registered formatter
      }
    }
    return { formatted: false, content };
  }

  getExtensionSummary(extId: string): ExtensionRuntimeSummary {
    const rec = this.activeExtensions.get(extId);
    const cmds = Array.from(this.commands.entries())
      .filter(([, v]) => v.extId === extId)
      .map(([k]) => k);
    const views: RegisteredViewMeta[] = Array.from(this.webviewProviders.entries())
      .filter(([, v]) => v.extId === extId)
      .map(([viewId]) => {
        const inst = this.webviewViews.get(viewId);
        return {
          extId,
          viewId,
          resolved: Boolean(inst),
          visible: Boolean(inst?.visible),
          hasHtml: Boolean(inst?.html),
          title: inst?.title,
        };
      });
    const panels: RegisteredPanelMeta[] = Array.from(this.webviewPanels.values())
      .filter((p) => p.extId === extId)
      .map((p) => ({
        extId,
        panelId: p.panelId,
        viewType: p.viewType,
        title: p.title,
        visible: p.visible,
      }));
    return {
      extId,
      active: Boolean(rec?.active),
      activating: Boolean(rec?.activating),
      error: rec?.error,
      activatedAt: rec?.activatedAt,
      commands: cmds,
      views,
      panels,
      hasFormatter: this.formattingProviders.some((p) => p.extId === extId),
    };
  }

  getAllRuntimeSummaries(): ExtensionRuntimeSummary[] {
    return Array.from(this.activeExtensions.keys()).map((id) => this.getExtensionSummary(id));
  }
}

export function injectWebviewBridgeHtml(
  rawHtml: string,
  extId: string,
  targetKind: 'view' | 'panel',
  targetId: string,
  themeCssVars: Record<string, string>,
  baseHref?: string
): string {
  const varsCss = Object.entries(themeCssVars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n    ');

  const styleBlock = `<style id="helium-vscode-theme-vars">
  :root, body {
    ${varsCss}
    background-color: var(--vscode-sideBar-background, var(--vscode-editor-background, #181818));
    color: var(--vscode-foreground, #cccccc);
    font-family: var(--vscode-font-family, "Segoe UI", system-ui, sans-serif);
    margin: 0;
  }
  html, body, #root { height: 100%; width: 100%; }
</style>`;

  const baseTag = baseHref && !/<base\b/i.test(rawHtml)
    ? `<base href="${baseHref.replace(/"/g, '&quot;')}">\n`
    : '';

  // Strip extension's internal vscode-webview:// CSP meta tag so our hosted iframe bridge, SSE stream, modules, styles, and workers run cleanly
  let out = rawHtml.replace(
    /<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/gi,
    ''
  );

  const inlineScript = buildWebviewBridgeScript(extId, targetKind, targetId).replace(/<\/script/gi, '<\\/script');
  const bridgeTag = `<script id="helium-vscode-bridge">\n${inlineScript}\n</script>`;

  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1>\n${baseTag}${styleBlock}\n${bridgeTag}`);
  } else {
    out = `${baseTag}${styleBlock}\n${bridgeTag}\n${out}`;
  }
  return out;
}

export function buildWebviewBridgeScript(extId: string, targetKind: 'view' | 'panel', targetId: string): string {
  return `(function () {
  var state = {};
  var lastSeq = 0;
  var eventSource = null;
  var extId = ${JSON.stringify(extId)};
  var targetKind = ${JSON.stringify(targetKind)};
  var targetId = ${JSON.stringify(targetId)};
  var baseUrl = '/api/extensions/runtime/' + encodeURIComponent(extId);
  var queryBase = 'targetKind=' + encodeURIComponent(targetKind) + '&targetId=' + encodeURIComponent(targetId);
  var diag = (window.__heliumBridgeDiag = {
    bridgeLoaded: true,
    acquireCalled: false,
    sent: 0,
    received: 0,
    sseState: 'init',
    lastError: null,
    rootHeight: 0,
    rootTextLen: 0,
    uiCount: 0,
    painted: false
  });
  var reportedDiagKey = '';

  try {
    var saved = sessionStorage.getItem(${JSON.stringify(`helium-wv-state:${extId}:${targetId}`)});
    if (saved) state = JSON.parse(saved);
  } catch (e) {}

  function measureDom() {
    try {
      var root = document.getElementById('root') || document.body;
      if (!root) return;
      var rect = root.getBoundingClientRect();
      var txt = (root.innerText || '').trim();
      var ui = root.querySelectorAll('svg,button,input,textarea,vscode-button,h1,h2,h3,p,a').length;
      diag.rootHeight = Math.round(rect.height || 0);
      diag.rootTextLen = txt.length;
      diag.uiCount = ui;
      diag.painted = rect.height > 12 && (txt.length > 0 || ui > 0);
    } catch (e) {}
  }

  function pushDiag(force) {
    measureDom();
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ __heliumWebviewDiag: true, extId: extId, targetKind: targetKind, targetId: targetId, diag: Object.assign({}, diag) }, '*');
      }
    } catch (e) {}
    var key = [diag.acquireCalled, diag.sent, diag.received, diag.sseState, diag.painted, diag.lastError].join('|');
    if (!force && key === reportedDiagKey) return;
    reportedDiagKey = key;
    try {
      fetch(baseUrl + '/diag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetKind: targetKind, targetId: targetId, diag: diag })
      }).catch(function () {});
    } catch (e) {}
  }

  function applyThemeBodyAttrs() {
    if (document.body) {
      document.body.classList.add('vscode-dark');
      document.body.setAttribute('data-vscode-theme-kind', 'vscode-dark');
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyThemeBodyAttrs);
  } else {
    applyThemeBodyAttrs();
  }

  function deliverEnvelope(item) {
    if (item && typeof item.seq === 'number') {
      if (item.seq <= lastSeq) return;
      lastSeq = item.seq;
      replayHostMessage(item.message);
    } else if (item !== undefined) {
      replayHostMessage(item);
    }
  }

  function replayHostMessage(payload) {
    diag.received += 1;
    try {
      window.dispatchEvent(new MessageEvent('message', { data: payload }));
    } catch (e) {}
    setTimeout(function () { pushDiag(false); }, 120);
  }

  function deliverList(list) {
    if (!Array.isArray(list)) return;
    for (var i = 0; i < list.length; i++) {
      deliverEnvelope(list[i]);
    }
  }

  function drainPending() {
    fetch(baseUrl + '/drain?' + queryBase + '&afterSeq=' + lastSeq)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && Array.isArray(data.messages)) {
          deliverList(data.messages);
        }
      })
      .catch(function (err) {
        if (!diag.lastError) diag.lastError = String(err && err.message || err || 'drain failed');
      });
  }

  function connectSse() {
    if (typeof EventSource === 'undefined') {
      diag.sseState = 'unsupported';
      return;
    }
    try {
      if (eventSource) eventSource.close();
      eventSource = new EventSource(baseUrl + '/events?' + queryBase + '&afterSeq=' + lastSeq);
      eventSource.onopen = function () {
        diag.sseState = 'open';
        pushDiag(false);
      };
      eventSource.onmessage = function (ev) {
        diag.sseState = 'open';
        try {
          var parsed = JSON.parse(ev.data);
          deliverEnvelope(parsed);
        } catch (e) {}
      };
      eventSource.onerror = function () {
        diag.sseState = 'error';
        setTimeout(drainPending, 200);
      };
    } catch (e) {
      diag.sseState = 'failed';
    }
  }

  connectSse();
  var pollTicks = 0;
  setInterval(function () {
    pollTicks += 1;
    // Poll aggressively while waiting for initial messages or when SSE is not open; keep gentle safety drain even if proxy buffers SSE
    if (diag.received === 0 || !eventSource || eventSource.readyState !== 1 || pollTicks % 4 === 0) {
      drainPending();
    }
  }, 600);

  setTimeout(function () { pushDiag(true); }, 1500);
  setTimeout(function () { pushDiag(true); }, 4000);
  setTimeout(function () { pushDiag(true); }, 8000);

  var origConsoleError = console.error;
  console.error = function () {
    try {
      var msg = Array.prototype.slice.call(arguments).map(function (a) {
        return a && a.stack ? a.stack : a && a.message ? a.message : String(a);
      }).join(' ');
      if (msg && !diag.lastError) {
        diag.lastError = msg.slice(0, 320);
        pushDiag(true);
      }
    } catch (e) {}
    return origConsoleError.apply(console, arguments);
  };

  var origConsoleWarn = console.warn;
  console.warn = function () {
    try {
      var msg = Array.prototype.slice.call(arguments).map(function (a) {
        return a && a.message ? a.message : String(a);
      }).join(' ');
      if (msg && /ErrorBoundary|INVALID_FALLBACK|Failed to/i.test(msg) && !diag.lastError) {
        diag.lastError = msg.slice(0, 320);
        pushDiag(true);
      }
    } catch (e) {}
    return origConsoleWarn.apply(console, arguments);
  };

  window.addEventListener('error', function (ev) {
    var target = ev && ev.target;
    if (target && target !== window && (target.tagName === 'SCRIPT' || target.tagName === 'LINK')) {
      var src = target.src || target.href || target.tagName;
      diag.lastError = 'Failed to load extension asset: ' + src;
      pushDiag(true);
      return;
    }
    var msg = (ev && (ev.error && (ev.error.stack || ev.error.message) || ev.message)) || 'Unknown script error';
    diag.lastError = String(msg).slice(0, 320);
    pushDiag(true);
  }, true);

  window.addEventListener('unhandledrejection', function (ev) {
    var reason = ev && ev.reason;
    var msg = reason && (reason.stack || reason.message) ? (reason.stack || reason.message) : String(reason || 'Unhandled promise rejection');
    if (!diag.lastError) {
      diag.lastError = String(msg).slice(0, 320);
      pushDiag(true);
    }
  });

  var vscodeApiSingleton = null;
  window.acquireVsCodeApi = function () {
    diag.acquireCalled = true;
    if (vscodeApiSingleton) return vscodeApiSingleton;
    setTimeout(drainPending, 0);
    pushDiag(false);
    vscodeApiSingleton = {
      postMessage: function (message) {
        diag.sent += 1;
        fetch(baseUrl + '/message', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetKind: targetKind,
            targetId: targetId,
            afterSeq: lastSeq,
            message: message
          })
        })
          .then(function (r) {
            if (!r.ok) {
              diag.lastError = 'POST /message HTTP ' + r.status;
              pushDiag(true);
              return null;
            }
            return r.json();
          })
          .then(function (data) {
            if (data && Array.isArray(data.messages)) {
              deliverList(data.messages);
            }
            setTimeout(drainPending, 140);
          })
          .catch(function (err) {
            diag.lastError = String(err && err.message || err || 'postMessage fetch error');
            pushDiag(true);
          });
      },
      getState: function () { return state; },
      setState: function (nextState) {
        state = nextState;
        try {
          sessionStorage.setItem(${JSON.stringify(`helium-wv-state:${extId}:${targetId}`)}, JSON.stringify(nextState));
        } catch (e) {}
        return nextState;
      }
    };
    return vscodeApiSingleton;
  };

  document.addEventListener('click', function (ev) {
    try {
      var target = ev.target;
      while (target && target !== document && target.tagName !== 'A') {
        target = target.parentElement;
      }
      if (!target || target.tagName !== 'A') return;
      var href = target.getAttribute('href');
      if (!href || href.charAt(0) === '#') return;
      if (/^(https?:|mailto:)/i.test(href)) {
        ev.preventDefault();
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ __heliumOpenExternal: true, url: href }, '*');
        }
      }
    } catch (e) {}
  }, true);

  window.addEventListener('message', function (ev) {
    if (ev.data && ev.data.__heliumHostEnvelope === true) {
      ev.stopImmediatePropagation();
      if (typeof ev.data.seq === 'number') {
        deliverEnvelope({ seq: ev.data.seq, message: ev.data.payload });
      } else {
        replayHostMessage(ev.data.payload);
      }
    }
  }, true);
})();`;
}

export async function runSafeCommandInDir(cmd: string, cwd: string) {
  return execFileAsync(cmd, { cwd });
}
