const { execFile, exec, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { shell } = require('electron');

function escapeSendKeys(text) {
  return String(text).replace(/([+^%~(){}[\]])/g, '{$1}');
}

// Persistent warm PowerShell worker so Win32 mouse/keyboard/hotkey execute in ~30-60ms
// instead of spawning powershell.exe + compiling Add-Type (~1200ms) on every single action!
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

  // Pre-compile Win32 + SendKeys helpers ONCE at boot for <50ms actions!
  const bootstrap = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class UInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);
}
"@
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

// Warm up worker immediately when module loads
initWorker();

function runFast(cmd, timeoutMs = 4000) {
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

function runPowerShell(script, timeoutMs = 20000) {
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

async function moveMouse(x, y) {
  const xi = Math.round(Number(x) || 0);
  const yi = Math.round(Number(y) || 0);
  const r = await runFast(`[UInput]::SetCursorPos(${xi}, ${yi}) | Out-Null`);
  return { ok: r.ok, x: xi, y: yi, error: r.error };
}

async function clickAt(x, y, button = 'left', isDouble = false) {
  const xi = Math.round(Number(x) || 0);
  const yi = Math.round(Number(y) || 0);
  const down = button === 'right' ? '0x0008' : button === 'middle' ? '0x0020' : '0x0002';
  const up = button === 'right' ? '0x0010' : button === 'middle' ? '0x0040' : '0x0004';
  const cmd = isDouble
    ? `[UInput]::SetCursorPos(${xi}, ${yi}) | Out-Null; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0); Start-Sleep -Milliseconds 35; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`
    : `[UInput]::SetCursorPos(${xi}, ${yi}) | Out-Null; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`;
  const r = await runFast(cmd);
  return { ok: r.ok, x: xi, y: yi, button, double: isDouble, error: r.error };
}

async function scrollWheel(delta = -360) {
  const d = Math.round(Number(delta) || -360);
  const r = await runFast(`[UInput]::mouse_event(0x0800, 0, 0, ${d}, 0)`);
  return { ok: r.ok, delta: d };
}

async function typeText(text) {
  const safe = escapeSendKeys(text).replace(/'/g, "''");
  const r = await runFast(`[System.Windows.Forms.SendKeys]::SendWait('${safe}')`, 6000);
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
    edge: 'msedge',
    vscode: 'code',
    'vs code': 'code',
    notepad: 'notepad',
    calculator: 'calc',
    calc: 'calc',
    explorer: 'explorer',
    files: 'explorer',
    terminal: 'wt',
    cmd: 'cmd',
    powershell: 'powershell',
    spotify: 'spotify:',
    settings: 'ms-settings:',
    whatsapp: 'whatsapp:',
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
    const resolved = path.resolve(filePath);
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
  getSystemInfo,
  getOpenWindows,
};
