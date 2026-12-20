const { app, BrowserWindow, ipcMain, globalShortcut, safeStorage, desktopCapturer, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const pc = require('./pcControl.cjs');

let mainWindow = null;
let overlayWindow = null;
let topBarWindow = null;
let savedBounds = null;

// Keep WebGL (OpenUltron Neural Orb + 3D Humanoid) working reliably on Windows
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.disableHardwareAcceleration();

function logLine(msg) {
  try {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'ultron.log'), `[${new Date().toISOString()}] ${msg}\n`, 'utf-8');
  } catch {
    // ignore
  }
}

process.on('uncaughtException', (err) => {
  logLine(`UNCAUGHT: ${err && err.stack ? err.stack : err}`);
  try {
    dialog.showErrorBox('ULTRON Error', String(err && err.message ? err.message : err));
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

function ensureTopBarWindow() {
  if (topBarWindow && !topBarWindow.isDestroyed()) return topBarWindow;
  const d = screen.getPrimaryDisplay();
  const barW = 412;
  const barH = 46;
  topBarWindow = new BrowserWindow({
    x: Math.round(d.workArea.x + (d.workArea.width - barW) / 2),
    y: d.workArea.y + 8,
    width: barW,
    height: barH,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: true,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'topbarPreload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  topBarWindow.setAlwaysOnTop(true, 'screen-saver');

  const topBarDist = path.join(__dirname, '..', 'dist', 'topbar.html');
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) topBarWindow.loadURL(`${devUrl}/topbar.html`);
  else if (fs.existsSync(topBarDist)) topBarWindow.loadFile(topBarDist);
  else topBarWindow.loadFile(path.join(__dirname, '..', 'public', 'topbar.html'));

  topBarWindow.on('closed', () => {
    topBarWindow = null;
  });
  return topBarWindow;
}

function sendTopBar(payload) {
  const win = ensureTopBarWindow();
  if (!win || win.isDestroyed()) return;
  if (payload.visible) {
    if (!win.isVisible()) win.showInactive();
  } else {
    if (win.isVisible()) win.hide();
    return;
  }
  const send = () => {
    if (!win.isDestroyed()) win.webContents.send('ultron:topbar-data', payload);
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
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
      backgroundThrottling: false,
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
  if (data.active) win.showInactive();
  const send = () => {
    if (!win.isDestroyed()) win.webContents.send('ultron:overlay-data', data);
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
  if (!data.active) {
    setTimeout(() => {
      if (win && !win.isDestroyed()) win.hide();
    }, 260);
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
    backgroundColor: '#070405',
    show: false,
    center: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // CRITICAL: keep mic & Gemini Live WebSocket running continuously even when other apps are focused!
      backgroundThrottling: false,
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
    if (topBarWindow && !topBarWindow.isDestroyed()) topBarWindow.close();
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
      sendTopBar({ visible: false });
      if (mainWindow) mainWindow.webContents.send('ultron:hotkey', 'kill');
    });
  } catch (err) {
    logLine(`Shortcut warning: ${err.message}`);
  }
}

// Forward floating Top Bar actions straight to mainWindow!
ipcMain.on('ultron:topbar-action', (_e, action) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (action === 'show-hud') {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  mainWindow.webContents.send('ultron:topbar-action', action);
});

ipcMain.handle('ultron:topbar-update', (_e, payload) => {
  sendTopBar(payload || { visible: false });
  return true;
});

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

ipcMain.handle('ultron:overlay-update', (_e, payload) => {
  sendOverlay(payload || { active: false });
  return true;
});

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
    if (shouldHide && mainWindow && !mainWindow.isDestroyed()) mainWindow.setOpacity(1);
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

ipcMain.handle('ultron:pc-exec', async (_e, payload) => {
  const { tool, args = {} } = payload || {};
  const d = screen.getPrimaryDisplay();
  switch (tool) {
    case 'capture_screen': {
      const wasVisible = mainWindow && mainWindow.isVisible();
      if (wasVisible) {
        mainWindow.setOpacity(0);
        await new Promise((r) => setTimeout(r, 80));
      }
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1280, height: 720 },
      });
      if (wasVisible && mainWindow && !mainWindow.isDestroyed()) mainWindow.setOpacity(1);
      return sources.length
        ? { ok: true, dataUrl: sources[0].thumbnail.toDataURL('image/jpeg', 0.8), width: d.size.width, height: d.size.height }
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
        status: args.label || 'GUIDING',
        reticle: { x: px - nw / 2, y: py - nh / 2, w: nw, h: nh, label: args.label || 'Target', sub: args.sub || '' },
        cursor: { x: px, y: py },
      });
      return { ok: true, x: px, y: py };
    }
    case 'move_mouse': {
      if (args.normalized) {
        const ox = Math.round((Number(args.x) / 1000) * d.size.width);
        const oy = Math.round((Number(args.y) / 1000) * d.size.height);
        sendOverlay({ active: true, status: 'MOVING', cursor: { x: ox, y: oy } });
        return pc.moveMouse(args.x, args.y, true);
      }
      sendOverlay({ active: true, status: 'MOVING', cursor: { x: Number(args.x) || 0, y: Number(args.y) || 0 } });
      return pc.moveMouse(args.x, args.y, false);
    }
    case 'click_at': {
      const ox = Math.round(args.normalized ? (Number(args.x) / 1000) * d.size.width : Number(args.x) || 0);
      const oy = Math.round(args.normalized ? (Number(args.y) / 1000) * d.size.height : Number(args.y) || 0);
      sendOverlay({
        active: true,
        status: `CLICK (${args.label || `${ox},${oy}`})`,
        reticle: { x: ox - 36, y: oy - 24, w: 72, h: 48, label: args.label || 'Click', sub: `${ox}, ${oy}` },
        cursor: { x: ox, y: oy },
      });
      return pc.clickAt(args.x, args.y, args.button || 'left', Boolean(args.double), Boolean(args.normalized));
    }
    case 'office_word': {
      sendOverlay({ active: true, status: 'WORD • DESIGNING LIVE…' });
      const res = await pc.officeWord(args);
      sendOverlay({ active: true, status: res.ok ? `SAVED: ${path.basename(res.path)}` : 'WORD ERROR' });
      return res;
    }
    case 'office_excel': {
      sendOverlay({ active: true, status: 'EXCEL • BUILDING DASHBOARD…' });
      const res = await pc.officeExcel(args);
      sendOverlay({ active: true, status: res.ok ? `SAVED: ${path.basename(res.path)}` : 'EXCEL ERROR' });
      return res;
    }
    case 'office_powerpoint': {
      sendOverlay({ active: true, status: 'POWERPOINT • DESIGNING SLIDES…' });
      const res = await pc.officePowerPoint(args);
      sendOverlay({ active: true, status: res.ok ? `SAVED: ${path.basename(res.path)}` : 'PPT ERROR' });
      return res;
    }
    case 'focus_window': {
      sendOverlay({ active: true, status: `FOCUS • ${String(args.name || '').toUpperCase()}` });
      return pc.focusWindow(args.name);
    }
    case 'manage_file': {
      sendOverlay({ active: true, status: `FILE • ${String(args.action || '').toUpperCase()}` });
      return pc.manageFile(args);
    }
    case 'scroll': return pc.scrollWheel(args.delta);
    case 'type_text': return pc.typeText(args.text);
    case 'press_hotkey': return pc.pressHotkey(args.keys);
    case 'open_app': {
      sendOverlay({ active: true, status: `OPENING • ${String(args.target || '').toUpperCase()}` });
      return pc.openTarget(args.target);
    }
    case 'run_command': {
      sendOverlay({ active: true, status: 'RUNNING COMMAND…' });
      return pc.runShell(args.command);
    }
    case 'list_files': return pc.listFiles(args.path);
    case 'read_file': return pc.readFileText(args.path);
    case 'write_file': return pc.writeFileText(args.path, args.content);
    case 'get_system_info': return pc.getSystemInfo();
    case 'get_open_windows': return { ok: true, windows: await pc.getOpenWindows() };
    default: return { ok: false, error: `Unknown tool: ${tool}` };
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
