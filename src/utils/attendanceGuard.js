// Staff Attendance Guard: GPS Shop Geofence (10m default) + Store Wi-Fi Verification
// Works across Android/Huawei MatePad (native GPS + Wi-Fi SSID/BSSID),
// Windows Desktop (.exe via netsh wlan + Public IP), and Web PWA (GPS + Store Router Public IP).
import { Capacitor, registerPlugin } from '@capacitor/core';

const AttendanceGuardNative = registerPlugin('AttendanceGuard');

export const DEFAULT_ATTENDANCE_GUARD = {
  requireGps: false,
  storeLat: null,
  storeLng: null,
  maxDistanceMeters: 10,
  allowAccuracyMargin: false,
  requireWifi: false,
  allowedWifiSsids: '',
  allowedWifiBssids: '',
  allowedPublicIps: '',
};

export function normalizeAttendanceGuard(raw = {}) {
  return {
    ...DEFAULT_ATTENDANCE_GUARD,
    ...(raw && typeof raw === 'object' ? raw : {}),
    storeLat: raw?.storeLat !== null && raw?.storeLat !== undefined && raw?.storeLat !== '' ? Number(raw.storeLat) : null,
    storeLng: raw?.storeLng !== null && raw?.storeLng !== undefined && raw?.storeLng !== '' ? Number(raw.storeLng) : null,
    maxDistanceMeters: Math.max(5, Math.min(5000, Number(raw?.maxDistanceMeters) || 10)),
    requireGps: Boolean(raw?.requireGps),
    allowAccuracyMargin: Boolean(raw?.allowAccuracyMargin),
    requireWifi: Boolean(raw?.requireWifi),
    allowedWifiSsids: String(raw?.allowedWifiSsids || '').trim(),
    allowedWifiBssids: String(raw?.allowedWifiBssids || '').trim(),
    allowedPublicIps: String(raw?.allowedPublicIps || '').trim(),
  };
}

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

// Haversine distance in meters between two WGS84 coordinates
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export async function fetchCurrentLocation() {
  // 1. Prefer native Android LocationManager plugin for reliable MatePad/Android GPS
  if (isNativeAndroid()) {
    try {
      const res = await AttendanceGuardNative.getLocation();
      if (res?.ok && Number.isFinite(Number(res.lat)) && Number.isFinite(Number(res.lng))) {
        return {
          ok: true,
          lat: Number(res.lat),
          lng: Number(res.lng),
          accuracy: Math.round(Number(res.accuracy) || 0),
          provider: res.provider || 'android-gps',
        };
      }
      if (res?.error) {
        return { ok: false, error: res.error };
      }
    } catch {
      // Fallback to browser Geolocation below
    }
  }

  // 2. Standard browser / Electron Geolocation API
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ok: false, error: 'GPS / Geolocation is not supported on this device.' };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: Number(pos.coords.latitude),
          lng: Number(pos.coords.longitude),
          accuracy: Math.round(Number(pos.coords.accuracy) || 0),
          provider: 'browser-gps',
        });
      },
      (err) => {
        const msg =
          err?.code === 1
            ? 'Location permission denied. Allow Location access to verify you are at the store.'
            : err?.code === 2
            ? 'GPS position unavailable. Make sure device Location is turned ON.'
            : err?.code === 3
            ? 'GPS request timed out. Step near a window or retry.'
            : err?.message || 'Unable to read GPS location.';
        resolve({ ok: false, error: msg });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 5000,
      }
    );
  });
}

async function fetchPublicIp() {
  const endpoints = ['https://api.ipify.org?format=json', 'https://api64.ipify.org?format=json'];
  for (const url of endpoints) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.ip) return String(data.ip).trim();
    } catch {
      // Try fallback endpoint
    }
  }
  return '';
}

export async function fetchCurrentNetworkInfo() {
  let nativeWifi = null;

  if (isNativeAndroid()) {
    try {
      nativeWifi = await AttendanceGuardNative.getWifiInfo();
    } catch {
      nativeWifi = null;
    }
  } else if (isDesktopElectron() && typeof window.desktopPos?.getWifiInfo === 'function') {
    try {
      nativeWifi = await window.desktopPos.getWifiInfo();
    } catch {
      nativeWifi = null;
    }
  }

  const publicIp = await fetchPublicIp();
  const conn = typeof navigator !== 'undefined' ? navigator.connection || navigator.mozConnection || navigator.webkitConnection : null;
  const connType = conn?.type || '';

  return {
    nativeSupported: Boolean(nativeWifi?.ok),
    isWifi: nativeWifi?.ok ? Boolean(nativeWifi.isWifi) : connType ? connType === 'wifi' : null,
    ssid: String(nativeWifi?.ssid || '').trim(),
    bssid: String(nativeWifi?.bssid || '').trim().toLowerCase(),
    publicIp,
    platform: isNativeAndroid() ? 'android' : isDesktopElectron() ? 'windows' : 'web',
  };
}

