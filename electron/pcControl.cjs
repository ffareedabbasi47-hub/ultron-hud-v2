const { execFile, exec, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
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
            if (payload === 'OK') {
              entry.resolve({ ok: true });
            } else if (payload.startsWith('B64:')) {
              entry.resolve({ ok: true, value: Buffer.from(payload.slice(4), 'base64').toString('utf8') });
            } else {
              entry.resolve({ ok: false, error: payload });
            }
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

  // Pre-compile ALL Win32 + UI Automation assemblies ONCE at startup!
  // Makes clicks, button scanning, focus & settings ~20x faster (~30-80ms instead of 1.5-2.5s)!
  const bootstrap = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class UInput {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@ -ErrorAction SilentlyContinue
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
      setTimeout(check, 15);
    };
    check();
  });
}

async function runFastValue(cmd, timeoutMs = 6500) {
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
    const wrapped = `try { $rVal = & { ${cmd} } | Out-String; $rVal = ($rVal -replace '\\r?\\n', ' ').Trim(); Write-Output "__ULTRON_RES__${id}|OK" } catch { Write-Output "__ULTRON_RES__${id}|$($_.Exception.Message)" }\n`;
    // Note: use dedicated prefix so arbitrary stdout JSON returns intact
    const b64Wrap = `try { $__out = (& { ${cmd} } | Out-String).Trim(); $__b = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($__out)); Write-Output "__ULTRON_RES__${id}|B64:$__b" } catch { Write-Output "__ULTRON_RES__${id}|$($_.Exception.Message)" }\n`;
    void wrapped;
    try {
      p.stdin.write(b64Wrap);
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      resolve({ ok: false, error: err.message });
    }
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
  const r = await runFastValue(`$p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like '*${safe}*' -or $_.MainWindowTitle -like '*${safe}*') } | Select-Object -First 1; if (-not $p) { throw 'Window not found' }; [UInput]::ShowWindow($p.MainWindowHandle, 9) | Out-Null; [UInput]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; "$($p.ProcessName)|$($p.MainWindowTitle)"`, 5000);
  return r.ok ? { ok: true, window: r.value } : { ok: false, error: r.error || `Window not found: ${name}` };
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
    ? `[UInput]::SetCursorPos($px, $py) | Out-Null; Start-Sleep -Milliseconds 110; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0); Start-Sleep -Milliseconds 30; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`
    : `[UInput]::SetCursorPos($px, $py) | Out-Null; Start-Sleep -Milliseconds 110; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`;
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
    // If Gemini accidentally passes a YouTube search results URL to open_app, resolve & auto-play the actual video!
    try {
      const u = new URL(raw);
      if (/(^|\.)youtube\.com$/i.test(u.hostname) && u.pathname === '/results') {
        const sq = u.searchParams.get('search_query');
        if (sq && sq.trim()) {
          return await playVideo({ query: sq.trim(), platform: 'youtube' });
        }
      }
    } catch {}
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

// =========================================================================
// REAL WINDOWS UI AUTOMATION (Know EVERY button, toggle, tab, input on screen!)
// =========================================================================
function runPsTemp(script, timeoutMs = 15000) {
  const tmpPs1 = path.join(os.tmpdir(), `ultron_ui_${Date.now()}_${Math.floor(Math.random() * 9999)}.ps1`);
  try { fs.writeFileSync(tmpPs1, '\uFEFF' + script, 'utf8'); }
  catch (err) { return Promise.resolve({ ok: false, stdout: '', stderr: err.message }); }
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1],
      { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        try { fs.unlinkSync(tmpPs1); } catch {}
        resolve({ ok: !err, stdout: String(stdout || '').trim(), stderr: String(stderr || (err ? err.message : '')).trim() });
      }
    );
  });
}

