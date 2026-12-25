/**
 * Ready-to-export VS Code extension kit ("editors/vscode/") and docs/helium.md
 * matching the Cyrin OS repository layout and reverie-pack CLI commands.
 */

export interface ExtensionFile {
  path: string;
  description: string;
  content: string;
}

export function getVscodeExtensionFiles(): ExtensionFile[] {
  return [
    {
      path: '.github/workflows/release.yml',
      description: 'Publishes GitHub Releases automatically whenever you push a v*.*.* tag',
      content: `name: Release Helium

on:
  push:
    tags:
      - 'v*.*.*'

permissions:
  contents: write

jobs:
  release:
    strategy:
      matrix:
        os: [windows-latest, macos-latest, ubuntu-latest]
    runs-on: \${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm run build
      - name: Build & publish desktop installer
        env:
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
        run: npx electron-builder --publish always
`,
    },
    {
      path: 'electron/package.json',
      description: 'Standalone Electron desktop app manifest with auto-updater and GitHub Releases publishing',
      content: JSON.stringify(
        {
          name: 'helium-desktop',
          productName: 'Helium',
          version: '1.0.0',
          main: 'main.js',
          scripts: {
            start: 'electron .',
            dist: 'electron-builder --publish always',
          },
          build: {
            appId: 'com.nauseaintended.helium',
            productName: 'Helium',
            publish: [
              {
                provider: 'github',
                owner: 'nausea-intended',
                repo: 'helium',
                releaseType: 'release',
              },
            ],
            win: { target: 'nsis' },
            mac: { target: 'dmg' },
            linux: { target: 'AppImage' },
          },
          dependencies: {
            'electron-updater': '^6.3.9',
          },
          devDependencies: {
            electron: '^33.0.0',
            'electron-builder': '^25.1.8',
          },
        },
        null,
        2
      ),
    },
    {
      path: 'electron/main.js',
      description: 'Native Electron window shell with electron-updater checking GitHub Releases automatically',
      content: `const { app, BrowserWindow } = require('electron');
const { autoUpdater } = require('electron-updater');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: 'Helium',
    backgroundColor: '#181818',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#181818',
      symbolColor: '#cccccc',
      height: 35,
    },
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const url = process.env.HELIUM_URL || 'http://localhost:3000';
  win.loadURL(url);

  if (app.isPackaged) {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
`,
    },
    {
      path: 'editors/vscode/package.json',
      description: 'Extension manifest with Helium commands, languages, snippets, and task provider',
      content: JSON.stringify(
        {
          name: 'helium',
          displayName: 'Helium — Cyrin OS',
          description: 'Build, pack, verify, and convert assets for Cyrin OS without leaving VS Code.',
          version: '0.1.0',
          publisher: 'cyrin-os',
          engines: { vscode: '^1.85.0' },
          categories: ['Programming Languages', 'Other'],
          activationEvents: ['onLanguage:rvsl', 'onLanguage:rvcf', 'onLanguage:rvsp', 'workspaceContains:manifest.json'],
          main: './out/extension.js',
          contributes: {
            languages: [
              { id: 'rvsl', aliases: ['Cyrin Layout', 'rvsl'], extensions: ['.swl', '.rvsl'] },
              { id: 'rvcf', aliases: ['Cyrin Config', 'rvcf'], extensions: ['.cfg', '.rvcf'] },
              { id: 'rvsp', aliases: ['Cyrin Script', 'rvsp'], extensions: ['.cmd', '.rvsp'] },
              { id: 'erf-json', aliases: ['Cyrin ERF Spec'], filenames: ['app.json'], filenamePatterns: ['*.erf.json'], extensions: ['.erf.json'] },
            ],
            commands: [
              { command: 'helium.newApp', title: 'Helium: New App' },
              { command: 'helium.buildErf', title: 'Helium: Build .erf' },
              { command: 'helium.packIrf', title: 'Helium: Pack .irf' },
              { command: 'helium.verify', title: 'Helium: Verify' },
              { command: 'helium.installDataImage', title: 'Helium: Install to Data Image' },
              { command: 'helium.convertIco', title: 'Helium: Convert Image to Icon (.ico)' },
              { command: 'helium.convertWpd', title: 'Helium: Convert Image to Wallpaper (.wpd)' },
              { command: 'helium.convertPng', title: 'Helium: Convert Image to PNG' },
              { command: 'helium.openSdkDocs', title: 'Helium: Open SDK Docs' },
              { command: 'helium.insertSnippet', title: 'Helium: Insert SDK Snippet' },
            ],
            snippets: [
              { language: 'rust', path: './snippets/cyrin.json' },
              { language: 'json', path: './snippets/cyrin.json' },
            ],
            taskDefinitions: [
              { type: 'helium', properties: { action: { type: 'string', enum: ['build', 'pack', 'verify'] } } },
            ],
            configuration: {
              title: 'Helium',
              properties: {
                'helium.reveriePackPath': { type: 'string', default: 'reverie-pack', description: 'Path to reverie-pack CLI binary' },
                'helium.dataImagePath': { type: 'string', default: 'build/reverie-data.img', description: 'Path to Cyrin OS data image' },
                'helium.iconSizes': { type: 'string', default: '16,24,32,48,64,128,256', description: 'Default multi-size ICO frame list' },
              },
            },
          },
          scripts: {
            compile: 'tsc -p ./',
          },
          devDependencies: {
            '@types/node': '^20.0.0',
            '@types/vscode': '^1.85.0',
            typescript: '^5.5.0',
          },
        },
        null,
        2
      ),
    },
    {
      path: 'editors/vscode/src/extension.ts',
      description: 'TypeScript extension entry wiring all Helium commands, status bar, and diagnostics',
      content: `import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';

let outputChannel: vscode.OutputChannel;
let statusBar: vscode.StatusBarItem;
let diagnostics: vscode.DiagnosticCollection;

function getPackCmd(): string {
  return vscode.workspace.getConfiguration('helium').get<string>('reveriePackPath', 'reverie-pack');
}

function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function runCli(args: string[], cwd: string, label: string): Promise<boolean> {
  return new Promise((resolve) => {
    outputChannel.show(true);
    outputChannel.appendLine(\`> \${getPackCmd()} \${args.join(' ')}\`);
    statusBar.text = \`$(sync~spin) Helium: \${label}\`;

    cp.execFile(getPackCmd(), args, { cwd }, (err, stdout, stderr) => {
      if (stdout) outputChannel.append(stdout);
      if (stderr) outputChannel.append(stderr);
      if (err) {
        statusBar.text = \`$(error) Helium: \${label} failed\`;
        vscode.window.showErrorMessage(\`Helium \${label} failed: \${stderr || err.message}\`);
        resolve(false);
      } else {
        statusBar.text = \`$(check) Helium: \${label} ok\`;
        resolve(true);
      }
    });
  });
}

export function activate(context: vscode.ExtensionContext): void {
  outputChannel = vscode.window.createOutputChannel('Helium');
  diagnostics = vscode.languages.createDiagnosticCollection('helium');
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.text = '$(package) Helium: ready';
  statusBar.command = 'helium.buildErf';
  statusBar.show();

  const register = (id: string, fn: (...args: unknown[]) => unknown) =>
    context.subscriptions.push(vscode.commands.registerCommand(id, fn));

  register('helium.newApp', async () => {
    const cwd = getWorkspaceRoot();
    if (!cwd) return vscode.window.showErrorMessage('Open a folder first.');
    const template = await vscode.window.showQuickPick(['basic', 'canvas', 'browser'], {
      placeHolder: 'Choose a Cyrin OS app template',
    });
    if (!template) return;
    const name = await vscode.window.showInputBox({ prompt: 'App package name (lowercase a-z0-9-_)' });
    if (!name) return;
    await runCli(['new', name, '--template', template], cwd, 'New App');
  });

  register('helium.buildErf', async () => {
    const cwd = getWorkspaceRoot();
    if (!cwd) return;
    await runCli(['build', '--app', cwd, '--out', path.join(cwd, 'app.erf')], cwd, 'Build .erf');
  });

  register('helium.packIrf', async () => {
    const cwd = getWorkspaceRoot();
    if (!cwd) return;
    await runCli(['pack', '--app', cwd, '--out', path.join(cwd, 'app.irf')], cwd, 'Pack .irf');
  });

  register('helium.verify', async () => {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { 'Cyrin Packages': ['erf', 'irf', 'wpd', 'res'] },
    });
    if (!picked?.[0]) return;
    const file = picked[0].fsPath;
    await runCli(['verify', file], path.dirname(file), 'Verify');
  });

  register('helium.installDataImage', async () => {
    const cwd = getWorkspaceRoot();
    if (!cwd) return;
    const img = vscode.workspace.getConfiguration('helium').get<string>('dataImagePath', 'build/reverie-data.img');
    await runCli(['pack', '--app', cwd, '--inject', \`/packages/\${path.basename(cwd)}.irf\`, '--image', img], cwd, 'Install');
  });

  register('helium.convertIco', async () => {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { Images: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'ico'] },
    });
    if (!picked?.[0]) return;
    const input = picked[0].fsPath;
    const out = input.replace(/\\.[^.]+$/, '.ico');
    const sizes = vscode.workspace.getConfiguration('helium').get<string>('iconSizes', '16,24,32,48,64,128,256');
    await runCli(['convert', input, '--to', 'ico', '--sizes', sizes, '--out', out], path.dirname(input), 'Convert .ico');
  });

  register('helium.convertWpd', async () => {
    const picked = await vscode.window.showOpenDialog({ canSelectMany: false });
    if (!picked?.[0]) return;
    const input = picked[0].fsPath;
    const out = input.replace(/\\.[^.]+$/, '.wpd');
    await runCli(['convert', input, '--to', 'wpd', '--out', out], path.dirname(input), 'Convert .wpd');
  });

  register('helium.convertPng', async () => {
    const picked = await vscode.window.showOpenDialog({ canSelectMany: false });
    if (!picked?.[0]) return;
    const input = picked[0].fsPath;
    const out = input.replace(/\\.[^.]+$/, '.clean.png');
    await runCli(['convert', input, '--to', 'png', '--max-width', '1920', '--out', out], path.dirname(input), 'Convert .png');
  });

  register('helium.openSdkDocs', async () => {
    const cwd = getWorkspaceRoot();
    if (!cwd) return;
    const doc = await vscode.workspace.openTextDocument(path.join(cwd, 'docs', 'sdk.md'));
    await vscode.window.showTextDocument(doc);
  });

  register('helium.insertSnippet', async () => {
    await vscode.commands.executeCommand('editor.action.insertSnippet');
  });

  context.subscriptions.push(outputChannel, diagnostics, statusBar);
}

export function deactivate(): void {
  outputChannel?.dispose();
  diagnostics?.dispose();
  statusBar?.dispose();
}
`,
    },
    {
      path: 'editors/vscode/snippets/cyrin.json',
      description: 'VS Code snippets for reverie-sdk 3.0.0 and Cyrin manifest/app specs',
      content: JSON.stringify(
        {
          'Cyrin Canvas Window': {
            prefix: 'cyrin-canvas',
            body: [
              'use reverie_sdk::{Canvas, FontFamily, Theme, Window};',
              '',
              'let theme = Theme::default();',
              'let win = Window::new("${1:app}", ${2:640}, ${3:420});',
              'let mut canvas = Canvas::new(win.width(), win.height());',
              'canvas.vertical_gradient(0, 0, win.width(), win.height(), theme.bg_top, theme.bg_bottom);',
              'canvas.draw_text(24, 24, "${1:app}", FontFamily::Title, theme.text_primary);',
            ],
            description: 'Scaffold a Cyrin OS reverie-sdk 3.0.0 Canvas window',
          },
          'Cyrin NetClient Request': {
            prefix: 'cyrin-net',
            body: [
              'use reverie_sdk::net::{NetClient, Request};',
              '',
              'let client = NetClient::new();',
              'let req = Request::get("${1:https://example.org/}");',
              'let resp = client.send(&req)?;',
            ],
            description: 'Send a request using reverie_sdk::net::NetClient',
          },
          'Cyrin App Manifest': {
            prefix: 'cyrin-manifest',
            body: [
              '{',
              '  "name": "${1:my-app}",',
              '  "version": 1,',
              '  "permissions": ["${2:system_notify}"],',
              '  "files": [',
              '    { "path": "app.erf", "source": "app.erf" }',
              '  ]',
              '}',
            ],
            description: 'Create a valid Cyrin OS manifest.json for .irf packaging',
          },
        },
        null,
        2
      ),
    },
    {
      path: 'editors/vscode/README.md',
      description: 'Getting started guide for the Helium VS Code extension',
      content: `# Helium — Cyrin OS Extension for VS Code

Build, pack, verify, and convert assets for Cyrin OS without leaving VS Code.

## Getting started

1. \`cd editors/vscode && npm install && npm run compile\`
2. Press **F5** in VS Code to launch an Extension Development Host.
3. Open a Cyrin app folder or run **Helium: New App** from the Command Palette.
4. Run **Helium: Build .erf**, **Helium: Pack .irf**, and **Helium: Verify**.

## Requirements

- \`reverie-pack\` on your \`PATH\` (or set \`helium.reveriePackPath\`).
- Rust GNU toolchain for host tests: \`cargo +stable-x86_64-pc-windows-gnu test -p reverie-pack\`.
`,
    },
    {
      path: 'docs/helium.md',
      description: 'User documentation covering extension setup, commands, image conversion, and VM limits',
      content: `# Helium — Cyrin OS Developer Guide

Helium is the developer workbench for Cyrin OS. It pairs a VS Code extension
(\`editors/vscode/\`) with the \`reverie-pack\` host CLI so every build, pack,
verification, and image conversion shares one deterministic engine.

## Core Commands

- \`reverie-pack new <name> [--template basic|canvas|browser]\`
- \`reverie-pack build [--app <dir>] [--out <file.erf>]\`
- \`reverie-pack pack [--app <dir>] [--out <file.irf>]\`
- \`reverie-pack verify <file>\`
- \`reverie-pack convert <image> --to ico [--sizes 16,24,32,48,64,128,256] [--out out.ico]\`
- \`reverie-pack convert <image> --to wpd [--out out.wpd]\`
- \`reverie-pack convert <image> --to png [--max-width 1920] [--out out.png]\`
- \`reverie-pack convert <audio.wav> --to res [--codec ima|pcm16] [--out out.res]\`

## Binary Formats

Every Cyrin OS binary begins with the 24-byte little-endian \`ReverieHeader\`:

\`magic[4] | version u16 (= 1) | flags u16 | payload_len u64 | crc32 u32 | reserved u32 (= 0)\`

CRC-32 is computed over the payload bytes only.

## VM Boundaries

\`.erf\` executables run on the sandboxed 13-opcode stack machine in
\`reverie-loader/src/vm.rs\` with a 100,000-step limit. Native GUI binaries
(\`flags\` bit 0) are currently denied at run time.
`,
    },
  ];
}
