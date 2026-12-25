/**
 * Helium Desktop Wrapper (Electron)
 *
 * Launches the bundled Helium server locally on 127.0.0.1 (no manual terminal needed),
 * opens Helium in a native desktop window, optionally starts the Discord Rich Presence bridge,
 * and checks GitHub Releases (nausea-intended/helium) for real in-app updates via electron-updater.
 */
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

const DEFAULT_DISCORD_CLIENT_ID = '1585988548509835458';
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || DEFAULT_DISCORD_CLIENT_ID;
const DEFAULT_OWNER = 'nausea-intended';
const DEFAULT_REPO = 'helium';

let mainWindow = null;
let serverProcess = null;
let bridgeProcess = null;
let activeUrl = process.env.HELIUM_URL || '';
let activeRepo = `${DEFAULT_OWNER}/${DEFAULT_REPO}`;

let updateState = {
  supported: Boolean(autoUpdater && app.isPackaged),
  isPackaged: Boolean(app.isPackaged),
  status: 'idle', // idle | checking | available | not-available | downloading | downloaded | error
  currentVersion: app.getVersion(),
  availableVersion: null,
  releaseNotes: null,
  percent: 0,
  bytesPerSecond: 0,
  transferred: 0,
  total: 0,
  error: null,
  repo: activeRepo,
};

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function parseOwnerRepo(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^(www\.)?github\.com\//i, '')
    .replace(/\/(releases|tags|tree|blob)(\/.*)?$/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) return null;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return null;
  return { owner, repo, slug: `${owner}/${repo}` };
}

function broadcastUpdateState(patch) {
  updateState = { ...updateState, ...patch, currentVersion: app.getVersion(), repo: activeRepo };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('helium:update-state', updateState);
  }
  return updateState;
}

function configureUpdater(repoSlug) {
  if (!autoUpdater) return;
  const parsed = parseOwnerRepo(repoSlug) || {
    owner: DEFAULT_OWNER,
    repo: DEFAULT_REPO,
    slug: `${DEFAULT_OWNER}/${DEFAULT_REPO}`,
  };
  activeRepo = parsed.slug;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: parsed.owner,
    repo: parsed.repo,
  });
}

function setupAutoUpdaterEvents() {
  if (!autoUpdater) return;
  configureUpdater(activeRepo);

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdateState({ status: 'checking', error: null });
  });

  autoUpdater.on('update-available', (info) => {
    broadcastUpdateState({
      status: 'available',
      availableVersion: info?.version || null,
      releaseNotes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : null,
      percent: 0,
      error: null,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    broadcastUpdateState({
      status: 'not-available',
      availableVersion: info?.version || null,
      percent: 0,
      error: null,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcastUpdateState({
      status: 'downloading',
      percent: Math.round(Number(progress?.percent || 0) * 10) / 10,
      bytesPerSecond: Number(progress?.bytesPerSecond || 0),
      transferred: Number(progress?.transferred || 0),
      total: Number(progress?.total || 0),
      error: null,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    broadcastUpdateState({
      status: 'downloaded',
      availableVersion: info?.version || updateState.availableVersion,
      percent: 100,
      error: null,
    });
  });

  autoUpdater.on('error', (err) => {
    broadcastUpdateState({
      status: 'error',
      error: err?.message || 'Auto-update check failed.',
    });
  });
}

function resolveResourcePath(...parts) {
  const packagedCandidate = path.join(process.resourcesPath || '', ...parts);
  if (app.isPackaged && fs.existsSync(packagedCandidate)) return packagedCandidate;
  const stagedCandidate = path.join(__dirname, 'resources', ...parts);
  if (fs.existsSync(stagedCandidate)) return stagedCandidate;
  return path.resolve(__dirname, '..', ...parts);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function waitForHealth(baseUrl, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  const healthUrl = `${baseUrl.replace(/\/+$/, '')}/api/health`;
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(healthUrl, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
          resolve();
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() >= deadline) {
        reject(new Error(`Helium local server did not respond at ${healthUrl} in time.`));
        return;
      }
      setTimeout(tick, 200);
    };
    tick();
  });
}

async function ensureServerRunning() {
  if (process.env.HELIUM_URL) {
    activeUrl = process.env.HELIUM_URL;
    return activeUrl;
  }

  const serverEntry = resolveResourcePath('dist-server', 'server.cjs');
  const distDir = resolveResourcePath('dist');
  if (!fs.existsSync(serverEntry) || !fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(
      'Bundled Helium server files were not found. Run "npm run build && npm run build:server" before launching the desktop app.'
    );
  }

  const port = await getFreePort();
  activeUrl = `http://127.0.0.1:${port}`;
  const dataDir = path.join(app.getPath('userData'), 'helium-data');
  const workspacesDir = path.join(app.getPath('documents'), 'Helium');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(workspacesDir, { recursive: true });

  serverProcess = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      HELIUM_DATA_DIR: dataDir,
      HELIUM_WORKSPACES_DIR: workspacesDir,
      HELIUM_DIST_DIR: distDir,
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  serverProcess.on('exit', () => {
    serverProcess = null;
  });

  await waitForHealth(activeUrl, 20000);
  return activeUrl;
}

function stopChildProcesses() {
  if (bridgeProcess) {
    try {
      bridgeProcess.kill();
    } catch {
      // ignore
    }
    bridgeProcess = null;
  }
  if (serverProcess) {
    try {
      serverProcess.kill();
    } catch {
      // ignore
    }
    serverProcess = null;
  }
}

function registerIpcHandlers() {
  ipcMain.handle('helium:get-app-version', () => app.getVersion());
  ipcMain.handle('helium:get-update-state', () => updateState);

  ipcMain.handle('helium:set-update-repo', (_event, repo) => {
    const parsed = parseOwnerRepo(repo);
    if (!parsed) return updateState;
    configureUpdater(parsed.slug);
    return broadcastUpdateState({ repo: parsed.slug });
  });

  ipcMain.handle('helium:check-for-updates', async () => {
    if (!autoUpdater || !app.isPackaged) {
      return broadcastUpdateState({
        supported: false,
        status: 'idle',
        error: autoUpdater
          ? 'In-app binary updates are enabled on packaged builds (npm run dist or GitHub Release installer).'
          : 'Install electron-updater in desktop/ to enable binary self-updates.',
      });
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      broadcastUpdateState({
        status: 'error',
        error: err instanceof Error ? err.message : 'Update check failed.',
      });
    }
    return updateState;
  });

  ipcMain.handle('helium:download-update', async () => {
    if (!autoUpdater || !app.isPackaged) return updateState;
    try {
      broadcastUpdateState({ status: 'downloading', percent: 0, error: null });
      await autoUpdater.downloadUpdate();
    } catch (err) {
      broadcastUpdateState({
        status: 'error',
        error: err instanceof Error ? err.message : 'Update download failed.',
      });
    }
    return updateState;
  });

  ipcMain.handle('helium:quit-and-install', () => {
    if (autoUpdater && app.isPackaged && updateState.status === 'downloaded') {
      stopChildProcesses();
      autoUpdater.quitAndInstall(false, true);
    }
  });

  ipcMain.handle('helium:open-external', async (_event, rawUrl) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'mailto:') {
        return false;
      }
      await shell.openExternal(parsed.href);
      return true;
    } catch {
      return false;
    }
  });
}

