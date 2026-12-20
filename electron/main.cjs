const { app, BrowserWindow, ipcMain, globalShortcut, safeStorage, desktopCapturer, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const pc = require('./pcControl.cjs');

let mainWindow = null;
let savedBounds = null;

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
  const winW = Math.min(1360, Math.max(1080, width - 80));
  const winH = Math.min(820, Math.max(680, height - 80));

  mainWindow = new BrowserWindow({
    width: winW,
    height: winH,
    minWidth: 320,
    minHeight: 100,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerShortcuts() {
  globalShortcut.register('Alt+Space', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('ultron:hotkey', 'summon');
    }
  });

  globalShortcut.register('Escape', () => {
    if (mainWindow && mainWindow.isFocused()) {
      mainWindow.webContents.send('ultron:hotkey', 'kill');
    }
  });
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
