const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const REPO_OWNER = 'ffareedabbasi47-hub';
const REPO_NAME = 'ultron-hud-v2';

function compareVersions(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function fetchJson(url, maxRedirects = 4) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'ULTRON-AutoUpdater', Accept: 'application/vnd.github+json' } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
          res.resume();
          return resolve(fetchJson(res.headers.location, maxRedirects - 1));
        }
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`GitHub API HTTP ${res.statusCode}`));
          }
          try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
        });
      }
    );
    req.setTimeout(12000, () => { req.destroy(new Error('Update check timed out')); });
    req.on('error', reject);
  });
}

function downloadFileWithProgress(url, destPath, onProgress, maxRedirects = 6) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'ULTRON-AutoUpdater' } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
          res.resume();
          return resolve(downloadFileWithProgress(res.headers.location, destPath, onProgress, maxRedirects - 1));
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`Download failed (HTTP ${res.statusCode})`));
        }
        const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
        let received = 0;
        let lastEmit = 0;
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        const out = fs.createWriteStream(destPath);
        res.on('data', (chunk) => {
          received += chunk.length;
          const now = Date.now();
          if (now - lastEmit > 220 || (total && received >= total)) {
            lastEmit = now;
            const percent = total ? Math.min(100, Math.round((received / total) * 100)) : 0;
            onProgress?.({ percent, receivedMB: +(received / 1048576).toFixed(1), totalMB: +(total / 1048576).toFixed(1) });
          }
        });
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => resolve({ ok: true, path: destPath, size: received }));
        });
        out.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch {}
          reject(err);
        });
      }
    );
    req.setTimeout(180000, () => { req.destroy(new Error('Download timed out')); });
    req.on('error', reject);
  });
}