function splitList(str) {
  return String(str || '')
    .split(/[,;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * Verify both GPS Shop Geofence (Condition 1) and Store Wi-Fi (Condition 2).
 * Returns structured result with pass/fail status, friendly reasons, and audit metadata.
 */
export async function verifyAttendanceConditions(rawGuard) {
  const guard = normalizeAttendanceGuard(rawGuard);
  const needGps = guard.requireGps;
  const needWifi = guard.requireWifi;

  if (!needGps && !needWifi) {
    return {
      ok: true,
      required: false,
      gps: { required: false, ok: true, label: 'GPS check off' },
      wifi: { required: false, ok: true, label: 'Wi-Fi check off' },
      errors: [],
      audit: null,
    };
  }

  const [locRes, netRes] = await Promise.all([
    needGps ? fetchCurrentLocation() : Promise.resolve(null),
    needWifi ? fetchCurrentNetworkInfo() : Promise.resolve(null),
  ]);

  const errors = [];

  // 1. Evaluate GPS Shop Geofence
  let gpsStatus = { required: false, ok: true, label: 'GPS check off' };
  if (needGps) {
    if (!Number.isFinite(guard.storeLat) || !Number.isFinite(guard.storeLng)) {
      gpsStatus = {
        required: true,
        ok: false,
        label: 'Store GPS location not set yet',
        error: 'Owner must tap "Use Current Store Location" in Attendance Guard settings first.',
      };
      errors.push(gpsStatus.error);
    } else if (!locRes?.ok) {
      gpsStatus = {
        required: true,
        ok: false,
        label: 'GPS unavailable',
        error: locRes?.error || 'Could not verify your GPS location.',
      };
      errors.push(gpsStatus.error);
    } else {
      const dist = Math.round(haversineMeters(locRes.lat, locRes.lng, guard.storeLat, guard.storeLng));
      const acc = Math.round(Number(locRes.accuracy) || 0);
      const effectiveLimit = guard.allowAccuracyMargin
        ? guard.maxDistanceMeters + Math.min(acc, 35)
        : guard.maxDistanceMeters;
      const within = dist <= effectiveLimit;
      gpsStatus = {
        required: true,
        ok: within,
        distanceMeters: dist,
        accuracyMeters: acc,
        limitMeters: guard.maxDistanceMeters,
        label: within
          ? `At store (${dist}m ≤ ${guard.maxDistanceMeters}m${acc ? `, ±${acc}m` : ''})`
          : `Too far (${dist}m away, max ${guard.maxDistanceMeters}m)`,
        error: within
          ? ''
          : `Outside store geofence: you are ${dist}m away (must be within ${guard.maxDistanceMeters}m of store).`,
      };
      if (!within) errors.push(gpsStatus.error);
    }
  }

  // 2. Evaluate Store Wi-Fi Condition
  let wifiStatus = { required: false, ok: true, label: 'Wi-Fi check off' };
  if (needWifi) {
    const allowedSsids = splitList(guard.allowedWifiSsids).map((s) => s.toLowerCase());
    const allowedBssids = splitList(guard.allowedWifiBssids).map((b) => b.toLowerCase());
    const allowedIps = splitList(guard.allowedPublicIps);

    if (allowedSsids.length === 0 && allowedBssids.length === 0 && allowedIps.length === 0) {
      wifiStatus = {
        required: true,
        ok: false,
        label: 'Store Wi-Fi not configured yet',
        error: 'Owner must tap "Capture Current Store Wi-Fi" in Attendance Guard settings first.',
      };
      errors.push(wifiStatus.error);
    } else {
      const curSsid = netRes?.ssid || '';
      const curBssid = netRes?.bssid || '';
      const curIp = netRes?.publicIp || '';

      // Explicit non-Wi-Fi detection on Android/Windows (e.g., 4G/5G cellular data)
      if (netRes?.nativeSupported && netRes.isWifi === false && allowedSsids.length > 0) {
        wifiStatus = {
          required: true,
          ok: false,
          ssid: '',
          publicIp: curIp,
          label: 'Not connected to Wi-Fi',
          error: `Please connect to Store Wi-Fi (${guard.allowedWifiSsids}) to clock in/out.`,
        };
        errors.push(wifiStatus.error);
      } else {
        let matchedBy = '';
        let ok = false;

        // If native SSID/BSSID is available AND configured, check SSID & optional BSSID
        if (netRes?.nativeSupported && (allowedSsids.length > 0 || allowedBssids.length > 0)) {
          const ssidMatch = allowedSsids.length === 0 || (curSsid && allowedSsids.includes(curSsid.toLowerCase()));
          const bssidMatch = allowedBssids.length === 0 || (curBssid && allowedBssids.includes(curBssid));
          if (curSsid && ssidMatch && bssidMatch) {
            ok = true;
            matchedBy = `Wi-Fi "${curSsid}"`;
          } else if (!curSsid && allowedIps.length > 0 && curIp && allowedIps.includes(curIp)) {
            // Fallback when Android masks SSID (e.g. location toggle off) but device is on Store Router IP
            ok = true;
            matchedBy = `Store Wi-Fi IP (${curIp})`;
          }
        } else if (allowedIps.length > 0) {
          // Web browser (PWA) verification via Store Router Public IP
          if (curIp && allowedIps.includes(curIp)) {
            ok = true;
            matchedBy = guard.allowedWifiSsids
              ? `Store Wi-Fi (${guard.allowedWifiSsids.split(',')[0].trim()} · IP verified)`
              : `Store Wi-Fi IP (${curIp})`;
          }
        }

        if (ok) {
          wifiStatus = {
            required: true,
            ok: true,
            ssid: curSsid,
            bssid: curBssid,
            publicIp: curIp,
            label: matchedBy,
          };
        } else {
          let errMsg = 'Must be connected to Store Wi-Fi to clock in/out.';
          if (netRes?.nativeSupported && curSsid && allowedSsids.length > 0 && !allowedSsids.includes(curSsid.toLowerCase())) {
            errMsg = `Wrong Wi-Fi: connected to "${curSsid}" (required: ${guard.allowedWifiSsids}).`;
          } else if (netRes?.nativeSupported && curBssid && allowedBssids.length > 0 && !allowedBssids.includes(curBssid)) {
            errMsg = `Unrecognized Wi-Fi router (${curBssid}). Connect to the official Store Wi-Fi router.`;
          } else if (!netRes?.nativeSupported && allowedIps.length === 0) {
            errMsg = 'Web browser cannot read Wi-Fi name directly. Ask Owner to save Store Public IP in Attendance Guard, or use the Android/Windows app.';
          } else if (curIp) {
            errMsg = `Not on Store Wi-Fi network (detected IP ${curIp}). Connect to Store Wi-Fi and retry.`;
          } else {
            errMsg = 'Unable to verify Store Wi-Fi connection. Check your Wi-Fi and retry.';
          }
          wifiStatus = {
            required: true,
            ok: false,
            ssid: curSsid,
            bssid: curBssid,
            publicIp: curIp,
            label: curSsid ? `Wrong Wi-Fi (${curSsid})` : 'Store Wi-Fi not detected',
            error: errMsg,
          };
          errors.push(errMsg);
        }
      }
    }
  }

  const allOk = errors.length === 0;
  const auditParts = [];
  if (needGps && gpsStatus.distanceMeters !== undefined) {
    auditParts.push(`GPS ${gpsStatus.distanceMeters}m`);
  }
  if (needWifi && wifiStatus.ok) {
    auditParts.push(wifiStatus.ssid ? `Wi-Fi ${wifiStatus.ssid}` : 'Store Wi-Fi IP');
  }

  return {
    ok: allOk,
    required: true,
    gps: gpsStatus,
    wifi: wifiStatus,
    errors,
    audit: {
      verifiedAt: Date.now(),
      gpsOk: gpsStatus.ok,
      distanceMeters: gpsStatus.distanceMeters ?? null,
      accuracyMeters: gpsStatus.accuracyMeters ?? null,
      wifiOk: wifiStatus.ok,
      wifiSsid: wifiStatus.ssid || '',
      publicIp: wifiStatus.publicIp || '',
      summary: auditParts.join(' · ') || 'Verified',
    },
  };
}
