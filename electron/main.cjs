const { app, BrowserWindow, ipcMain, globalShortcut, safeStorage, desktopCapturer, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const pc = require('./pcControl.cjs');
const { officeOutlook, officeEditWord, officeEditExcel, officeEditPpt } = require('./officeSkills.cjs');
const { testConnector, execConnector } = require('./connectors.cjs');
const { createAutoUpdater } = require('./autoUpdater.cjs');
const { createAssistantCore } = require('./assistantCore.cjs');

let mainWindow = null;
let overlayWindow = null;
let topBarWindow = null;
let petWindow = null;
let savedBounds = null;
let updater = null;
let assistant = null;

// Use Chromium's hardware path and respect the platform's GPU compatibility checks.


function logLine(msg) {
  try {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'ultron.log'), `[${new Date().toISOString()}] ${msg}\n`, 'utf-8');
  } catch {
    // ignore
  }
}

process.on('unhandledRejection', (reason) => {
  logLine(`UNHANDLED_REJECTION: ${reason && reason.stack ? reason.stack : reason}`);
});
app.on('child-process-gone', (_e, details) => {
  logLine(`CHILD_GONE type=${details.type} reason=${details.reason} exit=${details.exitCode}`);
});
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

function encryptStr(val) {
  const s = String(val || '');
  if (!s) return { v: '', enc: false };
  if (safeStorage.isEncryptionAvailable()) {
    return { v: safeStorage.encryptString(s).toString('base64'), enc: true };
  }
  return { v: Buffer.from(s, 'utf8').toString('base64'), enc: false };
}
function decryptStr(entry) {
  if (!entry || !entry.v) return '';
  try {
    const buf = Buffer.from(entry.v, 'base64');
    if (entry.enc && safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(buf);
    return buf.toString('utf8');
  } catch {
    return '';
  }
}
function maskVal(val) {
  const s = String(val || '');
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}
function getConnectorCreds(id) {
  const vault = readVault();
  const rec = vault.connectors?.[id];
  if (!rec || !rec.fields) return {};
  const out = {};
  for (const [k, v] of Object.entries(rec.fields)) out[k] = decryptStr(v);
  return out;
}

function ensurePetWindow() {
  if (petWindow && !petWindow.isDestroyed()) return petWindow;
  const d = screen.getPrimaryDisplay();
  const vault = readVault();
  const petW = 192;
  const petH = 212;
  const defaultX = Math.round(d.workArea.x + d.workArea.width - petW - 22);
  const defaultY = Math.round(d.workArea.y + d.workArea.height - petH - 28);
  const px = typeof vault.petPos?.x === 'number' ? vault.petPos.x : defaultX;
  const py = typeof vault.petPos?.y === 'number' ? vault.petPos.y : defaultY;

  petWindow = new BrowserWindow({
    x: px,
    y: py,
    width: petW,
    height: petH,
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
      preload: path.join(__dirname, 'petPreload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true,
    },
  });
  petWindow.setAlwaysOnTop(true, 'screen-saver');

  let moveTimer = null;
  petWindow.on('move', () => {
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!petWindow || petWindow.isDestroyed()) return;
      const [x, y] = petWindow.getPosition();
      const v = readVault();
      v.petPos = { x, y };
      writeVault(v);
    }, 350);
  });

  const petDist = path.join(__dirname, '..', 'dist', 'pet.html');
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) petWindow.loadURL(`${devUrl}/pet.html`);
  else if (fs.existsSync(petDist)) petWindow.loadFile(petDist);
  else petWindow.loadFile(path.join(__dirname, '..', 'public', 'pet.html'));

  petWindow.on('closed', () => { petWindow = null; });
  return petWindow;
}

let petActionUntil = 0;
let petActionText = '';
let petActionMode = '';

function sendPet(payload, fromTool = false) {
  if (payload.visible === false && !petWindow) return;
  const win = ensurePetWindow();
  if (!win || win.isDestroyed()) return;
  if (payload.visible === false) {
    if (win.isVisible()) win.hide();
    return;
  }
  if (payload.visible === true && !win.isVisible()) win.showInactive();
  const now = Date.now();
  let merged = { ...payload };
  if (fromTool && payload.status) {
    petActionUntil = now + (payload.mode === 'working' || payload.mode === 'thinking' ? 12000 : 3800);
    petActionText = String(payload.status);
    petActionMode = String(payload.mode || 'working');
  } else if (!fromTool && now < petActionUntil && petActionText) {
    // Protect real tool action status from being overwritten by rapid audio-level ticks!
    merged.status = petActionText;
    merged.mode = petActionMode;
  }
  const send = () => {
    if (!win.isDestroyed()) win.webContents.send('ultron:pet-data', merged);
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
}

const CONNECTED_APP_URLS = {
  gmail: 'https://mail.google.com',
  outlook: 'https://outlook.live.com/mail/0/',
  gcalendar: 'https://calendar.google.com',
  gdrive: 'https://drive.google.com',
  github: 'https://github.com',
  notion: 'https://www.notion.so',
  todoist: 'https://app.todoist.com',
  linear: 'https://linear.app',
  slack: 'https://app.slack.com',
  discord: 'https://discord.com/app',
  telegram: 'https://web.telegram.org',
  whatsapp: 'https://web.whatsapp.com',
  spotify: 'https://open.spotify.com',
  chatgpt: 'https://chatgpt.com',
};
const connectedWindows = new Map();

function yieldMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    if (mainWindow.isAlwaysOnTop()) mainWindow.setAlwaysOnTop(false);
    mainWindow.blur();
  } catch {}
}