async function uiElements({ windowName = '', query = '', maxItems = 80 } = {}) {
  const safeWin = String(windowName || '').replace(/'/g, "''");
  const safeQuery = String(query || '').toLowerCase().replace(/'/g, "''");
  const limit = Math.max(10, Math.min(120, Number(maxItems) || 80));
  const cmd = `$sw = [UInput]::GetSystemMetrics(0); $sh = [UInput]::GetSystemMetrics(1); if ($sw -le 0) { $sw = 1920 }; if ($sh -le 0) { $sh = 1080 }; $root = [System.Windows.Automation.AutomationElement]::RootElement; $targetWin = $null; if ('${safeWin}') { $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition); foreach ($w in $wins) { if ($w.Current.Name -like '*${safeWin}*') { $targetWin = $w; break } } }; if (-not $targetWin) { $fg = [UInput]::GetForegroundWindow(); if ($fg -ne [IntPtr]::Zero) { $targetWin = [System.Windows.Automation.AutomationElement]::FromHandle($fg) } }; if (-not $targetWin) { '[]' } else { $wantTypes = @('Button','CheckBox','RadioButton','TabItem','MenuItem','Hyperlink','Edit','ComboBox','ListItem','ToggleButton','SplitButton'); $all = $targetWin.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition); $out = New-Object System.Collections.Generic.List[object]; $q = '${safeQuery}'; foreach ($el in $all) { if ($out.Count -ge ${limit}) { break }; try { $name = [string]$el.Current.Name; if (-not $name -or $name.Trim() -eq '') { continue }; $ct = $el.Current.ControlType.ProgrammaticName -replace '^ControlType\\.', ''; if ($wantTypes -notcontains $ct) { continue }; if ($el.Current.IsOffscreen) { continue }; if ($q -and -not $name.ToLower().Contains($q)) { continue }; $rect = $el.Current.BoundingRectangle; if ($rect.Width -lt 4 -or $rect.Height -lt 4) { continue }; $cx = [int][Math]::Round($rect.Left + $rect.Width / 2); $cy = [int][Math]::Round($rect.Top + $rect.Height / 2); $nx = [int][Math]::Round(($cx / $sw) * 1000); $ny = [int][Math]::Round(($cy / $sh) * 1000); $out.Add([pscustomobject]@{ name = $name.Trim(); type = $ct; x = $cx; y = $cy; nx = $nx; ny = $ny }) } catch {} }; @{ window = [string]$targetWin.Current.Name; screenW = $sw; screenH = $sh; count = $out.Count; elements = $out } | ConvertTo-Json -Depth 4 -Compress }`;
  const r = await runFastValue(cmd, 9000);
  if (!r.ok || !r.value) return { ok: false, error: r.error || 'UI inspection failed' };
  try { return { ok: true, ...JSON.parse(r.value) }; }
  catch { return { ok: false, error: 'Failed to parse UI elements', raw: r.value.slice(0, 500) }; }
}

async function clickElement({ name = '', windowName = '', controlType = '' } = {}) {
  const safeName = String(name || '').trim().toLowerCase().replace(/'/g, "''");
  const safeWin = String(windowName || '').replace(/'/g, "''");
  const safeType = String(controlType || '').toLowerCase().replace(/'/g, "''");
  if (!safeName) return { ok: false, error: 'Element name is required' };
  const cmd = `$root = [System.Windows.Automation.AutomationElement]::RootElement; $targetWin = $null; if ('${safeWin}') { $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition); foreach ($w in $wins) { if ($w.Current.Name -like '*${safeWin}*') { $targetWin = $w; break } } }; if (-not $targetWin) { $fg = [UInput]::GetForegroundWindow(); if ($fg -ne [IntPtr]::Zero) { $targetWin = [System.Windows.Automation.AutomationElement]::FromHandle($fg) } }; if (-not $targetWin) { throw 'No active window found' }; $all = $targetWin.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition); $best = $null; $q = '${safeName}'; $wantCt = '${safeType}'; foreach ($el in $all) { try { $n = ([string]$el.Current.Name).Trim(); if (-not $n) { continue }; $ct = ($el.Current.ControlType.ProgrammaticName -replace '^ControlType\\.', '').ToLower(); if ($wantCt -and $ct -ne $wantCt) { continue }; if ($el.Current.IsOffscreen) { continue }; $nl = $n.ToLower(); if ($nl -eq $q) { $best = $el; break }; if (-not $best -and $nl.Contains($q)) { $best = $el } } catch {} }; if (-not $best) { throw "UI element not found: ${safeName}" }; $elName = [string]$best.Current.Name; $method = 'click'; try { $inv = $null; if ($best.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$inv)) { $inv.Invoke(); $method = 'invoke' } elseif ($best.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$inv)) { $inv.Toggle(); $method = 'toggle' } elseif ($best.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$inv)) { $inv.Select(); $method = 'select' } else { throw 'fallback' } } catch { $rect = $best.Current.BoundingRectangle; $cx = [int][Math]::Round($rect.Left + $rect.Width / 2); $cy = [int][Math]::Round($rect.Top + $rect.Height / 2); [UInput]::SetCursorPos($cx, $cy) | Out-Null; Start-Sleep -Milliseconds 15; [UInput]::mouse_event(0x0002,0,0,0,0); [UInput]::mouse_event(0x0004,0,0,0,0); $method = "mouse($cx,$cy)" }; @{ clicked = $elName; window = [string]$targetWin.Current.Name; method = $method } | ConvertTo-Json -Compress`;
  const r = await runFastValue(cmd, 9000);
  if (!r.ok || !r.value) return { ok: false, error: r.error || `Element not found: ${name}` };
  try { return { ok: true, ...JSON.parse(r.value) }; }
  catch { return { ok: true, result: r.value }; }
}

// =========================================================================
// REAL WINDOWS SYSTEM SETTINGS CONTROL (Direct APIs + Registry + ms-settings:)
// =========================================================================
async function windowsSetting({ action = '', value = '' } = {}) {
  const act = String(action || '').toLowerCase().trim();
  const val = String(value ?? '').trim();

  const deepLinks = {
    wifi_open: 'ms-settings:network-wifi',
    network_open: 'ms-settings:network-status',
    bluetooth_open: 'ms-settings:bluetooth',
    airplane_open: 'ms-settings:network-airplanemode',
    display_open: 'ms-settings:display',
    sound_open: 'ms-settings:sound',
    battery_open: 'ms-settings:batterysaver',
    power_open: 'ms-settings:powersleep',
    apps_open: 'ms-settings:appsfeatures',
    storage_open: 'ms-settings:storagesense',
    updates_open: 'ms-settings:windowsupdate',
    windows_update: 'ms-settings:windowsupdate',
    privacy_open: 'ms-settings:privacy',
    mic_privacy: 'ms-settings:privacy-microphone',
    camera_privacy: 'ms-settings:privacy-webcam',
    notifications_open: 'ms-settings:notifications',
    personalization_open: 'ms-settings:personalization',
    background_open: 'ms-settings:personalization-background',
    colors_open: 'ms-settings:colors',
    lockscreen_open: 'ms-settings:lockscreen',
    date_time_open: 'ms-settings:dateandtime',
    language_open: 'ms-settings:regionlanguage',
    mouse_open: 'ms-settings:mousetouchpad',
    startup_open: 'ms-settings:startupapps',
    defender_open: 'windowsdefender:',
    settings_open: 'ms-settings:',
  };

  if (deepLinks[act]) {
    await shell.openExternal(deepLinks[act]);
    return { ok: true, action: act, opened: deepLinks[act] };
  }

  if (act === 'dark_mode' || act === 'light_mode' || act === 'theme_toggle') {
    const mode = act === 'dark_mode' ? '0' : act === 'light_mode' ? '1' : val.toLowerCase() === 'off' || val.toLowerCase() === 'light' ? '1' : val.toLowerCase() === 'on' || val.toLowerCase() === 'dark' ? '0' : 'toggle';
    const cmd = `$path = 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'; $cur = (Get-ItemProperty -Path $path -Name AppsUseLightTheme -ErrorAction SilentlyContinue).AppsUseLightTheme; $next = if ('${mode}' -eq 'toggle') { if ($cur -eq 1) { 0 } else { 1 } } else { [int]'${mode}' }; Set-ItemProperty -Path $path -Name AppsUseLightTheme -Value $next -Type DWord; Set-ItemProperty -Path $path -Name SystemUsesLightTheme -Value $next -Type DWord; if ($next -eq 0) { 'DARK' } else { 'LIGHT' }`;
    const r = await runFastValue(cmd, 5000);
    return r.ok ? { ok: true, action: act, theme: r.value } : { ok: false, error: r.error };
  }

  if (act === 'brightness_set') {
    const lvl = Math.max(0, Math.min(100, Math.round(Number(val) || 70)));
    const r = await runFastValue(`(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1, ${lvl}); '${lvl}'`, 5000);
    return r.ok ? { ok: true, action: act, brightness: lvl } : { ok: false, error: r.error || 'Brightness control not supported on external monitor' };
  }

  if (act === 'volume_up' || act === 'volume_down' || act === 'mute_toggle') {
    const steps = Math.max(1, Math.min(25, Number(val) || 5));
    const vk = act === 'mute_toggle' ? 173 : act === 'volume_up' ? 175 : 174;
    const repeat = act === 'mute_toggle' ? 1 : steps;
    const r = await runFast(`$wsh = New-Object -ComObject WScript.Shell; 1..${repeat} | ForEach-Object { $wsh.SendKeys([char]${vk}) }`, 6000);
    return { ok: r.ok, action: act, steps: repeat, error: r.error };
  }

  if (act === 'volume_set') {
    const pct = Math.max(0, Math.min(100, Math.round(Number(val) || 50)));
    const stepsUp = Math.round(pct / 2);
    const r = await runFast(`$wsh = New-Object -ComObject WScript.Shell; 1..50 | ForEach-Object { $wsh.SendKeys([char]174) }; 1..${stepsUp} | ForEach-Object { $wsh.SendKeys([char]175) }`, 6000);
    return r.ok ? { ok: true, action: act, volumePercent: pct } : { ok: false, error: r.error };
  }

  if (act === 'show_desktop' || act === 'minimize_all') {
    const r = await runFast(`(New-Object -ComObject Shell.Application).MinimizeAll()`);
    return { ok: r.ok, action: act };
  }

  if (act === 'lock') {
    const r = await runFast(`rundll32.exe user32.dll,LockWorkStation`);
    return { ok: r.ok, action: 'lock' };
  }

  if (act === 'wallpaper_set') {
    const safePath = String(val || '').replace(/'/g, "''");
    if (!safePath || !fs.existsSync(val)) return { ok: false, error: `Image not found: ${val}` };
    const r = await runPsTemp(`Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class WP { [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni); }'; [WP]::SystemParametersInfo(20, 0, '${safePath}', 3) | Out-Null; Write-Output 'OK'`, 8000);
    return r.ok ? { ok: true, action: act, wallpaper: val } : { ok: false, error: r.stderr };
  }

  if (act === 'clipboard_get') {
    const r = await runFastValue(`Get-Clipboard -Raw`, 4000);
    return r.ok ? { ok: true, text: (r.value || '').slice(0, 6000) } : { ok: false, error: r.error };
  }

  if (act === 'clipboard_set') {
    const safe = String(val || '').replace(/'/g, "''");
    const r = await runFast(`Set-Clipboard -Value '${safe}'`, 4000);
    return r.ok ? { ok: true, length: val.length } : { ok: false, error: r.error };
  }

  if (act === 'close_all_windows' || act === 'close_all') {
    const r = await runFastValue(`$skip = @('ULTRON','explorer','dwm','TextInputHost','ApplicationFrameHost','SearchHost','ShellExperienceHost','StartMenuExperienceHost','SystemSettings'); $closed = 0; Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle.Trim() -ne '' -and ($skip -notcontains $_.ProcessName) } | ForEach-Object { if ($_.CloseMainWindow()) { $closed++ } }; "$closed"`, 6000);
    return r.ok ? { ok: true, action: act, closedCount: Number(r.value) || 0 } : { ok: false, error: r.error };
  }

  if (act === 'app_close') {
    const aliases = {
      word: 'winword', 'ms word': 'winword',
      excel: 'excel', 'ms excel': 'excel',
      ppt: 'powerpnt', powerpoint: 'powerpnt', 'ms powerpoint': 'powerpnt',
      vscode: 'code', 'vs code': 'code',
      chrome: 'chrome', 'google chrome': 'chrome',
      edge: 'msedge',
      notepad: 'notepad',
      calculator: 'CalculatorApp', calc: 'CalculatorApp',
      spotify: 'spotify', whatsapp: 'whatsapp',
      outlook: 'outlook', paint: 'mspaint',
      explorer: 'explorer', terminal: 'WindowsTerminal',
    };
    const key = val.toLowerCase().replace(/\.exe$/i, '').trim();
    const mapped = aliases[key] || key;
    const safe = mapped.replace(/'/g, "''");
    if (!safe) return { ok: false, error: 'App name required' };
    const r = await runFastValue(`$procs = Get-Process | Where-Object { $_.ProcessName -ne 'ULTRON' -and ($_.ProcessName -like '*${safe}*' -or ($_.MainWindowTitle -and $_.MainWindowTitle -like '*${safe}*')) }; if (-not $procs) { throw 'App not running' }; $cnt = 0; foreach ($p in $procs) { if ($p.CloseMainWindow()) { $cnt++ } }; if ($cnt -eq 0) { $procs | Stop-Process -Force -ErrorAction SilentlyContinue; $cnt = @($procs).Count }; "$cnt"`, 5000);
    return r.ok ? { ok: true, closed: val, count: Number(r.value) || 1 } : { ok: false, error: r.error };
  }

  return { ok: false, error: `Unknown windows_setting action: ${action}` };
}

function disposeWorker() {
  try {
    if (worker && !worker.killed) worker.kill();
  } catch {}
  worker = null;
  workerReady = false;
  for (const [, entry] of pending) {
    clearTimeout(entry.timer);
    entry.resolve({ ok: false, error: 'Shutdown' });
  }
  pending.clear();
}

function fetchYouTubeViaInnerTube(query) {
  return new Promise((resolve) => {
    const body = JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250101.00.00',
          hl: 'en',
          gl: 'IN',
        },
      },
      query,
    });
    const req = https.request(
      'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'en-IN,en;q=0.9',
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
          if (data.length > 3500000) res.destroy();
        });
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            const sections = json?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
            for (const s of sections) {
              const items = s?.itemSectionRenderer?.contents || [];
              for (const it of items) {
                const vr = it?.videoRenderer;
                if (vr?.videoId && /^[a-zA-Z0-9_-]{11}$/.test(vr.videoId)) {
                  const title = Array.isArray(vr.title?.runs)
                    ? vr.title.runs.map((r) => r.text || '').join('').trim()
                    : (vr.title?.simpleText || query);
                  const channel = vr.ownerText?.runs?.[0]?.text || '';
                  return resolve({ id: vr.videoId, title: title || query, channel, source: 'innertube' });
                }
              }
            }
          } catch {}
          resolve(null);
        });
      }
    );
    req.setTimeout(6500, () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
    req.write(body);
    req.end();
  });
}

