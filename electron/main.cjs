const { app, BrowserWindow, ipcMain, globalShortcut, safeStorage, desktopCapturer, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const pc = require('./pcControl.cjs');

let mainWindow = null;
let savedBounds = null;

// Prevent silent Windows GPU/driver hangs so ULTRON always opens fast and reliably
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
    // ignore dialog failure
  }
});

// Single-instance lock so double-clicking always focuses the running window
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

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const winW = Math.min(1360, Math.max(1024, width - 80));
  const winH = Math.min(820, Math.max(660, height - 80));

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

  // Guarantee window is always shown cleanly even if ready-to-show is delayed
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
    logLine(`did-finish-load URL=${mainWindow.webContents.getURL()} TITLE=${mainWindow.getTitle()}`);
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    logLine(`did-fail-load code=${code} desc=${desc} url=${url}`);
    dialog.showErrorBox('ULTRON Load Error', `Failed to load UI (${code}): ${desc}`);
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logLine(`render-process-gone reason=${details.reason} exitCode=${details.exitCode}`);
  });

  mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) {
      logLine(`console[L${level}] ${message} (${sourceId}:${line})`);
    }
  });

  // Handle Escape cleanly ONLY when ULTRON is focused (never hijacks other Windows apps)
  mainWindow.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      mainWindow.webContents.send('ultron:hotkey', 'kill');
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    logLine(`Loading devUrl=${devUrl}`);
    mainWindow.loadURL(devUrl);
  } else {
    const htmlPath = path.join(__dirname, '..', 'dist', 'index.html');
    logLine(`Loading htmlPath=${htmlPath} exists=${fs.existsSync(htmlPath)}`);
    mainWindow.loadFile(htmlPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerShortcuts() {
  try {
    const ok1 = globalShortcut.register('Alt+Space', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('ultron:hotkey', 'summon');
      }
    });
    const ok2 = globalShortcut.register('Alt+Shift+X', () => {
      if (mainWindow) {
        mainWindow.webContents.send('ultron:hotkey', 'kill');
      }
    });
    logLine(`Shortcuts registered: Alt+Space=${ok1} Alt+Shift+X=${ok2}`);
  } catch (err) {
    logLine(`Shortcut register warning: ${err.message}`);
  }
}

// Window Controls
ipcMain.handle('ultron:window-control', (_event, action) => {
  if (!mainWindow) return false;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  } else if (action === 'close') mainWindow.close();
  return true;
});

ipcMain.handle('ultron:set-mini-mode', (_event, mini) => {
  if (!mainWindow) return false;
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  if (mini) {
    savedBounds = mainWindow.getBounds();
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setSize(360, 118, true);
    mainWindow.setPosition(width - 384, height - 140, true);
  } else {
    mainWindow.setAlwaysOnTop(false);
    if (savedBounds) mainWindow.setBounds(savedBounds, true);
    else {
      mainWindow.setSize(Math.min(1360, width - 80), Math.min(820, height - 80), true);
      mainWindow.center();
    }
  }
  return true;
});

ipcMain.handle('ultron:set-always-on-top', (_event, onTop) => {
  if (!mainWindow) return false;
  mainWindow.setAlwaysOnTop(Boolean(onTop), 'floating');
  return true;
});

// Encrypted Local Gemini Key Vault
ipcMain.handle('ultron:vault-save-key', (_event, apiKey) => {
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

// Screen Capture & Display Info
ipcMain.handle('ultron:capture-screen', async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1280, height: 720 },
    });
    if (!sources.length) return null;
    return sources[0].thumbnail.toDataURL();
  } catch {
    return null;
  }
});

ipcMain.handle('ultron:get-display-size', () => {
  const d = screen.getPrimaryDisplay();
  return { width: d.size.width, height: d.size.height, scaleFactor: d.scaleFactor };
});

// Full Local Windows PC Pilot Automation Bridge (direct execution)
ipcMain.handle('ultron:pc-exec', async (_event, payload) => {
  const { tool, args = {} } = payload || {};
  switch (tool) {
    case 'capture_screen': {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1280, height: 720 },
      });
      const d = screen.getPrimaryDisplay();
      return sources.length
        ? { ok: true, dataUrl: sources[0].thumbnail.toDataURL(), width: d.size.width, height: d.size.height }
        : { ok: false, error: 'No screen source found' };
    }
    case 'move_mouse':
      return pc.moveMouse(args.x, args.y);
    case 'click_at':
      return pc.clickAt(args.x, args.y, args.button || 'left', Boolean(args.double));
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
  logLine('All windows closed, quitting.');
  if (process.platform !== 'darwin') app.quit();
});
