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
  let installing = false;
  let digest = '';

  const emit = (patch) => {
    state = { ...state, ...patch };
    const win = getMainWindow?.();
    if (win && !win.isDestroyed()) {
      win.webContents.send('ultron:update-status', state);
    }
    return state;
  };

  async function checkAndAutoDownload(manual = false) {
    if (downloading || installing) return state;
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
      digest = String(exeAsset.digest || '').toLowerCase();
      if (!/^sha256:[a-f0-9]{64}$/.test(digest) || exeAsset.name !== 'ULTRON-' + latestVer + '-Setup.exe') {
        throw new Error('Unexpected release asset or missing SHA-256');
      }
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

  async function installNow() {
    if (installing || state.status !== 'ready' || !app.isPackaged) {
      return { ok: false, error: 'Update is not ready' };
    }
    installing = true;
    try {
      const dir = app.getPath('userData');
      const helper = path.join(dir, 'apply-update.ps1');
      const ready = helper + '.' + process.pid + '.ready';
      fs.rmSync(ready, { force: true });
      fs.copyFileSync(path.join(__dirname, 'apply-update.ps1'), helper);
      const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const args = [helper, state.installerPath, process.execPath, state.latestVersion,
        digest.slice(7), String(process.pid), ready].map(value => '"' + value + '"').join(' ');
      const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-Command',
        'Start-Process -WindowStyle Hidden -FilePath $env:ULTRON_PS -ArgumentList $env:ULTRON_ARGS'],
        { cwd: dir, stdio: 'ignore', windowsHide: true, env: { ...process.env, ULTRON_PS: powershell,
          ULTRON_ARGS: '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ' + args } });
      let failure;
      child.once('error', err => { failure = err; });
      child.unref();
      for (let i = 0; i < 200; i++) {
        if (failure) throw failure;
        if (child.exitCode !== null && child.exitCode !== 0) throw new Error('Update helper failed. See updater.log');
        if (fs.existsSync(ready)) {
          logLine?.('Updater verified installer, exiting for v' + state.latestVersion);
          setTimeout(() => app.exit(0), 250);
          return { ok: true };
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      child.kill();
      throw new Error('Updater timed out');
    } catch (err) {
      installing = false;
      logLine?.('Update failed: ' + err.message);
      emit({ status: 'error', message: err.message });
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
