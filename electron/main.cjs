// 7TeenPOS Windows Desktop Application (Electron Main Process)
const { app, BrowserWindow, ipcMain, protocol, net, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// Register secure custom protocol so dist/ runs like HTTPS (persistent localStorage + Supabase Realtime)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const DIST_DIR = path.join(__dirname, '..', 'dist');
let mainWindow = null;

function registerAppProtocol() {
  protocol.handle('app', (request) => {
    const reqUrl = new URL(request.url);
    let relPath = decodeURIComponent(reqUrl.pathname || '/');
    if (relPath === '/' || relPath === '') relPath = '/index.html';
    const resolved = path.normalize(path.join(DIST_DIR, relPath));
    // Guard against path traversal outside dist/
    if (!resolved.startsWith(DIST_DIR) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      return net.fetch(pathToFileURL(path.join(DIST_DIR, 'index.html')).toString());
    }
    return net.fetch(pathToFileURL(resolved).toString());
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: '7TeenPOS — Multilingual F&B POS',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#141a1d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadURL('app://7teenpos/index.html');

  // Open external links (like GitHub Releases) in the user's browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ---------- IPC: App Version & External Downloads ----------

ipcMain.handle('desktop:get-version', () => app.getVersion());

ipcMain.handle('desktop:open-external', async (_evt, url) => {
  if (typeof url === 'string' && /^https:\/\//i.test(url)) {
    await shell.openExternal(url);
    return { ok: true };
  }
  return { ok: false, error: 'Only HTTPS URLs are allowed.' };
});

// ---------- IPC: Store Wi-Fi SSID / BSSID Check (Windows netsh) ----------

ipcMain.handle('desktop:get-wifi-info', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, isWifi: false, ssid: '', bssid: '', error: 'Non-Windows desktop' };
  }
  const { execFile } = require('child_process');
  return new Promise((resolve) => {
    execFile('netsh', ['wlan', 'show', 'interfaces'], { timeout: 4000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) {
        return resolve({ ok: false, isWifi: false, ssid: '', bssid: '', error: err?.message || 'No Wi-Fi adapter' });
      }
      const stateMatch = stdout.match(/^\s*State\s*:\s*(.+)$/im);
      const ssidMatch = stdout.match(/^\s*SSID\s*:\s*(.+)$/im);
      const bssidMatch = stdout.match(/^\s*BSSID\s*:\s*([0-9a-f:.-]+)$/im);
      const isConnected = Boolean(stateMatch && /connected/i.test(stateMatch[1]) && !/disconnected/i.test(stateMatch[1]));
      const ssid = ssidMatch ? ssidMatch[1].trim() : '';
      const bssid = bssidMatch ? bssidMatch[1].trim().toLowerCase() : '';
      resolve({
        ok: true,
        isWifi: isConnected && Boolean(ssid),
        ssid: isConnected ? ssid : '',
        bssid: isConnected ? bssid : '',
      });
    });
  });
});

// ---------- IPC: Silent Windows USB / Driver Thermal Printing ----------

ipcMain.handle('desktop:list-printers', async () => {
  if (!mainWindow) return [];
  const list = await mainWindow.webContents.getPrintersAsync();
  return list.map((p) => ({
    name: p.name,
    displayName: p.displayName || p.name,
    isDefault: Boolean(p.isDefault),
    status: p.status,
  }));
});

ipcMain.handle('desktop:print-silent', async (_evt, opts = {}) => {
  const {
    deviceName = '',
    imageBase64 = '',
    paperWidthMm = 80,
    aspectRatio = 2.0,
  } = opts;

  if (!imageBase64) {
    return { ok: false, error: 'Missing receipt image.' };
  }

  const widthMm = Number(paperWidthMm) === 58 ? 58 : 80;
  const printableMm = widthMm === 58 ? 54 : 74;
  // Compute exact thermal strip height (in microns) so printer cuts right after receipt
  const estHeightMm = Math.max(40, Math.min(800, Math.ceil(printableMm * (Number(aspectRatio) || 1.8) + 8)));

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${widthMm}mm ${estHeightMm}mm; margin: 0; }
  html, body {
    margin: 0; padding: 0;
    width: ${widthMm}mm;
    background: #fff;
    overflow: hidden;
  }
  img {
    display: block;
    width: ${printableMm}mm;
    height: auto;
    margin: 0 auto;
    image-rendering: pixelated;
  }
</style>
</head>
<body>
  <img id="rec" src="${imageBase64}" />
</body>
</html>`;

  const printWin = new BrowserWindow({
    show: false,
    width: 420,
    height: 800,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
    },
  });

  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    // Wait briefly so image decode completes before printing
    await printWin.webContents.executeJavaScript(
      `new Promise((r) => {
        const i = document.getElementById('rec');
        if (!i || i.complete) return setTimeout(r, 60);
        i.onload = () => setTimeout(r, 60);
        i.onerror = () => setTimeout(r, 60);
      })`
    );

    const result = await new Promise((resolve) => {
      printWin.webContents.print(
        {
          silent: true,
          printBackground: true,
          deviceName: deviceName || undefined,
          margins: { marginType: 'none' },
          pageSize: {
            width: widthMm * 1000,
            height: estHeightMm * 1000,
          },
        },
        (success, failureReason) => {
          if (success) resolve({ ok: true });
          else resolve({ ok: false, error: failureReason || 'Windows print failed.' });
        }
      );
    });
    return result;
  } catch (err) {
    return { ok: false, error: err?.message || 'Silent print error.' };
  } finally {
    if (!printWin.isDestroyed()) printWin.close();
  }
});

// ---------- App Lifecycle ----------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerAppProtocol();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
