package com.seventeenpos.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native In-App Software Updater for 7TeenPOS (Android / Huawei MatePad).
 * Downloads the latest signed APK from GitHub Releases into app cache with live progress
 * and launches the system package installer via FileProvider.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getInstalledVersion(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable");
            return;
        }
        try {
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            JSObject res = new JSObject();
            res.put("versionName", info.versionName != null ? info.versionName : "0.0.0");
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;
            res.put("versionCode", code);
            call.resolve(res);
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("Could not read installed version: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String downloadUrl = call.getString("url", "");
        final String fileName = call.getString("fileName", "7TeenPOS-update.apk");

        if (downloadUrl == null || !downloadUrl.startsWith("https://")) {
            call.reject("Invalid HTTPS download URL.");
            return;
        }

        Context ctx = getContext();
        if (ctx == null) {
            call.reject("App context unavailable.");
            return;
        }

        // On Android 8+ (including HarmonyOS), prompt user once to allow installing updates from 7TeenPOS
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + ctx.getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);

            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("needsPermission", true);
            res.put("message", "Enable 'Allow app installs' for 7TeenPOS, then tap Download & Install again.");
            call.resolve(res);
            return;
        }

        executor.execute(() -> {
            try {
                File updatesDir = new File(ctx.getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IOException("Could not create updates cache directory.");
                }
                // Clean old cached APKs
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File old : existing) {
                        if (old.isFile() && old.getName().endsWith(".apk")) {
                            old.delete();
                        }
                    }
                }

                String safeName = fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
                if (!safeName.endsWith(".apk")) safeName += ".apk";
                File apkFile = new File(updatesDir, safeName);

                downloadWithRedirects(downloadUrl, apkFile);

                Uri apkUri = FileProvider.getUriForFile(
                    ctx,
                    ctx.getPackageName() + ".fileprovider",
                    apkFile
                );
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(installIntent);

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("filePath", apkFile.getAbsolutePath());
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Update failed: " + ex.getMessage());
            }
        });
    }

    private void downloadWithRedirects(String initialUrl, File outFile) throws IOException {
        String currentUrl = initialUrl;
        HttpURLConnection conn = null;
        int redirects = 0;

        while (redirects < 6) {
            URL url = new URL(currentUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "7TeenPOS-Android-Updater");
            conn.connect();

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new IOException("Redirect without Location header.");
                }
                currentUrl = loc;
                redirects++;
                continue;
            }
            if (code != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new IOException("HTTP " + code + " downloading update.");
            }
            break;
        }

        if (conn == null) {
            throw new IOException("Too many redirects while downloading APK.");
        }

        long totalBytes = conn.getContentLengthLong();
        long downloaded = 0;
        int lastReportedPct = -1;

        try (InputStream is = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(outFile)) {
            byte[] buf = new byte[16384];
            int read;
            while ((read = is.read(buf)) != -1) {
                fos.write(buf, 0, read);
                downloaded += read;
                if (totalBytes > 0) {
                    int pct = (int) Math.min(100, (downloaded * 100L) / totalBytes);
                    if (pct != lastReportedPct && (pct == 100 || pct - lastReportedPct >= 3)) {
                        lastReportedPct = pct;
                        JSObject evt = new JSObject();
                        evt.put("progress", pct);
                        evt.put("downloadedBytes", downloaded);
                        evt.put("totalBytes", totalBytes);
                        notifyListeners("downloadProgress", evt);
                    }
                }
            }
            fos.flush();
        } finally {
            conn.disconnect();
        }

        if (!outFile.exists() || outFile.length() < 100_000) {
            throw new IOException("Downloaded APK file appears incomplete.");
        }
    }
}