function createAutoUpdater({ app, getMainWindow, logLine }) {
  let state = {
    status: 'idle', // idle | checking | available | downloading | ready | up-to-date | error
    currentVersion: app.getVersion(),
    latestVersion: '',
    releaseNotes: '',
    releaseUrl: '',
    downloadUrl: '',
    installerPath: '',
    percent: 0,
    receivedMB: 0,
    totalMB: 0,
    message: '',
  };
  let downloading = false;

  const emit = (patch) => {
    state = { ...state, ...patch };
    const win = getMainWindow?.();
    if (win && !win.isDestroyed()) {
      win.webContents.send('ultron:update-status', state);
    }
    return state;
  };

  async function checkAndAutoDownload(manual = false) {
    if (downloading) return state;
    try {
      emit({ status: 'checking', message: 'Checking GitHub releases…' });
      const data = await fetchJson(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`);
      const tag = String(data?.tag_name || '').trim();
      const latestVer = tag.replace(/^v/i, '');
      const assets = Array.isArray(data?.assets) ? data.assets : [];
      const exeAsset = assets.find((a) => /ULTRON-.*-Setup\.exe$/i.test(String(a?.name || ''))) || assets.find((a) => /\.exe$/i.test(String(a?.name || '')));

      if (!latestVer || compareVersions(latestVer, app.getVersion()) <= 0) {
        return emit({
          status: 'up-to-date',
          latestVersion: latestVer || app.getVersion(),
          message: manual ? `You're on the latest version (v${app.getVersion()})` : '',
        });
      }

      if (!exeAsset?.browser_download_url) {
        return emit({
          status: 'available',
          latestVersion: latestVer,
          releaseUrl: String(data?.html_url || ''),
          releaseNotes: String(data?.body || '').slice(0, 600),
          message: `v${latestVer} available on GitHub`,
        });
      }

      const destDir = path.join(os.tmpdir(), 'ultron-auto-update');
      const installerPath = path.join(destDir, String(exeAsset.name));
      const expectedSize = Number(exeAsset.size || 0);

      // Skip re-downloading if this exact installer is already completely downloaded on disk (prevents EBUSY!)
      try {
        if (fs.existsSync(installerPath) && expectedSize > 0 && fs.statSync(installerPath).size === expectedSize) {
          logLine?.(`AutoUpdater: reusing cached ${installerPath}`);
          return emit({
            status: 'ready',
            latestVersion: latestVer,
            releaseUrl: String(data?.html_url || ''),
            releaseNotes: String(data?.body || '').slice(0, 600),
            installerPath,
            percent: 100,
            receivedMB: +(expectedSize / 1048576).toFixed(1),
            totalMB: +(expectedSize / 1048576).toFixed(1),
            message: `v${latestVer} ready — click Restart & Update!`,
          });
        }
      } catch {}

      downloading = true;
      emit({
        status: 'downloading',
        latestVersion: latestVer,
        releaseUrl: String(data?.html_url || ''),
        releaseNotes: String(data?.body || '').slice(0, 600),
        downloadUrl: String(exeAsset.browser_download_url),
        installerPath,
        percent: 0,
        receivedMB: 0,
        totalMB: +(Number(exeAsset.size || 0) / 1048576).toFixed(1),
        message: `Downloading v${latestVer}…`,
      });
      logLine?.(`AutoUpdater: downloading ${exeAsset.name}`);

      await downloadFileWithProgress(String(exeAsset.browser_download_url), installerPath, (prog) => {
        emit({
          status: 'downloading',
          percent: prog.percent,
          receivedMB: prog.receivedMB,
          totalMB: prog.totalMB,
          message: `Downloading v${latestVer} (${prog.percent}%)`,
        });
      });

      downloading = false;
      logLine?.(`AutoUpdater: ready ${installerPath}`);
      return emit({
        status: 'ready',
        percent: 100,
        installerPath,
        message: `v${latestVer} downloaded — click Restart & Update!`,
      });
    } catch (err) {
      downloading = false;
      logLine?.(`AutoUpdater error: ${err.message}`);
      return emit({ status: 'error', message: manual ? `Update check failed: ${err.message}` : '' });
    }
  }

  function installNow() {
    if (!state.installerPath || !fs.existsSync(state.installerPath)) {
      return { ok: false, error: 'Installer not found' };
    }
    try {
      const instPath = state.installerPath;
      const exePath = process.execPath;
      const installDir = path.dirname(exePath);
      const logPath = path.join(app.getPath('userData'), 'ultron.log');
      const scriptPath = path.join(os.tmpdir(), 'ultron-auto-update', 'apply-update.ps1');
      fs.mkdirSync(path.dirname(scriptPath), { recursive: true });

      const esc = (s) => String(s || '').replace(/'/g, "''");
      // Dedicated .ps1 trampoline: waits for ALL ULTRON processes & stale setups to exit,
      // passes explicit /S /D=<installDir> (unquoted last arg per NSIS spec!), logs exit code,
      // verifies install, cleans old cached setups, and relaunches the updated ULTRON.exe!
      const psScript = [
        `$ErrorActionPreference = 'Continue'`,
        `$log = '${esc(logPath)}'`,
        `function L($m) { try { Add-Content -Path $log -Value ("[" + (Get-Date).ToUniversalTime().ToString("o") + "] UPDATER_PS: " + $m) -Encoding UTF8 } catch {} }`,
        `$inst = '${esc(instPath)}'`,
        `$exe = '${esc(exePath)}'`,
        `$dir = '${esc(installDir)}'`,
        `$targetPid = ${process.pid}`,
        `L "start inst=$inst dir=$dir pid=$targetPid"`,
        `# 1) Wait for main + child ULTRON processes to exit cleanly`,
        `for ($i = 0; $i -lt 20; $i++) {`,
        `  $alive = @(Get-Process -Name 'ULTRON' -ErrorAction SilentlyContinue)`,
        `  if ($alive.Count -eq 0) { break }`,
        `  if ($i -eq 8) { L "force-stopping $($alive.Count) lingering ULTRON procs"; $alive | Stop-Process -Force -ErrorAction SilentlyContinue }`,
        `  Start-Sleep -Milliseconds 500`,
        `}`,
        `# 2) Clear any stale hung ULTRON-*-Setup installers from earlier runs`,
        `$oldSetups = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^ULTRON-.*-Setup' })`,
        `if ($oldSetups.Count -gt 0) { L "stopping $($oldSetups.Count) stale setup procs"; $oldSetups | Stop-Process -Force -ErrorAction SilentlyContinue }`,
        `Start-Sleep -Milliseconds 1500`,
        `# 3) Run NSIS silently with explicit /D=$dir (MUST be unquoted and last arg for NSIS!)`,
        `$argStr = "/S /D=$dir"`,
        `L "launching installer args=$argStr"`,
        `$p = Start-Process -FilePath $inst -ArgumentList $argStr -Wait -PassThru`,
        `$code = if ($p) { $p.ExitCode } else { -1 }`,
        `L "installer finished exitCode=$code"`,
        `if ($code -ne 0) {`,
        `  Start-Sleep -Seconds 2`,
        `  L "retrying installer once"`,
        `  $p = Start-Process -FilePath $inst -ArgumentList $argStr -Wait -PassThru`,
        `  $code = if ($p) { $p.ExitCode } else { -1 }`,
        `  L "retry finished exitCode=$code"`,
        `}`,
        `Start-Sleep -Milliseconds 800`,
        `if ($code -eq 0) {`,
        `  Get-ChildItem (Split-Path $inst -Parent) -Filter 'ULTRON-*-Setup.exe' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue`,
        `}`,
        `if (Test-Path $exe) {`,
        `  L "relaunching $exe"`,
        `  Start-Process -FilePath $exe`,
        `} else {`,
        `  L "ERROR exe missing at $exe"`,
        `}`,
      ].join('\r\n');

      fs.writeFileSync(scriptPath, '\uFEFF' + psScript, 'utf8');
      logLine?.(`AutoUpdater: launching ps1 trampoline ${scriptPath} -> ${installDir}`);
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        { detached: true, stdio: 'ignore', windowsHide: true }
      );
      child.unref();
      setTimeout(() => {
        app.exit(0);
      }, 250);
      return { ok: true };
    } catch (err) {
      logLine?.(`AutoUpdater installNow err: ${err.message}`);
      return { ok: false, error: err.message };
    }
  }

  return {
    getState: () => state,
    checkAndAutoDownload,
    installNow,
  };
}

module.exports = { createAutoUpdater, compareVersions };