function fetchYouTubeViaHtml(searchUrl, query) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const req = https.get(
      searchUrl,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'en-IN,en;q=0.9',
        },
      },
      (res) => {
        let html = '';
        res.on('data', (chunk) => {
          html += chunk;
          const vrMatch = html.match(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/);
          if (vrMatch) {
            const idx = vrMatch.index || 0;
            const snippet = html.slice(idx, idx + 1500);
            const titleM = snippet.match(/"title":\{"runs":\[\{"text":"([^"]{1,160})"\}/);
            res.destroy();
            return done({ id: vrMatch[1], title: titleM ? titleM[1] : query, source: 'html' });
          }
          // YouTube desktop <head> alone exceeds 850KB — allow up to 2.8MB!
          if (html.length > 2800000) res.destroy();
        });
        res.on('close', () => {
          if (settled) return;
          const vr = html.match(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/);
          const anyId = vr || html.match(/"watchEndpoint":\{"videoId":"([a-zA-Z0-9_-]{11})"/);
          if (anyId) {
            const idx = anyId.index || 0;
            const snippet = html.slice(idx, idx + 1500);
            const titleM = snippet.match(/"title":\{"runs":\[\{"text":"([^"]{1,160})"\}/);
            return done({ id: anyId[1], title: titleM ? titleM[1] : query, source: 'html' });
          }
          done(null);
        });
      }
    );
    req.setTimeout(7500, () => { req.destroy(); done(null); });
    req.on('error', () => done(null));
  });
}

async function fetchYouTubeFirstVideoId(query) {
  // 1) Primary: clean InnerTube JSON API (fast, skips ads/channels/playlists, immune to HTML bloat)
  const viaApi = await fetchYouTubeViaInnerTube(query);
  if (viaApi?.id) return viaApi;
  // 2) Fallback: full desktop search HTML (up to 2.8MB, early exit on first videoRenderer)
  const desktopUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const viaHtml = await fetchYouTubeViaHtml(desktopUrl, query);
  if (viaHtml?.id) return viaHtml;
  // 3) Fallback: lightweight mobile search HTML
  const mobileUrl = `https://m.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  return fetchYouTubeViaHtml(mobileUrl, query);
}

async function playVideo({ query = '', platform = 'youtube' } = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, error: 'Video name or search query is required.' };

  if (String(platform).toLowerCase() === 'local') {
    const exts = new Set(['.mp4', '.mkv', '.webm', '.mov', '.avi', '.wmv']);
    const dirs = [path.join(os.homedir(), 'Videos'), path.join(os.homedir(), 'Downloads'), path.join(os.homedir(), 'Desktop')];
    const needle = q.toLowerCase();
    for (const d of dirs) {
      try {
        const match = fs.readdirSync(d).find((f) => exts.has(path.extname(f).toLowerCase()) && f.toLowerCase().includes(needle));
        if (match) {
          const full = path.join(d, match);
          await shell.openPath(full);
          return { ok: true, platform: 'local', path: full, title: match, playing: true };
        }
      } catch {}
    }
  }

  // Auto-resolve FIRST real YouTube videoId and launch direct watch+autoplay URL!
  const hit = await fetchYouTubeFirstVideoId(q);
  if (hit?.id) {
    const watchUrl = `https://www.youtube.com/watch?v=${hit.id}&autoplay=1`;
    await shell.openExternal(watchUrl);
    return { ok: true, platform: 'youtube', videoId: hit.id, title: hit.title, channel: hit.channel || '', source: hit.source, url: watchUrl, playing: true };
  }
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  await shell.openExternal(searchUrl);
  return { ok: true, platform: 'youtube', url: searchUrl, playing: false, fallbackSearch: true, note: 'Could not auto-resolve direct video ID; opened search results.' };
}

module.exports = {
  disposeWorker,
  playVideo,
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
  uiElements,
  clickElement,
  windowsSetting,
  getSystemInfo,
  getOpenWindows,
  officeWord,
  officeExcel,
  officePowerPoint,
};
