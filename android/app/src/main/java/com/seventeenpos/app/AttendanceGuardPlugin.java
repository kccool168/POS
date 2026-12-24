package com.seventeenpos.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "AttendanceGuard",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        )
    }
)
public class AttendanceGuardPlugin extends Plugin {

    @PluginMethod
    public void getLocation(PluginCall call) {
        if (!hasLocationPermission()) {
            requestPermissionForAlias("location", call, "locationPermsCallback");
            return;
        }
        resolveCurrentLocation(call);
    }

    @PermissionCallback
    private void locationPermsCallback(PluginCall call) {
        if (!hasLocationPermission()) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Location permission is required to verify store GPS geofence.");
            call.resolve(res);
            return;
        }
        if ("getWifiInfo".equals(call.getMethodName())) {
            resolveWifiInfo(call);
        } else {
            resolveCurrentLocation(call);
        }
    }

    @PluginMethod
    public void getWifiInfo(PluginCall call) {
        // Android 8.1+ requires Location permission to read Wi-Fi SSID/BSSID
        if (!hasLocationPermission()) {
            requestPermissionForAlias("location", call, "locationPermsCallback");
            return;
        }
        resolveWifiInfo(call);
    }

    private boolean hasLocationPermission() {
        return getPermissionState("location") == PermissionState.GRANTED
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    private void resolveWifiInfo(PluginCall call) {
        JSObject res = new JSObject();
        try {
            Context ctx = getContext().getApplicationContext();
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            boolean isWifi = false;
            if (cm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Network active = cm.getActiveNetwork();
                    if (active != null) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                        isWifi = caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
                    }
                } else {
                    @SuppressWarnings("deprecation")
                    android.net.NetworkInfo ni = cm.getActiveNetworkInfo();
                    isWifi = ni != null && ni.isConnected() && ni.getType() == ConnectivityManager.TYPE_WIFI;
                }
            }

            String ssid = "";
            String bssid = "";
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            if (wm != null && isWifi) {
                @SuppressWarnings("deprecation")
                WifiInfo info = wm.getConnectionInfo();
                if (info != null) {
                    String rawSsid = info.getSSID();
                    if (rawSsid != null && !rawSsid.equals("<unknown ssid>") && !rawSsid.equals("0x")) {
                        ssid = rawSsid.replaceAll("^\"|\"$", "").trim();
                    }
                    String rawBssid = info.getBSSID();
                    if (rawBssid != null && !rawBssid.equals("02:00:00:00:00:00")) {
                        bssid = rawBssid.trim().toLowerCase();
                    }
                }
            }

            res.put("ok", true);
            res.put("isWifi", isWifi);
            res.put("ssid", ssid);
            res.put("bssid", bssid);
            call.resolve(res);
        } catch (Exception e) {
            res.put("ok", false);
            res.put("isWifi", false);
            res.put("ssid", "");
            res.put("bssid", "");
            res.put("error", e.getMessage());
            call.resolve(res);
        }
    }

    @SuppressWarnings("MissingPermission")
    private void resolveCurrentLocation(PluginCall call) {
        try {
            LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) {
                JSObject err = new JSObject();
                err.put("ok", false);
                err.put("error", "Location service unavailable on this device.");
                call.resolve(err);
                return;
            }

            boolean gpsEnabled = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
            boolean netEnabled = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            if (!gpsEnabled && !netEnabled) {
                JSObject err = new JSObject();
                err.put("ok", false);
                err.put("error", "Device Location / GPS is turned OFF. Please enable Location in tablet settings.");
                call.resolve(err);
                return;
            }

            // First check if a fresh, accurate cached fix already exists (< 15s old & <= 20m accuracy)
            Location bestLast = getBestLastKnownLocation(lm);
            long now = System.currentTimeMillis();
            if (bestLast != null && (now - bestLast.getTime()) < 15000 && bestLast.getAccuracy() <= 20f) {
                resolveLocationObject(call, bestLast);
                return;
            }

            final AtomicBoolean finished = new AtomicBoolean(false);
            final Handler handler = new Handler(Looper.getMainLooper());
            final Location[] bestFresh = new Location[] { bestLast };

            final LocationListener listener = new LocationListener() {
                @Override
                public void onLocationChanged(@NonNull Location loc) {
                    if (bestFresh[0] == null || loc.getAccuracy() <= bestFresh[0].getAccuracy()) {
                        bestFresh[0] = loc;
                    }
                    // Resolve immediately once we have a high-accuracy fix (<= 15m)
                    if (loc.getAccuracy() <= 15f && finished.compareAndSet(false, true)) {
                        try { lm.removeUpdates(this); } catch (Exception ignored) {}
                        resolveLocationObject(call, loc);
                    }
                }
                @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
                @Override public void onProviderEnabled(@NonNull String provider) {}
                @Override public void onProviderDisabled(@NonNull String provider) {}
            };

            handler.post(() -> {
                try {
                    if (gpsEnabled) {
                        lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 500, 0, listener, Looper.getMainLooper());
                    }
                    if (netEnabled) {
                        lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 500, 0, listener, Looper.getMainLooper());
                    }
                } catch (Exception ignored) {}
            });

            // Wait up to 6 seconds for best GPS lock, then return best fix available
            handler.postDelayed(() -> {
                if (finished.compareAndSet(false, true)) {
                    try { lm.removeUpdates(listener); } catch (Exception ignored) {}
                    Location chosen = bestFresh[0] != null ? bestFresh[0] : getBestLastKnownLocation(lm);
                    if (chosen != null) {
                        resolveLocationObject(call, chosen);
                    } else {
                        JSObject err = new JSObject();
                        err.put("ok", false);
                        err.put("error", "Could not get GPS signal. Step near a window or turn on High Accuracy Location.");
                        call.resolve(err);
                    }
                }
            }, 6000);
        } catch (Exception e) {
            JSObject err = new JSObject();
            err.put("ok", false);
            err.put("error", e.getMessage());
            call.resolve(err);
        }
    }

    @SuppressWarnings("MissingPermission")
    private Location getBestLastKnownLocation(LocationManager lm) {
        List<String> providers = lm.getProviders(true);
        Location best = null;
        for (String p : providers) {
            Location l = lm.getLastKnownLocation(p);
            if (l == null) continue;
            if (best == null || l.getAccuracy() < best.getAccuracy()) {
                best = l;
            }
        }
        return best;
    }

    private void resolveLocationObject(PluginCall call, Location loc) {
        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("lat", loc.getLatitude());
        res.put("lng", loc.getLongitude());
        res.put("accuracy", Math.round(loc.getAccuracy()));
        res.put("provider", loc.getProvider() != null ? loc.getProvider() : "gps");
        call.resolve(res);
    }
}
