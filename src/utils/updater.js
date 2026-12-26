// In-App Software Updater for 7TeenPOS (GitHub Releases + Native Android APK + Windows .exe + PWA Refresh)
import { Capacitor, registerPlugin } from '@capacitor/core';

const AppUpdater = registerPlugin('AppUpdater');

export const APP_VERSION = '2.7.0.6';
export const GITHUB_REPO = 'kccool168/POS';
const RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

function isNativeAndroid() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function isDesktopElectron() {
  return Boolean(typeof window !== 'undefined' && window.desktopPos?.isElectron);
}

export function normalizeVersion(v) {
  return String(v || '0.0.0').trim().replace(/^v/i, '').split('-')[0];
}

export function compareVersions(a, b) {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function getCurrentVersion() {
  if (isNativeAndroid()) {
    try {
      const res = await AppUpdater.getInstalledVersion();
      if (res?.versionName) return normalizeVersion(res.versionName);
    } catch {
      // Fallback
    }
  }
  if (isDesktopElectron()) {
    try {
      const v = await window.desktopPos.getVersion();
      // Prefer 4-part APP_VERSION if it matches or is newer than package.json SemVer
      if (v && compareVersions(v, APP_VERSION) > 0) return normalizeVersion(v);
    } catch {
      // Fallback
    }
  }
  return normalizeVersion(APP_VERSION);
}

export async function checkForUpdates() {
  const currentVersion = await getCurrentVersion();
  try {
    const res = await fetch(RELEASES_API, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) {
      return {
        ok: false,
        currentVersion,
        error: `GitHub Releases returned HTTP ${res.status}. Check internet connection.`,
      };
    }
    const data = await res.json();
    const latestVersion = normalizeVersion(data.tag_name || data.name || '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apkAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.apk'));
    const exeAsset =
      assets.find((a) => /setup.*\.exe$/i.test(String(a.name || ''))) ||
      assets.find((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
    const hasUpdate = latestVersion ? compareVersions(latestVersion, currentVersion) > 0 : false;
    const platform = isDesktopElectron() ? 'windows' : isNativeAndroid() ? 'android' : 'web';

    return {
      ok: true,
      currentVersion,
      latestVersion,
      tagName: data.tag_name || `v${latestVersion}`,
      hasUpdate,
      releaseUrl: data.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`,
      releaseNotes: data.body || '',
      publishedAt: data.published_at || '',
      apkUrl: apkAsset?.browser_download_url || '',
      apkName: apkAsset?.name || `7TeenPOS-v${latestVersion}.apk`,
      apkSize: apkAsset?.size || 0,
      exeUrl: exeAsset?.browser_download_url || '',
      exeName: exeAsset?.name || `7TeenPOS-Setup-v${latestVersion}.exe`,
      exeSize: exeAsset?.size || 0,
      platform,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion,
      error: err?.message || 'Could not reach GitHub Releases.',
    };
  }
}

export async function applyUpdate(releaseInfo, onProgress = null) {
  // Windows Desktop (.exe): launch direct .exe installer download in browser
  if (isDesktopElectron()) {
    const targetUrl = releaseInfo?.exeUrl || releaseInfo?.releaseUrl;
    if (!targetUrl) {
      return { ok: false, error: 'No Windows installer found on the latest release.' };
    }
    await window.desktopPos.openExternal(targetUrl);
    return { ok: true, mode: 'windows' };
  }

  // PC / Mobile Web Browser (PWA): clear service worker caches & reload latest deployed site
  if (!isNativeAndroid()) {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      window.location.reload();
      return { ok: true, mode: 'web' };
    } catch {
      window.location.reload();
      return { ok: true, mode: 'web' };
    }
  }

  // Android / Huawei MatePad APK: download APK in-app with live progress & launch system installer
  if (!releaseInfo?.apkUrl) {
    return {
      ok: false,
      error: 'No APK file attached to the latest GitHub release yet. Try again in a minute.',
    };
  }

  let listenerHandle = null;
  try {
    if (onProgress) {
      listenerHandle = await AppUpdater.addListener('downloadProgress', (evt) => {
        onProgress(evt);
      });
    }
    const res = await AppUpdater.downloadAndInstall({
      url: releaseInfo.apkUrl,
      fileName: releaseInfo.apkName || '7TeenPOS-update.apk',
    });
    if (res?.needsPermission) {
      return { ok: false, needsPermission: true, error: res.message };
    }
    return { ok: true, mode: 'android' };
  } catch (err) {
    return { ok: false, error: err?.message || 'APK download failed.' };
  } finally {
    try {
      await listenerHandle?.remove?.();
    } catch {
      // Ignore
    }
  }
}
