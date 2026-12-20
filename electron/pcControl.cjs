const { execFile, exec, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { shell } = require('electron');
const { officeWord, officeExcel, officePowerPoint } = require('./officeSkills.cjs');

function escapeSendKeys(text) {
  return String(text).replace(/([+^%~(){}[\]])/g, '{$1}');
}

let worker = null;
let workerReady = false;
let reqId = 1;
const pending = new Map();
let stdoutBuf = '';

function initWorker() {
  if (worker && !worker.killed) return worker;
  workerReady = false;
  stdoutBuf = '';

  const p = spawn(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'],
    { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
  );

  p.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    let nl;
    while ((nl = stdoutBuf.indexOf('\n')) >= 0) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (line.startsWith('__ULTRON_RES__')) {
        const rest = line.slice('__ULTRON_RES__'.length);
        const sep = rest.indexOf('|');
        if (sep > 0) {
          const id = rest.slice(0, sep);
          const payload = rest.slice(sep + 1);
          const entry = pending.get(id);
          if (entry) {
            pending.delete(id);
            clearTimeout(entry.timer);
            entry.resolve({ ok: payload === 'OK', error: payload === 'OK' ? undefined : payload });
          }
        }
      } else if (line === '__ULTRON_READY__') {
        workerReady = true;
      }
    }
  });

  p.on('exit', () => {
    workerReady = false;
    worker = null;
    for (const [, entry] of pending) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: 'Worker restarted' });
    }
    pending.clear();
  });

  // Pre-compile DPI-AWARE Win32 mouse/keyboard helpers ONCE at startup!
  // Calling SetProcessDPIAware() guarantees EXACT pixel clicks on 125%/150%/200% Windows scaling!
  const bootstrap = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class UInput {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
}
"@
[UInput]::SetProcessDPIAware() | Out-Null
Write-Output "__ULTRON_READY__"
`;
  try {
    p.stdin.write(bootstrap + '\n');
  } catch {
    // ignore
  }
  worker = p;
  return p;
}

initWorker();

function waitWorkerReady(maxWaitMs = 3000) {
  return new Promise((resolve) => {
    if (workerReady) return resolve(true);
    const start = Date.now();
    const check = () => {
      if (workerReady || Date.now() - start >= maxWaitMs) return resolve(workerReady);
      setTimeout(check, 40);
    };
    check();
  });
}

async function runFast(cmd, timeoutMs = 6000) {
  initWorker();
  await waitWorkerReady(3000);
  return new Promise((resolve) => {
    const p = initWorker();
    const id = String(reqId++);
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false, error: 'Fast worker timeout' });
    }, timeoutMs);
    pending.set(id, { resolve, timer });
    const wrapped = `try { ${cmd}; Write-Output "__ULTRON_RES__${id}|OK" } catch { Write-Output "__ULTRON_RES__${id}|$($_.Exception.Message)" }\n`;
    try {
      p.stdin.write(wrapped);
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      resolve({ ok: false, error: err.message });
    }
  });
}

function runPowerShell(script, timeoutMs = 30000) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: String(stdout || '').slice(0, 10000),
          stderr: String(stderr || (err ? err.message : '')).slice(0, 4000),
          exitCode: err && typeof err.code === 'number' ? err.code : err ? 1 : 0,
        });
      }
    );
  });
}

function resolveDocPath(filePath, defaultName) {
  if (filePath && String(filePath).trim()) return path.resolve(String(filePath).trim());
  return path.join(os.homedir(), 'Desktop', defaultName);
}

// =========================================================================
// MS OFFICE STUDIO SKILLS moved to electron/officeSkills.cjs
// (Pro Word / Excel Dashboard / 16:9 PowerPoint Designer + Live Foreground + Verified Save)
// =========================================================================

async function focusWindow(name) {
  const safe = String(name || '').replace(/'/g, "''");
  if (!safe) return { ok: false, error: 'Window name required' };
  const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class UFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@ -ErrorAction SilentlyContinue
$p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like '*${safe}*' -or $_.MainWindowTitle -like '*${safe}*') } | Select-Object -First 1
if (-not $p) { throw "Window not found: ${safe}" }
[UFocus]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
[UFocus]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
Write-Output "$($p.ProcessName)|$($p.MainWindowTitle)"
`;
  const r = await runPowerShell(ps, 6000);
  return r.ok
    ? { ok: true, window: r.stdout.trim() }
    : { ok: false, error: r.stderr || `Window not found: ${name}` };
}