function startDiscordBridge(heliumUrl) {
  if (!DISCORD_CLIENT_ID) return;
  const bridgeScript = resolveResourcePath('scripts', 'discord-rpc-bridge.mjs');
  if (!fs.existsSync(bridgeScript)) return;
  bridgeProcess = spawn(process.execPath, [bridgeScript], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      DISCORD_CLIENT_ID,
      HELIUM_PRESENCE_URL: `${heliumUrl.replace(/\/+$/, '')}/api/presence`,
    },
    stdio: 'ignore',
    windowsHide: true,
  });
  bridgeProcess.on('exit', () => {
    bridgeProcess = null;
  });
}

let splashWindow = null;

function createSplashWindow() {
  const icoPath = path.join(__dirname, 'build', 'icon.ico');
  const pngPath = path.join(__dirname, 'build', 'icon.png');
  const iconCandidate = process.platform === 'win32' && fs.existsSync(icoPath) ? icoPath : pngPath;
  const splashFile = path.join(__dirname, 'splash.html');
  if (!fs.existsSync(splashFile)) return null;

  splashWindow = new BrowserWindow({
    width: 832,
    height: 492,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: true,
    center: true,
    show: false,
    title: 'Helium',
    backgroundColor: '#00000000',
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'splash-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  splashWindow.loadFile(splashFile);
  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.show();
      updateSplashStatus(18, 'Starting Helium runtime\u2026');
    }
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
  return splashWindow;
}

function updateSplashStatus(percent, status) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.send('helium:splash-status', {
      version: app.getVersion(),
      percent,
      status,
    });
  }
}

function closeSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  splashWindow = null;
}

function createWindow(heliumUrl) {
  const icoPath = path.join(__dirname, 'build', 'icon.ico');
  const pngPath = path.join(__dirname, 'build', 'icon.png');
  const iconCandidate = process.platform === 'win32' && fs.existsSync(icoPath) ? icoPath : pngPath;
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 960,
    minHeight: 600,
    show: !splashWindow,
    backgroundColor: '#181818',
    title: 'Helium',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(heliumUrl)) {
      shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  const revealMain = () => {
    updateSplashStatus(100, 'Ready');
    setTimeout(() => {
      closeSplashWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.focus();
      }
    }, 320);
  };

  mainWindow.loadURL(heliumUrl);
  mainWindow.webContents.on('did-finish-load', () => {
    updateSplashStatus(90, 'Loading editor interface\u2026');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('helium:update-state', updateState);
    }
    revealMain();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;
  setupAutoUpdaterEvents();
  registerIpcHandlers();
  createSplashWindow();
  try {
    updateSplashStatus(36, 'Booting local workspace server\u2026');
    const heliumUrl = await ensureServerRunning();
    updateSplashStatus(68, 'Connecting workbench services\u2026');
    startDiscordBridge(heliumUrl);
    createWindow(heliumUrl);
    if (autoUpdater && app.isPackaged) {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  } catch (err) {
    closeSplashWindow();
    dialog.showErrorBox(
      'Helium Failed to Start',
      err instanceof Error ? err.message : 'Unable to start the local Helium server.'
    );
    stopChildProcesses();
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && activeUrl) createWindow(activeUrl);
  });
});

app.on('before-quit', stopChildProcesses);
app.on('window-all-closed', () => {
  stopChildProcesses();
  if (process.platform !== 'darwin') app.quit();
});
