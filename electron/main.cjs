const { app, BrowserWindow, ipcMain, globalShortcut, safeStorage, desktopCapturer, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const pc = require('./pcControl.cjs');

let mainWindow = null;
let overlayWindow = null;
let savedBounds = null;

// Prevent silent Windows GPU/driver hangs while keeping WebGL (Three.js Sentinel 3D humanoid) working
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.disableHardwareAcceleration();

function logLine(msg) {
  try {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'ultron.log'), `[${new Date().toISOString()}] ${msg}\n`, 'utf-8');
  } catch {
    // ignore logging failure
  }
}

process.on('uncaughtException', (err) => {
  logLine(`UNCAUGHT: ${err && err.stack ? err.stack : err}`);
  try {
    dialog.showErrorBox('ULTRON Startup Error', String(err && err.message ? err.message : err));
  } catch {
    // ignore
  }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}
app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

function getKeyStorePath() {
  return path.join(app.getPath('userData'), 'ultron.vault.json');
}

function readVault() {
  try {
    const file = getKeyStorePath();
    if (!fs.existsSync(file)) return {};
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return {};
  }
}

function writeVault(data) {
  try {
    const file = getKeyStorePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

function ensureOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;
  const d = screen.getPrimaryDisplay();
  overlayWindow = new BrowserWindow({
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'overlayPreload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');

  const overlayPath = path.join(__dirname, '..', 'dist', 'overlay.html');
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) overlayWindow.loadURL(`${devUrl}/overlay.html`);
  else if (fs.existsSync(overlayPath)) overlayWindow.loadFile(overlayPath);
  else overlayWindow.loadFile(path.join(__dirname, '..', 'public', 'overlay.html'));

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
  return overlayWindow;
}

function sendOverlay(data) {
  const win = ensureOverlayWindow();
  if (!win || win.isDestroyed()) return;
  if (data.active) {
    win.showInactive();
  }
  const send = () => {
    if (!win.isDestroyed()) win.webContents.send('ultron:overlay-data', data);
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
  if (!data.active) {
    setTimeout(() => {
      if (win && !win.isDestroyed()) win.hide();
    }, 280);
  }
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const winW = Math.min(1380, Math.max(1024, width - 72));
  const winH = Math.min(840, Math.max(660, height - 72));

  mainWindow = new BrowserWindow({
    title: 'ULTRON',
    width: winW,
    height: winH,
    minWidth: 320,
    minHeight: 100,
    frame: false,
    transparent: false,
    backgroundColor: '#07090D',
    show: false,
    center: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  let shown = false;
  const showNow = (reason) => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    mainWindow.show();
    mainWindow.focus();
    logLine(`Window shown (${reason})`);
  };

  mainWindow.once('ready-to-show', () => showNow('ready-to-show'));
  setTimeout(() => showNow('timeout-fallback'), 1800);

  mainWindow.webContents.on('did-finish-load', () => {
    logLine(`did-finish-load TITLE=${mainWindow.getTitle()}`);
  });
  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    logLine(`did-fail-load code=${code} desc=${desc} url=${url}`);
    dialog.showErrorBox('ULTRON Load Error', `Failed to load UI (${code}): ${desc}`);
  });
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logLine(`render-process-gone reason=${details.reason} exitCode=${details.exitCode}`);
  });
  mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) logLine(`console[L${level}] ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      sendOverlay({ active: false });
      mainWindow.webContents.send('ultron:hotkey', 'kill');
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) mainWindow.loadURL(devUrl);
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  mainWindow.on('closed', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.close();
    mainWindow = null;
  });
}

function registerShortcuts() {
  try {
    globalShortcut.register('Alt+Shift+U', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide();
      else {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('ultron:hotkey', 'summon');
      }
    });
    globalShortcut.register('Alt+Shift+X', () => {
      sendOverlay({ active: false });
      if (mainWindow) mainWindow.webContents.send('ultron:hotkey', 'kill');
    });
  } catch (err) {
    logLine(`Shortcut warning: ${err.message}`);
  }
}

// Window controls
ipcMain.handle('ultron:window-control', (_e, action) => {
  if (!mainWindow) return false;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  } else if (action === 'close') mainWindow.close();
  return true;
});

ipcMain.handle('ultron:set-mini-mode', (_e, mini) => {
  if (!mainWindow) return false;
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  if (mini) {
    savedBounds = mainWindow.getBounds();
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setSize(368, 120, true);
    mainWindow.setPosition(width - 388, height - 142, true);
  } else {
    mainWindow.setAlwaysOnTop(false);
    if (savedBounds) mainWindow.setBounds(savedBounds, true);
    else {
      mainWindow.setSize(Math.min(1380, width - 72), Math.min(840, height - 72), true);
      mainWindow.center();
    }
  }
  return true;
});

ipcMain.handle('ultron:set-always-on-top', (_e, onTop) => {
  if (!mainWindow) return false;
  mainWindow.setAlwaysOnTop(Boolean(onTop), 'floating');
  return true;
});

// Real click-through Desktop Overlay IPC
ipcMain.handle('ultron:overlay-update', (_e, payload) => {
  sendOverlay(payload || { active: false });
  return true;
});

// Encrypted Local Gemini Key Vault
ipcMain.handle('ultron:vault-save-key', (_e, apiKey) => {
  const vault = readVault();
  if (!apiKey) {
    delete vault.geminiKey;
    delete vault.encrypted;
    return writeVault(vault);
  }
  if (safeStorage.isEncryptionAvailable()) {
    vault.geminiKey = safeStorage.encryptString(apiKey).toString('base64');
    vault.encrypted = true;
  } else {
    vault.geminiKey = Buffer.from(apiKey, 'utf-8').toString('base64');
    vault.encrypted = false;
  }
  return writeVault(vault);
});

ipcMain.handle('ultron:vault-load-key', () => {
  const vault = readVault();
  if (!vault.geminiKey) return { key: '', encrypted: false };
  try {
    const buf = Buffer.from(vault.geminiKey, 'base64');
    if (vault.encrypted && safeStorage.isEncryptionAvailable()) {
      return { key: safeStorage.decryptString(buf), encrypted: true };
    }
    return { key: buf.toString('utf-8'), encrypted: false };
  } catch {
    return { key: '', encrypted: false };
  }
});

// Live Screen Capture (hide mainWindow briefly only when requested for clean full-desktop sight)
ipcMain.handle('ultron:capture-screen', async (_e, opts) => {
  try {
    const shouldHide = Boolean(opts && opts.hideSelf && mainWindow && mainWindow.isVisible());
    if (shouldHide) {
      mainWindow.setOpacity(0);
      await new Promise((r) => setTimeout(r, 90));
    }
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1280, height: 720 },
    });
    if (shouldHide && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(1);
    }
    if (!sources.length) return null;
    return sources[0].thumbnail.toDataURL('image/jpeg', 0.8);
  } catch {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setOpacity(1);
    return null;
  }
});

ipcMain.handle('ultron:get-display-size', () => {
  const d = screen.getPrimaryDisplay();
  return { width: d.size.width, height: d.size.height, scaleFactor: d.scaleFactor };
});

ipcMain.handle('ultron:get-telemetry', async () => {
  const sys = pc.getSystemInfo();
  const windows = await pc.getOpenWindows();
  const d = screen.getPrimaryDisplay();
  return { sys, windows, display: { width: d.size.width, height: d.size.height } };
});

// Full Local Windows PC Pilot Automation Bridge (direct execution)
ipcMain.handle('ultron:pc-exec', async (_e, payload) => {
  const { tool, args = {} } = payload || {};
  const d = screen.getPrimaryDisplay();
  switch (tool) {
    case 'capture_screen': {
      const wasVisible = mainWindow && mainWindow.isVisible();
      if (wasVisible) {
        mainWindow.setOpacity(0);
        await new Promise((r) => setTimeout(r, 90));
      }
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1280, height: 720 },
      });
      if (wasVisible && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setOpacity(1);
      }
      return sources.length
        ? {
            ok: true,
            dataUrl: sources[0].thumbnail.toDataURL('image/jpeg', 0.82),
            width: d.size.width,
            height: d.size.height,
          }
        : { ok: false, error: 'No screen source found' };
    }
    case 'highlight_on_screen': {
      const nx = Math.max(0, Math.min(1000, Number(args.x) || 500));
      const ny = Math.max(0, Math.min(1000, Number(args.y) || 500));
      const nw = Math.max(40, Math.min(600, Number(args.width) || 120));
      const nh = Math.max(30, Math.min(300, Number(args.height) || 56));
      const px = Math.round((nx / 1000) * d.size.width);
      const py = Math.round((ny / 1000) * d.size.height);
      sendOverlay({
        active: true,
        status: args.label || 'GUIDING LIVE',
        reticle: { x: px - nw / 2, y: py - nh / 2, w: nw, h: nh, label: args.label || 'Target', sub: args.sub || '' },
        cursor: { x: px, y: py },
      });
      return { ok: true, x: px, y: py };
    }
    case 'move_mouse': {
      const px = Math.round((Number(args.x) || 0) <= 1000 && args.normalized ? (Number(args.x) / 1000) * d.size.width : Number(args.x) || 0);
      const py = Math.round((Number(args.y) || 0) <= 1000 && args.normalized ? (Number(args.y) / 1000) * d.size.height : Number(args.y) || 0);
      sendOverlay({ active: true, status: 'MOVING CURSOR', cursor: { x: px, y: py } });
      return pc.moveMouse(px, py);
    }
    case 'click_at': {
      const px = Math.round(args.normalized ? (Number(args.x) / 1000) * d.size.width : Number(args.x) || 0);
      const py = Math.round(args.normalized ? (Number(args.y) / 1000) * d.size.height : Number(args.y) || 0);
      sendOverlay({
        active: true,
        status: `CLICKING (${px}, ${py})`,
        reticle: { x: px - 36, y: py - 24, w: 72, h: 48, label: args.label || 'Click', sub: `${px}, ${py}` },
        cursor: { x: px, y: py },
      });
      return pc.clickAt(px, py, args.button || 'left', Boolean(args.double));
    }
    case 'scroll':
      return pc.scrollWheel(args.delta);
    case 'type_text':
      return pc.typeText(args.text);
    case 'press_hotkey':
      return pc.pressHotkey(args.keys);
    case 'open_app':
      return pc.openTarget(args.target);
    case 'run_command':
      return pc.runShell(args.command);
    case 'list_files':
      return pc.listFiles(args.path);
    case 'read_file':
      return pc.readFileText(args.path);
    case 'write_file':
      return pc.writeFileText(args.path, args.content);
    case 'get_system_info':
      return pc.getSystemInfo();
    case 'get_open_windows':
      return { ok: true, windows: await pc.getOpenWindows() };
    default:
      return { ok: false, error: `Unknown tool: ${tool}` };
  }
});

app.whenReady().then(() => {
  logLine(`App ready v${app.getVersion()} electron=${process.versions.electron}`);
  createWindow();
  registerShortcuts();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
