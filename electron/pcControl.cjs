const { execFile, exec, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { shell } = require('electron');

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
// REAL MS OFFICE SKILLS (Word, Excel, PowerPoint via Native Windows COM)
// =========================================================================
async function officeWord({ filePath, title = 'Document', content = '', append = false, openAfter = true }) {
  const outPath = resolveDocPath(filePath, `ULTRON_${Date.now()}.docx`).replace(/'/g, "''");
  const safeTitle = String(title || '').replace(/'/g, "''");
  const safeBody = String(content || '').replace(/'/g, "''");
  const openExisting = append && fs.existsSync(outPath.replace(/''/g, "'"));

  const ps = `
$ErrorActionPreference = 'Stop'
$word = New-Object -ComObject Word.Application
$word.Visible = ${openAfter ? '$true' : '$false'}
${openExisting ? `$doc = $word.Documents.Open('${outPath}')` : `$doc = $word.Documents.Add()`}
$sel = $word.Selection
${openExisting ? `$sel.EndKey(6) | Out-Null; $sel.TypeParagraph()` : ''}
${safeTitle ? `$sel.Font.Size = 18; $sel.Font.Bold = 1; $sel.TypeText('${safeTitle}'); $sel.TypeParagraph(); $sel.Font.Size = 11; $sel.Font.Bold = 0;` : ''}
$sel.TypeText('${safeBody}')
$doc.SaveAs2('${outPath}')
${openAfter ? '' : '$doc.Close(); $word.Quit();'}
Write-Output "SAVED:${outPath}"
`;
  const r = await runPowerShell(ps, 35000);
  if (r.ok) return { ok: true, app: 'Word', path: outPath.replace(/''/g, "'"), opened: Boolean(openAfter) };
  // Honest fallback if MS Word isn't installed
  return { ok: false, app: 'Word', error: r.stderr || 'Microsoft Word COM unavailable (is MS Office installed?)' };
}

async function officeExcel({ filePath, sheetName = 'Sheet1', rows = [], openAfter = true }) {
  const outPath = resolveDocPath(filePath, `ULTRON_${Date.now()}.xlsx`).replace(/'/g, "''");
  const tmpJson = path.join(os.tmpdir(), `ultron_xlsx_${Date.now()}.json`);
  const normalizedRows = Array.isArray(rows) ? rows : [];
  fs.writeFileSync(tmpJson, JSON.stringify(normalizedRows), 'utf-8');
  const safeJson = tmpJson.replace(/'/g, "''");
  const safeSheet = String(sheetName || 'Sheet1').replace(/'/g, "''");

  const ps = `
$ErrorActionPreference = 'Stop'
$data = Get-Content -Raw -Path '${safeJson}' -Encoding UTF8 | ConvertFrom-Json
$excel = New-Object -ComObject Excel.Application
$excel.Visible = ${openAfter ? '$true' : '$false'}
$excel.DisplayAlerts = $false
$wb = $excel.Workbooks.Add()
$ws = $wb.Worksheets.Item(1)
$ws.Name = '${safeSheet}'
for ($r = 0; $r -lt $data.Count; $r++) {
  $row = $data[$r]
  for ($c = 0; $c -lt $row.Count; $c++) {
    $val = [string]$row[$c]
    if ($val.StartsWith('=')) {
      $ws.Cells.Item($r + 1, $c + 1).Formula = $val
    } else {
      $ws.Cells.Item($r + 1, $c + 1).Value2 = $row[$c]
    }
    if ($r -eq 0) { $ws.Cells.Item(1, $c + 1).Font.Bold = $true }
  }
}
$ws.Columns.AutoFit() | Out-Null
$wb.SaveAs('${outPath}')
${openAfter ? '' : '$wb.Close(); $excel.Quit();'}
Remove-Item -Path '${safeJson}' -Force -ErrorAction SilentlyContinue
Write-Output "SAVED:${outPath}"
`;
  const r = await runPowerShell(ps, 40000);
  if (r.ok) return { ok: true, app: 'Excel', path: outPath.replace(/''/g, "'"), rowCount: normalizedRows.length, opened: Boolean(openAfter) };
  try { fs.unlinkSync(tmpJson); } catch {}
  return { ok: false, app: 'Excel', error: r.stderr || 'Microsoft Excel COM unavailable (is MS Office installed?)' };
}

async function officePowerPoint({ filePath, slides = [], openAfter = true }) {
  const outPath = resolveDocPath(filePath, `ULTRON_${Date.now()}.pptx`).replace(/'/g, "''");
  const tmpJson = path.join(os.tmpdir(), `ultron_pptx_${Date.now()}.json`);
  const normalizedSlides = Array.isArray(slides) && slides.length ? slides : [{ title: 'Presentation', body: 'Created by ULTRON' }];
  fs.writeFileSync(tmpJson, JSON.stringify(normalizedSlides), 'utf-8');
  const safeJson = tmpJson.replace(/'/g, "''");

  const ps = `
$ErrorActionPreference = 'Stop'
$slides = Get-Content -Raw -Path '${safeJson}' -Encoding UTF8 | ConvertFrom-Json
$ppt = New-Object -ComObject PowerPoint.Application
$ppt.Visible = [Microsoft.Office.Core.MsoTriState]::msoTrue
$pres = $ppt.Presentations.Add()
for ($i = 0; $i -lt $slides.Count; $i++) {
  $layout = if ($i -eq 0) { 1 } else { 2 }
  $slide = $pres.Slides.Add($i + 1, $layout)
  $sTitle = [string]$slides[$i].title
  $sBody = [string]$slides[$i].body
  $slide.Shapes.Title.TextFrame.TextRange.Text = $sTitle
  if ($slide.Shapes.Count -ge 2) {
    $slide.Shapes.Item(2).TextFrame.TextRange.Text = $sBody
  }
}
$pres.SaveAs('${outPath}')
${openAfter ? '' : '$pres.Close(); $ppt.Quit();'}
Remove-Item -Path '${safeJson}' -Force -ErrorAction SilentlyContinue
Write-Output "SAVED:${outPath}"
`;
  const r = await runPowerShell(ps, 45000);
  if (r.ok) return { ok: true, app: 'PowerPoint', path: outPath.replace(/''/g, "'"), slideCount: normalizedSlides.length, opened: Boolean(openAfter) };
  try { fs.unlinkSync(tmpJson); } catch {}
  return { ok: false, app: 'PowerPoint', error: r.stderr || 'Microsoft PowerPoint COM unavailable (is MS Office installed?)' };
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
    ? `[UInput]::SetCursorPos($px, $py) | Out-Null; Start-Sleep -Milliseconds 40; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0); Start-Sleep -Milliseconds 45; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`
    : `[UInput]::SetCursorPos($px, $py) | Out-Null; Start-Sleep -Milliseconds 40; [UInput]::mouse_event(${down},0,0,0,0); [UInput]::mouse_event(${up},0,0,0,0)`;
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
  officeWord,
  officeExcel,
  officePowerPoint,
};