function getOrOpenConnectedWin(id, targetUrl, title) {
  let w = connectedWindows.get(id);
  if (!w || w.isDestroyed()) {
    w = new BrowserWindow({
      width: 1120,
      height: 760,
      title: `${title || id} — ULTRON`,
      backgroundColor: '#0B0F17',
      autoHideMenuBar: true,
      webPreferences: {
        partition: 'persist:ultron-apps',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    w.on('closed', () => connectedWindows.delete(id));
    connectedWindows.set(id, w);
  }
  if (targetUrl && /^https:\/\//i.test(targetUrl)) {
    w.loadURL(targetUrl);
  }
  yieldMainWindow();
  w.show();
  w.moveTop();
  w.focus();
  return w;
}

function ensureTopBarWindow() {
  if (topBarWindow && !topBarWindow.isDestroyed()) return topBarWindow;
  const d = screen.getPrimaryDisplay();
  const barW = 316;
  const barH = 44;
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
      backgroundThrottling: true,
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
  if (!payload.visible && !topBarWindow) return;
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
      backgroundThrottling: true,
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
  if (!data.active && !overlayWindow) return;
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

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logLine(`RENDER_GONE reason=${details.reason} exit=${details.exitCode}`);
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          logLine('Auto-reloading mainWindow after crash…');
          mainWindow.reload();
        }
      }, 650);
    }
  });
  const hud = mainWindow;
  const syncVisibility = () => {
    if (!hud.isDestroyed()) hud.webContents.send('ultron:hud-hidden', hud.isMinimized() || !hud.isVisible());
  };
  for (const event of ['minimize', 'restore', 'show', 'hide']) hud.on(event, syncVisibility);
  hud.webContents.on('did-finish-load', syncVisibility);
  mainWindow.on('unresponsive', () => logLine('WARN: mainWindow unresponsive'));
  mainWindow.on('responsive', () => logLine('INFO: mainWindow responsive again'));

  mainWindow.webContents.on('did-finish-load', () => {
    const status = app.getGPUFeatureStatus();
    logLine('Graphics compositing=' + status.gpu_compositing + ' WebGL=' + status.webgl);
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
    if (petWindow && !petWindow.isDestroyed()) petWindow.close();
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

// Forward floating Top Bar & Pet actions straight to mainWindow!
ipcMain.on('ultron:topbar-action', (_e, action) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (action === 'show-hud') {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  mainWindow.webContents.send('ultron:topbar-action', action);
});

ipcMain.on('ultron:pet-action', (_e, action) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (action === 'show-hud') {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  mainWindow.webContents.send('ultron:pet-action', action);
});

ipcMain.handle('ultron:pet-update', (_e, payload) => {
  sendPet(payload || { visible: false });
  return true;
});

ipcMain.handle('ultron:topbar-update', (_e, payload) => {
  sendTopBar(payload || { visible: false });
  return true;
});

// Encrypted Connectors Hub IPC
ipcMain.handle('ultron:connectors-list', () => {
  const vault = readVault();
  const map = vault.connectors || {};
  const result = {};
  for (const [id, rec] of Object.entries(map)) {
    const maskedFields = {};
    for (const [fk, fv] of Object.entries(rec.fields || {})) {
      maskedFields[fk] = maskVal(decryptStr(fv));
    }
    result[id] = {
      id,
      enabled: rec.enabled !== false,
      configured: Boolean(rec.signedIn) || Object.values(maskedFields).some(Boolean),
      signedIn: Boolean(rec.signedIn),
      statusMessage: rec.statusMessage || '',
      lastTestedOk: rec.lastTestedOk ?? (rec.signedIn ? true : undefined),
      maskedFields,
    };
  }
  return result;
});

ipcMain.handle('ultron:connector-signin', (_e, { id, url, name }) => {
  if (!id || !url || !/^https:\/\//i.test(url)) return false;
  getOrOpenConnectedWin(id, url, name || id);
  const vault = readVault();
  if (!vault.connectors) vault.connectors = {};
  const prev = vault.connectors[id] || { enabled: true, fields: {} };
  vault.connectors[id] = {
    ...prev,
    enabled: true,
    signedIn: true,
    signInUrl: url,
    lastTestedOk: true,
    statusMessage: `Connected via sign-in`,
  };
  writeVault(vault);
  return true;
});

ipcMain.handle('ultron:connector-open', (_e, { id, url, name }) => {
  if (!url || !/^https:\/\//i.test(url)) return false;
  getOrOpenConnectedWin(id || url, url, name || 'App');
  return true;
});

ipcMain.handle('ultron:connectors-save', (_e, { id, fields }) => {
  const vault = readVault();
  if (!vault.connectors) vault.connectors = {};
  const prev = vault.connectors[id] || { enabled: true, fields: {} };
  const nextFields = { ...(prev.fields || {}) };
  for (const [k, v] of Object.entries(fields || {})) {
    const clean = String(v || '').trim();
    if (clean) nextFields[k] = encryptStr(clean);
  }
  vault.connectors[id] = { ...prev, enabled: true, fields: nextFields };
  writeVault(vault);
  return true;
});

ipcMain.handle('ultron:connectors-toggle', (_e, { id, enabled }) => {
  const vault = readVault();
  if (vault.connectors?.[id]) {
    vault.connectors[id].enabled = Boolean(enabled);
    writeVault(vault);
  }
  return true;
});

ipcMain.handle('ultron:connectors-disconnect', (_e, id) => {
  const vault = readVault();
  if (vault.connectors?.[id]) {
    delete vault.connectors[id];
    writeVault(vault);
  }
  return true;
});

ipcMain.handle('ultron:connectors-test', async (_e, id) => {
  const creds = getConnectorCreds(id);
  const res = await testConnector(id, creds);
  const vault = readVault();
  if (vault.connectors?.[id]) {
    vault.connectors[id].lastTestedOk = Boolean(res.ok);
    vault.connectors[id].statusMessage = res.message || '';
    writeVault(vault);
  }
  return res;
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
      // Compact low-latency JPEG for background Live Voice vision so audio WebSocket NEVER stalls!
      thumbnailSize: { width: 854, height: 480 },
    });
    if (shouldHide && mainWindow && !mainWindow.isDestroyed()) mainWindow.setOpacity(1);
    if (!sources.length) return null;
    return 'data:image/jpeg;base64,' + sources[0].thumbnail.toJPEG(62).toString('base64');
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
      sendPet({ mode: 'working', status: 'Creating Word…' }, true);
      yieldMainWindow();
      sendOverlay({ active: true });
      const res = await pc.officeWord(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Word saved' : 'Word error' }, true);
      return res;
    }
    case 'office_excel': {
      sendPet({ mode: 'working', status: 'Creating Excel…' }, true);
      yieldMainWindow();
      sendOverlay({ active: true });
      const res = await pc.officeExcel(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Excel saved' : 'Excel error' }, true);
      return res;
    }
    case 'office_powerpoint': {
      sendPet({ mode: 'working', status: 'Creating PPT…' }, true);
      yieldMainWindow();
      sendOverlay({ active: true });
      const res = await pc.officePowerPoint(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'PPT saved' : 'PPT error' }, true);
      return res;
    }
    case 'office_outlook': {
      sendPet({ mode: 'working', status: 'Outlook…' }, true);
      yieldMainWindow();
      const res = await officeOutlook(args);
      if (res.ok) {
        sendPet({ mode: 'done', status: 'Outlook ok' }, true);
        return res;
      }
      // Smart fallback for Windows 11 "New Outlook" (olk.exe) where classic COM isn't available!
      const olAct = String(args.action || 'list_inbox').toLowerCase();
      let olUrl = 'https://outlook.live.com/mail/0/';
      if (olAct === 'draft_email' || olAct === 'send_email') {
        olUrl = `https://outlook.live.com/mail/0/deeplink/compose?to=${encodeURIComponent(String(args.to || ''))}&subject=${encodeURIComponent(String(args.subject || ''))}&body=${encodeURIComponent(String(args.body || ''))}`;
      } else if (olAct === 'list_events' || olAct === 'create_event') {
        olUrl = 'https://outlook.live.com/calendar/0/view/week';
      }
      const win = getOrOpenConnectedWin('outlook', olUrl, 'OUTLOOK');
      if (olAct === 'list_inbox' || olAct === 'list_events') {
        await new Promise((resolve) => {
          let done = false;
          const finish = () => { if (!done) { done = true; resolve(); } };
          win.webContents.once('did-finish-load', () => setTimeout(finish, 1100));
          setTimeout(finish, 5000);
        });
        try {
          const snap = await win.webContents.executeJavaScript(`({ title: document.title, url: location.href, text: (document.body.innerText || '').replace(/\\s+/g,' ').slice(0, 3200) })`);
          sendPet({ mode: 'done', status: 'Outlook Web' }, true);
          return { ok: true, app: 'Outlook Web', mode: 'signed-in-browser', ...snap };
        } catch {}
      }
      sendPet({ mode: 'done', status: 'Outlook Web' }, true);
      return { ok: true, app: 'Outlook Web', mode: 'signed-in-browser', opened: olUrl, note: 'Classic Outlook COM unavailable — opened Outlook Web on top!' };
    }
    case 'office_edit_word': {
      sendPet({ mode: 'working', status: 'Editing Word…' }, true);
      yieldMainWindow();
      const res = await officeEditWord(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Word edited' : 'Word err' }, true);
      return res;
    }
    case 'office_edit_excel': {
      sendPet({ mode: 'working', status: 'Editing Excel…' }, true);
      yieldMainWindow();
      const res = await officeEditExcel(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Excel edited' : 'Excel err' }, true);
      return res;
    }
    case 'office_edit_ppt': {
      sendPet({ mode: 'working', status: 'Editing PPT…' }, true);
      yieldMainWindow();
      const res = await officeEditPpt(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'PPT edited' : 'PPT err' }, true);
      return res;
    }
    case 'connector_exec': {
      const cid = String(args.connector || '').toLowerCase();
      const act = String(args.action || 'open').toLowerCase();
      const payloadArgs = args.payload && typeof args.payload === 'object' ? { ...args, ...args.payload } : args;
      sendPet({ mode: 'working', status: `${cid}: ${act}` }, true);
      const creds = getConnectorCreds(cid);
      const hasApiCred = Boolean(creds.token || creds.apiKey || creds.webhookUrl);
      const vaultRec = readVault().connectors?.[cid];

      // 1) If user has a real API/OAuth token configured, try API first for headless speed!
      if (hasApiCred && !['click', 'type', 'scroll', 'read_page', 'navigate', 'go_back', 'reload'].includes(act)) {
        const res = await execConnector(cid, act, payloadArgs, creds);
        if (res.ok) {
          sendPet({ mode: 'done', status: `${cid} ok` }, true);
          return res;
        }
      }

      // 2) FULL LIVE CONTROL inside persistent signed-in Chromium window (`persist:ultron-apps`)!
      const baseUrl = vaultRec?.signInUrl || CONNECTED_APP_URLS[cid];
      if (!baseUrl) {
        sendPet({ mode: 'error', status: `${cid} not set` }, true);
        return { ok: false, error: `${cid} is not connected yet. Open Settings → Connectors and click Sign in.` };
      }

      let navUrl = '';
      if (act === 'open' || (!connectedWindows.has(cid))) navUrl = baseUrl;
      if (act === 'navigate' && payloadArgs.url) navUrl = String(payloadArgs.url);
      if (cid === 'gmail' && (act === 'compose_email' || act === 'send_email')) {
        const to = encodeURIComponent(String(payloadArgs.to || ''));
        const su = encodeURIComponent(String(payloadArgs.subject || ''));
        const body = encodeURIComponent(String(payloadArgs.body || ''));
        navUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}&body=${body}`;
      } else if (cid === 'gcalendar' && act === 'create_event') {
        const text = encodeURIComponent(String(payloadArgs.title || payloadArgs.summary || 'ULTRON Event'));
        const details = encodeURIComponent(String(payloadArgs.description || payloadArgs.body || ''));
        const loc = encodeURIComponent(String(payloadArgs.location || ''));
        navUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&details=${details}&location=${loc}`;
      } else if (act === 'search' && payloadArgs.query) {
        const q = encodeURIComponent(String(payloadArgs.query));
        if (cid === 'gmail') navUrl = `https://mail.google.com/mail/u/0/#search/${q}`;
        else if (cid === 'gdrive') navUrl = `https://drive.google.com/drive/search?q=${q}`;
        else if (cid === 'github') navUrl = `https://github.com/search?q=${q}`;
        else if (cid === 'spotify') navUrl = `https://open.spotify.com/search/${q}`;
      }

      const win = getOrOpenConnectedWin(cid, navUrl, cid.toUpperCase());

      // Wait cleanly for page load if we navigated
      if (navUrl || win.webContents.isLoading()) {
        await new Promise((resolve) => {
          let done = false;
          const finish = () => { if (!done) { done = true; resolve(); } };
          win.webContents.once('did-finish-load', () => setTimeout(finish, 900));
          setTimeout(finish, 5500);
        });
      }

      try {
        if (act === 'go_back') {
          if (win.webContents.canGoBack()) win.webContents.goBack();
          sendPet({ mode: 'done', status: `${cid} back` }, true);
          return { ok: true, connector: cid, action: 'go_back' };
        }
        if (act === 'reload') {
          win.webContents.reload();
          sendPet({ mode: 'done', status: `${cid} reload` }, true);
          return { ok: true, connector: cid, action: 'reload' };
        }
        if (act === 'scroll') {
          const dy = Number(payloadArgs.delta ?? payloadArgs.y ?? 500) || 500;
          await win.webContents.executeJavaScript(`window.scrollBy({ top: ${dy}, behavior: 'smooth' })`);
          sendPet({ mode: 'done', status: `Scrolled ${cid}` }, true);
          return { ok: true, connector: cid, scrolled: dy };
        }
        if (act === 'click') {
          const targetTxt = JSON.stringify(String(payloadArgs.target || payloadArgs.text || payloadArgs.name || '').toLowerCase());
          const clicked = await win.webContents.executeJavaScript(`(() => {
            const q = ${targetTxt};
            if (!q) return { ok: false, error: 'target text required' };
            const els = Array.from(document.querySelectorAll('button, a, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="row"], tr, li, div[aria-label], span[title]'));
            let best = null;
            for (const el of els) {
              const r = el.getBoundingClientRect();
              if (r.width < 6 || r.height < 6) continue;
              const txt = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('data-tooltip') || '')).trim().toLowerCase();
              if (!txt) continue;
              if (txt === q) { best = el; break; }
              if (!best && txt.includes(q)) best = el;
            }
            if (!best) return { ok: false, error: 'Element not found: ' + q };
            best.scrollIntoView({ block: 'center' });
            const r = best.getBoundingClientRect();
            const evtInit = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
            for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
              try { best.dispatchEvent(new MouseEvent(type, evtInit)); } catch {}
            }
            try { best.click(); } catch {}
            return { ok: true, clicked: (best.innerText || best.getAttribute('aria-label') || best.getAttribute('title') || '').trim().slice(0, 80) };
          })()`);
          sendPet({ mode: clicked.ok ? 'done' : 'error', status: clicked.ok ? `Clicked ${cid}` : 'Not found' }, true);
          return { connector: cid, ...clicked };
        }
        if (act === 'press_key') {
          const keyName = String(payloadArgs.key || payloadArgs.keys || 'Enter');
          win.webContents.sendInputEvent({ type: 'keyDown', keyCode: keyName });
          win.webContents.sendInputEvent({ type: 'keyUp', keyCode: keyName });
          sendPet({ mode: 'done', status: `Key ${keyName}` }, true);
          return { ok: true, connector: cid, key: keyName };
        }
        if (act === 'list_elements') {
          const els = await win.webContents.executeJavaScript(`(() => {
            const out = [];
            for (const el of document.querySelectorAll('button, a, input, textarea, [role="button"], [role="tab"], [contenteditable="true"]')) {
              const r = el.getBoundingClientRect();
              if (r.width < 10 || r.height < 10) continue;
              const label = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || el.innerText || '').replace(/\\s+/g,' ').trim();
              if (!label || label.length > 60) continue;
              out.push({ tag: el.tagName.toLowerCase(), label });
              if (out.length >= 40) break;
            }
            return out;
          })()`);
          sendPet({ mode: 'done', status: `Listed ${cid}` }, true);
          return { ok: true, connector: cid, elements: els };
        }
        if (act === 'type' || (act === 'send_message' && !hasApiCred)) {
          const textVal = JSON.stringify(String(payloadArgs.text || payloadArgs.message || payloadArgs.query || ''));
          const hint = JSON.stringify(String(payloadArgs.field || payloadArgs.placeholder || '').toLowerCase());
          const pressEnter = payloadArgs.enter !== false && (act === 'send_message' || Boolean(payloadArgs.enter));
          const typed = await win.webContents.executeJavaScript(`(() => {
            const hint = ${hint};
            const val = ${textVal};
            const inputs = Array.from(document.querySelectorAll('textarea, input[type="text"], input[type="search"], input:not([type]), [contenteditable="true"]'));
            let el = inputs.find(x => hint && (((x.getAttribute('placeholder') || '') + ' ' + (x.getAttribute('aria-label') || '')).toLowerCase().includes(hint)));
            if (!el && document.activeElement && inputs.includes(document.activeElement)) el = document.activeElement;
            if (!el) el = inputs.find(x => { const r = x.getBoundingClientRect(); return r.width > 40 && r.height > 16; });
            if (!el) return { ok: false, error: 'No visible text box found' };
            el.focus();
            if (el.isContentEditable) {
              document.execCommand('insertText', false, val);
            } else {
              const setter = Object.getOwnPropertyDescriptor(el.__proto__, 'value')?.set || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
              if (setter) setter.call(el, val); else el.value = val;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (${pressEnter}) {
              el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
              el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
            }
            return { ok: true, typed: val.slice(0, 60), enter: ${pressEnter} };
          })()`);
          sendPet({ mode: typed.ok ? 'done' : 'error', status: typed.ok ? `Typed in ${cid}` : 'Input err' }, true);
          return { connector: cid, ...typed };
        }
        if (act === 'read_page' || act === 'list_inbox' || act === 'list_events' || act === 'search') {
          const snap = await win.webContents.executeJavaScript(`(() => {
            const buttons = Array.from(document.querySelectorAll('button, [role="button"], a[aria-label]')).map(el => (el.getAttribute('aria-label') || el.innerText || '').trim()).filter(t => t && t.length < 48).slice(0, 20);
            return { title: document.title, url: location.href, buttons: [...new Set(buttons)], text: (document.body.innerText || '').replace(/\\s+/g,' ').slice(0, 3800) };
          })()`);
          sendPet({ mode: 'done', status: `Read ${cid}` }, true);
          return { ok: true, connector: cid, mode: 'signed-in-browser', ...snap };
        }
        if (cid === 'gmail' && act === 'send_email' && payloadArgs.autoSend) {
          await new Promise((r) => setTimeout(r, 900));
          const sent = await win.webContents.executeJavaScript(`(() => {
            const btn = Array.from(document.querySelectorAll('div[role="button"], button')).find(b => /^send\\b/i.test((b.innerText || b.getAttribute('aria-label') || '').trim()));
            if (btn) { btn.click(); return true; }
            return false;
          })()`);
          sendPet({ mode: 'done', status: sent ? 'Email sent!' : 'Draft ready' }, true);
          return { ok: true, connector: 'gmail', sent, opened: navUrl };
        }
      } catch (err) {
        sendPet({ mode: 'error', status: `${cid} err` }, true);
        return { ok: false, connector: cid, error: err.message };
      }

      sendPet({ mode: 'done', status: `Opened ${cid}` }, true);
      return { ok: true, connector: cid, mode: 'signed-in-browser', opened: navUrl || baseUrl };
    }
    case 'play_video': {
      sendPet({ mode: 'working', status: `Play: ${String(args.query || '').slice(0, 10)}` }, true);
      yieldMainWindow();
      const res = await pc.playVideo(args);
      logLine(`play_video query=${JSON.stringify(args.query || '')} ok=${res.ok} source=${res.source || '-'} videoId=${res.videoId || '-'} fallback=${Boolean(res.fallbackSearch)}`);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? (res.fallbackSearch ? 'YT search' : 'Playing video') : 'Play err' }, true);
      return res;
    }
    case 'whatsapp_action': {
      const act = String(args.action || 'read_chats').toLowerCase();
      sendPet({ mode: 'working', status: act === 'send_message' ? `WA -> ${String(args.contact || args.phone || '').slice(0, 8)}` : 'Reading WA…' }, true);
      const waitLoad = (win, extraMs = 1800, maxMs = 9000) => new Promise((resolve) => {
        let done = false;
        const fin = () => { if (!done) { done = true; resolve(); } };
        if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => setTimeout(fin, extraMs));
        else setTimeout(fin, Math.min(extraMs, 1200));
        setTimeout(fin, maxMs);
      });

      if (act === 'send_message') {
        const msg = String(args.message || '').trim();
        const phone = String(args.phone || '').replace(/[^\d]/g, '');
        const contact = String(args.contact || '').trim();
        if (!msg) return { ok: false, error: 'message text required' };

        const url = phone
          ? `https://web.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`
          : 'https://web.whatsapp.com';
        const win = getOrOpenConnectedWin('whatsapp', phone || !connectedWindows.has('whatsapp') ? url : '', 'WHATSAPP');
        await waitLoad(win, phone ? 2800 : 2200, 11000);

        if (!phone && contact) {
          // Step 1: Search & open matching contact chat
          const picked = await win.webContents.executeJavaScript(`(async () => {
            const q = ${JSON.stringify(contact.toLowerCase())};
            const sleep = (ms) => new Promise(r => setTimeout(r, ms));
            const searchBox = document.querySelector('div[contenteditable="true"][data-tab="3"], div[role="textbox"][aria-label*="Search" i], div[title*="Search" i]');
            if (!searchBox) return { ok: false, error: 'WhatsApp Web search box not ready (please scan QR / wait for load).' };
            searchBox.focus();
            document.execCommand('selectAll', false, null);
            document.execCommand('insertText', false, ${JSON.stringify(contact)});
            await sleep(950);
            const rows = Array.from(document.querySelectorAll('#pane-side [role="listitem"], #pane-side span[title]'));
            let target = rows.find(el => ((el.getAttribute('title') || el.innerText || '').toLowerCase().includes(q)));
            if (!target) return { ok: false, error: 'Contact not found: ' + ${JSON.stringify(contact)} };
            const clickable = target.closest('[role="listitem"]') || target;
            clickable.click();
            await sleep(550);
            return { ok: true, chat: target.getAttribute('title') || contact };
          })()`);
          if (!picked.ok) {
            sendPet({ mode: 'error', status: 'WA err' }, true);
            return picked;
          }
        }

        // Step 2: Type & Send message inside compose box
        const sent = await win.webContents.executeJavaScript(`(async () => {
          const sleep = (ms) => new Promise(r => setTimeout(r, ms));
          await sleep(400);
          const box = document.querySelector('footer div[contenteditable="true"], div[contenteditable="true"][data-tab="10"]');
          if (!box) return { ok: false, error: 'WhatsApp message box not found (open a chat or finish QR login).' };
          box.focus();
          if (!box.innerText.trim()) {
            document.execCommand('insertText', false, ${JSON.stringify(msg)});
            await sleep(250);
          }
          const sendBtn = document.querySelector('button[aria-label="Send"], span[data-icon="send"]')?.closest('button') || document.querySelector('span[data-icon="send"]');
          if (sendBtn) { sendBtn.click(); return { ok: true, sent: true, via: 'button' }; }
          box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          return { ok: true, sent: true, via: 'enter' };
        })()`);
        sendPet({ mode: sent.ok ? 'done' : 'error', status: sent.ok ? 'WA sent!' : 'WA err' }, true);
        return { connector: 'whatsapp', contact: contact || phone, ...sent };
      }

      // read_chats / read_updates
      const win = getOrOpenConnectedWin('whatsapp', !connectedWindows.has('whatsapp') ? 'https://web.whatsapp.com' : '', 'WHATSAPP');
      await waitLoad(win, 2200, 10000);
      const chats = await win.webContents.executeJavaScript(`(() => {
        const items = Array.from(document.querySelectorAll('#pane-side [role="listitem"]')).slice(0, 12);
        return items.map(el => {
          const text = (el.innerText || '').replace(/\\n+/g, ' | ').trim();
          const unreadEl = el.querySelector('[aria-label*="unread" i], span[data-testid="icon-unread-count"]');
          return { preview: text.slice(0, 160), unread: Boolean(unreadEl) };
        });
      })()`);
      sendPet({ mode: 'done', status: `WA: ${chats.length} chats` }, true);
      return { ok: true, connector: 'whatsapp', count: chats.length, chats };
    }
    case 'email_assistant': {
      const act = String(args.action || 'read_inbox').toLowerCase();
      const provider = String(args.provider || 'gmail').toLowerCase();
      const query = String(args.query || '').trim();
      const isUnreadSearch = act === 'mark_all_read';
      const url = provider === 'outlook'
        ? 'https://outlook.live.com/mail/0/'
        : query
        ? `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(query)}`
        : isUnreadSearch
        ? 'https://mail.google.com/mail/u/0/#search/is%3Aunread'
        : 'https://mail.google.com/mail/u/0/#inbox';

      const petLabel =
        act === 'mark_all_read' ? 'Marking all read…'
        : act === 'mark_all_unread' ? 'Marking unread…'
        : act === 'delete_all_emails' || act === 'delete_by_query' ? 'Deleting emails…'
        : `Reading ${provider}…`;
      sendPet({ mode: 'working', status: petLabel }, true);

      const needNav = !connectedWindows.has(provider) || act === 'read_inbox' || act === 'mark_all_read' || (act === 'delete_by_query' && Boolean(query)) || (act === 'delete_all_emails');
      const win = getOrOpenConnectedWin(provider, needNav ? url : '', provider.toUpperCase());
      await new Promise((resolve) => {
        let done = false;
        const fin = () => { if (!done) { done = true; resolve(); } };
        win.webContents.once('did-finish-load', () => setTimeout(fin, 1800));
        setTimeout(fin, 8500);
      });

      if (act === 'mark_all_read' || act === 'mark_all_unread' || act === 'delete_all_emails' || act === 'delete_by_query') {
        const selectAllMatches = Boolean(args.allPages !== false && (act === 'mark_all_read' || act === 'delete_all_emails' || act === 'delete_by_query'));
        const res = await win.webContents.executeJavaScript(`(async () => {
          const sleep = (ms) => new Promise(r => setTimeout(r, ms));
          const act = ${JSON.stringify(act)};
          const useAllPages = ${JSON.stringify(selectAllMatches)};

          const clickReal = (el) => {
            if (!el) return false;
            try {
              const r = el.getBoundingClientRect();
              const opts = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
              ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(t => el.dispatchEvent(new MouseEvent(t, opts)));
              return true;
            } catch {
              try { el.click(); return true; } catch { return false; }
            }
          };

          if (location.host.includes('mail.google.com')) {
            // Step 1: Click top Select-All checkbox
            const selAll = document.querySelector('div[aria-label="Select"] span[role="checkbox"], span[role="checkbox"][aria-label*="Select" i], div[gh="tm"] span[role="checkbox"]');
            if (!selAll) return { ok: false, error: 'Gmail Select-All checkbox not found (sign in or check if folder is empty).' };
            clickReal(selAll);
            await sleep(600);

            // Step 2: If Gmail shows "Select all X conversations that match this search", click it for TRUE all-pages action!
            if (useAllPages) {
              const bannerSpan = Array.from(document.querySelectorAll('span[role="link"], span, a')).find(el =>
                /select all .* (conversations|messages)/i.test((el.innerText || '').trim())
              );
              if (bannerSpan) {
                clickReal(bannerSpan);
                await sleep(450);
              }
            }

            // Step 3: Click exact toolbar action button
            const regex =
              act === 'mark_all_read' ? /^mark as read$/i
              : act === 'mark_all_unread' ? /^mark as unread$/i
              : /^delete$/i;

            const actionBtn = Array.from(document.querySelectorAll('div[role="button"], button')).find(b => {
              const r = b.getBoundingClientRect();
              if (r.width < 8 || r.height < 8) return false;
              const lbl = (b.getAttribute('aria-label') || b.getAttribute('data-tooltip') || b.innerText || '').trim();
              return regex.test(lbl);
            });
            if (!actionBtn) {
              return { ok: false, error: 'Action button not found (' + act + ') — inbox may already be empty or already read.' };
            }
            clickReal(actionBtn);
            await sleep(700);

            // Step 4: Handle Gmail "Confirm bulk action" OK button if shown!
            const okBtn = Array.from(document.querySelectorAll('button, div[role="button"]')).find(b =>
              /^(ok|confirm)$/i.test((b.innerText || '').trim()) && b.closest('[role="alertdialog"], [role="dialog"]')
            );
            if (okBtn) { clickReal(okBtn); await sleep(600); }

            return { ok: true, provider: 'gmail', action: act, allPages: useAllPages, note: act.startsWith('delete') ? 'Moved emails to Trash (recoverable for 30 days).' : 'Updated emails successfully.' };
          } else {
            // Outlook Web
            const selAll = document.querySelector('button[aria-label*="Select all" i], div[aria-label*="Select all" i], [role="checkbox"][aria-label*="Select all" i]');
            if (selAll) { clickReal(selAll); await sleep(550); }
            const regex =
              act === 'mark_all_read' ? /mark (all )?as read/i
              : act === 'mark_all_unread' ? /mark (all )?as unread/i
              : /delete|empty folder/i;
            const actionBtn = Array.from(document.querySelectorAll('button, [role="menuitem"]')).find(b => {
              const lbl = (b.getAttribute('aria-label') || b.innerText || '').trim();
              return regex.test(lbl);
            });
            if (!actionBtn) return { ok: false, error: 'Outlook Web button not found (' + act + ').' };
            clickReal(actionBtn);
            await sleep(600);
            const okBtn = Array.from(document.querySelectorAll('button')).find(b => /^(ok|delete|confirm|yes)$/i.test((b.innerText || '').trim()) && b.closest('[role="dialog"]'));
            if (okBtn) { clickReal(okBtn); await sleep(500); }
            return { ok: true, provider: 'outlook', action: act, note: act.startsWith('delete') ? 'Moved emails to Deleted Items.' : 'Updated emails successfully.' };
          }
        })()`);
        sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? (act.startsWith('delete') ? 'Moved to Trash' : act === 'mark_all_unread' ? 'Marked unread' : 'All marked read') : 'Mail err' }, true);
        return res;
      }

      const emails = await win.webContents.executeJavaScript(`(() => {
        if (location.host.includes('mail.google.com')) {
          return Array.from(document.querySelectorAll('tr.zA')).slice(0, ${Math.min(25, Number(args.limit) || 20)}).map(tr => ({
            unread: tr.classList.contains('zE'),
            sender: (tr.querySelector('.yW .zF, .yW .yP')?.innerText || '').trim(),
            subject: (tr.querySelector('.bog')?.innerText || '').trim(),
            snippet: (tr.querySelector('.y2')?.innerText || '').replace(/^\\s*-\\s*/, '').trim().slice(0, 120),
            time: (tr.querySelector('.xW')?.innerText || '').trim(),
          }));
        }
        return Array.from(document.querySelectorAll('[role="option"], [role="row"]')).slice(0, 18).map(r => ({
          preview: (r.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 180),
        })).filter(x => x.preview.length > 10);
      })()`);
      sendPet({ mode: 'done', status: `${emails.length} emails` }, true);
      return { ok: true, provider, count: emails.length, emails };
    }
    case 'daily_brief': {
      sendPet({ mode: 'working', status: 'Checking updates…' }, true);
      const vault = readVault().connectors || {};
      const report = { emails: [], whatsappUnread: [], calendarNote: '' };
      const tasks = [];

      if (vault.gmail?.signedIn || connectedWindows.has('gmail')) {
        tasks.push((async () => {
          try {
            const w = getOrOpenConnectedWin('gmail', !connectedWindows.has('gmail') ? 'https://mail.google.com/mail/u/0/#inbox' : '', 'GMAIL');
            await new Promise((r) => setTimeout(r, 1500));
            const rows = await w.webContents.executeJavaScript(`Array.from(document.querySelectorAll('tr.zA')).slice(0, 12).map(tr => ({ unread: tr.classList.contains('zE'), sender: (tr.querySelector('.yW .zF, .yW .yP')?.innerText || '').trim(), subject: (tr.querySelector('.bog')?.innerText || '').trim() }))`);
            report.emails = rows;
          } catch {}
        })());
      }
      if (vault.whatsapp?.signedIn || connectedWindows.has('whatsapp')) {
        tasks.push((async () => {
          try {
            const w = getOrOpenConnectedWin('whatsapp', !connectedWindows.has('whatsapp') ? 'https://web.whatsapp.com' : '', 'WHATSAPP');
            await new Promise((r) => setTimeout(r, 1500));
            const chats = await w.webContents.executeJavaScript(`Array.from(document.querySelectorAll('#pane-side [role="listitem"]')).slice(0, 10).map(el => ({ preview: (el.innerText || '').replace(/\\n+/g, ' | ').trim().slice(0, 140), unread: Boolean(el.querySelector('[aria-label*="unread" i], span[data-testid="icon-unread-count"]')) }))`);
            report.whatsappUnread = chats.filter((c) => c.unread);
          } catch {}
        })());
      }
      await Promise.all(tasks);
      sendPet({ mode: 'done', status: 'Brief ready' }, true);
      return { ok: true, checkedApps: Object.keys(vault).filter((k) => vault[k]?.signedIn), ...report };
    }
    case 'focus_window': {
      sendPet({ mode: 'working', status: `Focus ${String(args.name || '').slice(0, 10)}` }, true);
      yieldMainWindow();
      return pc.focusWindow(args.name);
    }
    case 'manage_file': {
      sendPet({ mode: 'working', status: `File: ${args.action || ''}` }, true);
      const res = await pc.manageFile(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? (args.action === 'organize' ? `Sorted ${res.movedCount}` : args.action === 'search' ? `Found ${res.count}` : 'File ok') : 'File err' }, true);
      return res;
    }
    case 'alarm_reminder': {
      sendPet({ mode: 'working', status: args.action === 'list' ? 'Reminders…' : 'Setting alarm…' }, true);
      const res = assistant ? assistant.handleAlarmReminder(args) : { ok: false, error: 'Assistant core not ready' };
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? (args.action === 'list' ? `${res.count} active` : 'Alarm set!') : 'Alarm err' }, true);
      return res;
    }
    case 'schedule_meeting': {
      sendPet({ mode: 'working', status: 'Scheduling…' }, true);
      yieldMainWindow();
      const res = assistant ? await assistant.scheduleMeeting(args) : { ok: false, error: 'Assistant core not ready' };
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Meeting set!' : 'Meet err' }, true);
      return res;
    }
    case 'get_weather_location': {
      sendPet({ mode: 'working', status: 'Weather…' }, true);
      const res = assistant ? await assistant.getWeatherAndLocation(args || {}) : { ok: false, error: 'Assistant core not ready' };
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok && res.weather ? `${res.weather.tempC}°C ${res.location.city.slice(0, 8)}` : 'Loc ready' }, true);
      return res;
    }
    case 'ui_elements': {
      sendPet({ mode: 'thinking', status: 'Scanning UI…' }, true);
      return pc.uiElements(args);
    }
    case 'click_element': {
      sendPet({ mode: 'working', status: `Click: ${String(args.name || '').slice(0, 10)}` }, true);
      const res = await pc.clickElement(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Clicked' : 'Not found' }, true);
      return res;
    }
    case 'sleep_ultron': {
      sendPet({ mode: 'idle', status: 'So raha hoon…' }, true);
      logLine('sleep_ultron requested');
      return { ok: true, sleeping: true, note: 'Live session closing after goodbye line.' };
    }
    case 'windows_setting': {
      const act = String(args.action || '').toLowerCase();
      sendPet({ mode: 'working', status: (act === 'close_all_windows' || act === 'go_home' || act === 'home_close_all') ? 'Closing all…' : (act === 'close_video' || act === 'video_stop') ? 'Stop video…' : act === 'close_active_window' ? 'Close win…' : act === 'app_close' ? `Closing ${String(args.value || '').slice(0, 8)}` : `Setting…` }, true);
      if (act === 'close_all_windows' || act === 'close_all' || act === 'go_home' || act === 'home_close_all') {
        let closedInternal = 0;
        for (const [cid, w] of Array.from(connectedWindows.entries())) {
          if (w && !w.isDestroyed()) { w.close(); closedInternal++; }
          connectedWindows.delete(cid);
        }
        const ext = await pc.windowsSetting(args);
        if (!ext.ok) return ext;
        const totalClosed = closedInternal + (Number(ext.closedCount) || 0);
        logLine(`windows_setting ${act} internal=${closedInternal} external=${Number(ext.closedCount) || 0}`);
        sendPet({ mode: 'done', status: act === 'go_home' || act === 'home_close_all' ? 'Home clean!' : `Closed ${totalClosed}` }, true);
        return { ok: true, action: act, closedConnected: closedInternal, closedExternal: Number(ext.closedCount) || 0, totalClosed, minimizedToHome: Boolean(ext.minimizedToHome) };
      }
      if (act === 'app_close') {
        const needle = String(args.value || '').toLowerCase().trim();
        let closedInternal = 0;
        if (needle) {
          for (const [cid, w] of Array.from(connectedWindows.entries())) {
            const title = w && !w.isDestroyed() ? String(w.getTitle() || '').toLowerCase() : '';
            if (cid.includes(needle) || needle.includes(cid) || (title && title.includes(needle))) {
              if (w && !w.isDestroyed()) { w.close(); closedInternal++; }
              connectedWindows.delete(cid);
            }
          }
        }
        if (closedInternal > 0) {
          sendPet({ mode: 'done', status: `Closed ${needle}` }, true);
          return { ok: true, closed: args.value, count: closedInternal, source: 'ultron-window' };
        }
      }
      if (act.endsWith('_open')) yieldMainWindow();
      const res = await pc.windowsSetting(args);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Done' : 'Set err' }, true);
      return res;
    }
    case 'scroll': return pc.scrollWheel(args.delta);
    case 'type_text': return pc.typeText(args.text);
    case 'press_hotkey': return pc.pressHotkey(args.keys);
    case 'open_app': {
      const tgt = String(args.target || '');
      sendPet({ mode: 'working', status: `Open ${tgt.slice(0, 10)}` }, true);
      yieldMainWindow();
      const res = await pc.openTarget(tgt);
      // Force newly launched app right ON TOP of ULTRON!
      setTimeout(() => {
        if (tgt && !/^https?:/i.test(tgt)) pc.focusWindow(tgt.replace(/\.exe$/i, '')).catch(() => {});
      }, 450);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? `Opened ${tgt.slice(0, 9)}` : 'Open err' }, true);
      return res;
    }
    case 'run_command': {
      sendPet({ mode: 'working', status: 'Running cmd…' }, true);
      const res = await pc.runShell(args.command);
      sendPet({ mode: res.ok ? 'done' : 'error', status: res.ok ? 'Cmd done' : 'Cmd err' }, true);
      return res;
    }
    case 'list_files': return pc.listFiles(args.path);
    case 'read_file': return pc.readFileText(args.path);
    case 'write_file': return pc.writeFileText(args.path, args.content);
    case 'get_system_info': return pc.getSystemInfo();
    case 'get_open_windows': return { ok: true, windows: await pc.getOpenWindows() };
    default: return { ok: false, error: `Unknown tool: ${tool}` };
  }
});