function manageFile({ action, targetPath, destPath }) {
  try {
    const home = os.homedir();
    const norm = (p) => {
      const s = String(p || '').trim().replace(/^%USERPROFILE%/i, home).replace(/^~(?=[\\/]|$)/, home);
      if (!s) return '';
      if (!path.isAbsolute(s) && !s.includes('/') && !s.includes('\\')) return path.join(home, 'Desktop', s);
      return path.resolve(s);
    };
    const act = String(action || '').toLowerCase();
    const src = norm(targetPath);
    const dst = norm(destPath);
    if (!src) return { ok: false, error: 'targetPath is required' };
    if (act === 'mkdir') {
      fs.mkdirSync(src, { recursive: true });
      return { ok: true, action: 'mkdir', path: src };
    }
    if (act === 'copy') {
      if (!dst) return { ok: false, error: 'destPath required for copy' };
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.cpSync(src, dst, { recursive: true });
      return { ok: true, action: 'copy', from: src, to: dst };
    }
    if (act === 'move' || act === 'rename') {
      if (!dst) return { ok: false, error: 'destPath required for move/rename' };
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.renameSync(src, dst);
      return { ok: true, action: act, from: src, to: dst };
    }
    if (act === 'delete') {
      fs.rmSync(src, { recursive: true, force: true });
      return { ok: true, action: 'delete', path: src };
    }
    if (act === 'reveal') {
      shell.showItemInFolder(src);
      return { ok: true, action: 'reveal', path: src };
    }
    if (act === 'exists') {
      const exists = fs.existsSync(src);
      const sizeKB = exists && fs.statSync(src).isFile() ? Math.round((fs.statSync(src).size / 1024) * 10) / 10 : undefined;
      return { ok: true, exists, path: src, sizeKB };
    }
    return { ok: false, error: `Unknown file action: ${action}` };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

let prevCpu = os.cpus();
function getCpuPercent() {
  const curr = os.cpus();
  let idleDiff = 0;
  let totalDiff = 0;
  for (let i = 0; i < curr.length; i++) {
    const a = prevCpu[i]?.times;
    const b = curr[i]?.times;
    if (!a || !b) continue;
    const tA = a.user + a.nice + a.sys + a.idle + a.irq;
    const tB = b.user + b.nice + b.sys + b.idle + b.irq;
    idleDiff += b.idle - a.idle;
    totalDiff += tB - tA;
  }
  prevCpu = curr;
  if (totalDiff <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

async function getOpenWindows() {
  const ps = `
Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle.Trim() -ne '' } |
  Select-Object -Unique ProcessName, MainWindowTitle |
  ConvertTo-Json -Compress
`;
  const r = await runPowerShell(ps, 6000);
  if (!r.ok || !r.stdout.trim()) return [];
  try {
    const parsed = JSON.parse(r.stdout);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list
      .filter((x) => x && x.ProcessName && x.ProcessName.toLowerCase() !== 'ultron')
      .slice(0, 12)
      .map((x) => ({ name: String(x.ProcessName), title: String(x.MainWindowTitle) }));
  } catch {
    return [];
  }
}

function getSystemInfo() {
  const total = os.totalmem() / 1024 ** 3;
  const free = os.freemem() / 1024 ** 3;
  return {
    platform: process.platform,
    hostname: os.hostname(),
    username: os.userInfo().username,
    totalMemGB: +total.toFixed(1),
    usedMemGB: +(total - free).toFixed(1),
    freeMemGB: +free.toFixed(1),
    memPercent: Math.round(((total - free) / total) * 100),
    cpuPercent: getCpuPercent(),
    cpus: os.cpus().length,
    uptimeMin: Math.floor(os.uptime() / 60),
    homeDir: os.homedir(),
    workerReady,
  };
}

// DPI-AWARE coordinate move/click using TRUE physical monitor pixels (SM_CXSCREEN / SM_CYSCREEN)!
async function moveMouse(x, y, normalized = false) {
  const xv = Number(x) || 0;
  const yv = Number(y) || 0;
  const cmd = normalized
    ? `$px = [int][math]::Round((${xv} / 1000.0) * [UInput]::GetSystemMetrics(0)); $py = [int][math]::Round((${yv} / 1000.0) * [UInput]::GetSystemMetrics(1)); [UInput]::SetCursorPos($px, $py) | Out-Null`
    : `[UInput]::SetCursorPos(${Math.round(xv)}, ${Math.round(yv)}) | Out-Null`;
  const r = await runFast(cmd);
  return { ok: r.ok, x: xv, y: yv, normalized, error: r.error };
}

async function clickAt(x, y, button = 'left', isDouble = false, normalized = false) {
  const xv = Number(x) || 0;
  const yv = Number(y) || 0;
  const down = button === 'right' ? '0x0008' : button === 'middle' ? '0x0020' : '0x0002';
  const up = button === 'right' ? '0x0010' : button === 'middle' ? '0x0040' : '0x0004';
  const pos = normalized
    ? `$px = [int][math]::Round((${xv} / 1000.0) * [UInput]::GetSystemMetrics(0)); $py = [int][math]::Round((${yv} / 1000.0) * [UInput]::GetSystemMetrics(1));`
    : `$px = ${Math.round(xv)}; $py = ${Math.round(yv)};`;
  const clickSeq = isDouble
    ? `[UInput]::SetCursorPos($px, $py) | Out-Null; Start-Sleep -Milliseconds 15; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0); Start-Sleep -Milliseconds 20; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`
    : `[UInput]::SetCursorPos($px, $py) | Out-Null; Start-Sleep -Milliseconds 15; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`;
  const r = await runFast(`${pos} ${clickSeq}`);
  return { ok: r.ok, x: xv, y: yv, normalized, button, double: isDouble, error: r.error };
}

async function scrollWheel(delta = -360) {
  const d = Math.round(Number(delta) || -360);
  const r = await runFast(`[UInput]::mouse_event(0x0800, 0, 0, ${d}, 0)`);
  return { ok: r.ok, delta: d };
}

async function typeText(text) {
  const safe = escapeSendKeys(text).replace(/'/g, "''");
  const r = await runFast(`[System.Windows.Forms.SendKeys]::SendWait('${safe}')`, 8000);
  return { ok: r.ok, typedLength: String(text).length, error: r.error };
}

async function pressHotkey(keys) {
  const safe = String(keys || '').replace(/'/g, "''");
  const r = await runFast(`[System.Windows.Forms.SendKeys]::SendWait('${safe}')`);
  return { ok: r.ok, keys, error: r.error };
}

async function openTarget(target) {
  const raw = String(target || '').trim();
  if (!raw) return { ok: false, error: 'Empty target' };

  if (/^https?:\/\//i.test(raw)) {
    await shell.openExternal(raw);
    return { ok: true, opened: raw, kind: 'url' };
  }

  const aliases = {
    chrome: 'chrome',
    'google chrome': 'chrome',
    google: 'https://www.google.com',
    youtube: 'https://www.youtube.com',
    gmail: 'https://mail.google.com',
    github: 'https://github.com',
    chatgpt: 'https://chatgpt.com',
    instagram: 'https://www.instagram.com',
    whatsapp: 'whatsapp:',
    word: 'winword',
    'ms word': 'winword',
    excel: 'excel',
    'ms excel': 'excel',
    powerpoint: 'powerpnt',
    'ms powerpoint': 'powerpnt',
    ppt: 'powerpnt',
    outlook: 'outlook',
    edge: 'msedge',
    vscode: 'code',
    'vs code': 'code',
    code: 'code',
    notepad: 'notepad',
    calculator: 'calc',
    calc: 'calc',
    explorer: 'explorer',
    'file explorer': 'explorer',
    files: 'explorer',
    desktop: path.join(os.homedir(), 'Desktop'),
    downloads: path.join(os.homedir(), 'Downloads'),
    documents: path.join(os.homedir(), 'Documents'),
    terminal: 'wt',
    cmd: 'cmd',
    powershell: 'powershell',
    spotify: 'spotify:',
    settings: 'ms-settings:',
    paint: 'mspaint',
    taskmanager: 'taskmgr',
    'task manager': 'taskmgr',
  };

  const mapped = aliases[raw.toLowerCase()] || raw;
  if (mapped.endsWith(':')) {
    await shell.openExternal(mapped);
    return { ok: true, opened: mapped, kind: 'protocol' };
  }

  return new Promise((resolve) => {
    exec(`start "" "${mapped.replace(/"/g, '')}"`, { windowsHide: true }, (err) => {
      if (err) {
        shell.openPath(mapped).then((resErr) => {
          resolve({ ok: !resErr, opened: mapped, error: resErr || undefined });
        });
      } else {
        resolve({ ok: true, opened: mapped, kind: 'app' });
      }
    });
  });
}

async function runShell(command) {
  const cmd = String(command || '').trim();
  if (!cmd) return { ok: false, error: 'Empty command' };
  return runPowerShell(cmd, 25000);
}

function listFiles(dirPath) {
  try {
    const resolved = dirPath && dirPath.trim() ? path.resolve(dirPath) : os.homedir();
    const entries = fs.readdirSync(resolved, { withFileTypes: true }).slice(0, 120);
    return {
      ok: true,
      path: resolved,
      items: entries.map((e) => ({ name: e.name, type: e.isDirectory() ? 'dir' : 'file' })),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function readFileText(filePath) {
  try {
    const resolved = path.resolve(filePath);
    const content = fs.readFileSync(resolved, 'utf-8').slice(0, 12000);
    return { ok: true, path: resolved, content };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function writeFileText(filePath, content) {
  try {
    const raw = String(filePath || '').trim().replace(/^%USERPROFILE%/i, os.homedir()).replace(/^~(?=[\\/]|$)/, os.homedir());
    const resolved = !path.isAbsolute(raw) && !raw.includes('/') && !raw.includes('\\')
      ? path.join(os.homedir(), 'Desktop', raw || `ULTRON_${Date.now()}.txt`)
      : path.resolve(raw);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, String(content || ''), 'utf-8');
    return { ok: true, path: resolved, bytes: Buffer.byteLength(String(content || ''), 'utf-8') };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  moveMouse,
  clickAt,
  scrollWheel,
  typeText,
  pressHotkey,
  openTarget,
  runShell,
  listFiles,
  readFileText,
  writeFileText,
  manageFile,
  focusWindow,
  getSystemInfo,
  getOpenWindows,
  officeWord,
  officeExcel,
  officePowerPoint,
};