ipcMain.handle('ultron:update-check', () => updater ? updater.checkAndAutoDownload(true) : null);
ipcMain.handle('ultron:update-install', () => updater ? updater.installNow() : { ok: false, error: 'Updater unavailable' });
ipcMain.handle('ultron:get-version', () => app.getVersion());
ipcMain.handle('ultron:get-live-context', async (_e, opts) => {
  if (!assistant) return { ok: false, summary: new Date().toString() };
  return assistant.getWeatherAndLocation(opts || {});
});

app.whenReady().then(() => {
  logLine(`App ready v${app.getVersion()} electron=${process.versions.electron}`);
  createWindow();
  registerShortcuts();
  updater = createAutoUpdater({ app, getMainWindow: () => mainWindow, logLine });
  assistant = createAssistantCore({
    app,
    logLine,
    onAlert: (alert) => {
      sendPet({ mode: 'speaking', status: String(alert.label || 'Reminder!').slice(0, 14) }, true);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('ultron:reminder-fire', alert);
      }
    },
  });
  assistant.startScheduler();
  // Warm up location + weather cache in background right on boot!
  setTimeout(() => assistant?.getWeatherAndLocation({}).catch(() => {}), 1800);
  // Auto-check GitHub Releases 5s after launch & every 15 minutes (auto-downloads silently!)
  setTimeout(() => updater?.checkAndAutoDownload(false), 5000);
  setInterval(() => updater?.checkAndAutoDownload(false), 15 * 60 * 1000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  try { assistant?.stopScheduler(); } catch {}
  try { pc.disposeWorker(); } catch {}
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
