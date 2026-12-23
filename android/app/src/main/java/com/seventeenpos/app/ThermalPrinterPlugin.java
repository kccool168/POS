package com.seventeenpos.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native ESC/POS Thermal Printer plugin for 7TeenPOS (Bluetooth Classic SPP + LAN/Wi-Fi TCP).
 * Zero Google Play Services dependencies — works natively on Android 7+ and Huawei MatePad (HarmonyOS).
 */
@CapacitorPlugin(
    name = "ThermalPrinter",
    permissions = {
        @Permission(
            alias = "bluetooth",
            strings = {
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN
            }
        )
    }
)
public class ThermalPrinterPlugin extends Plugin {

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int TCP_TIMEOUT_MS = 5000;
    private static final int BAND_HEIGHT = 32; // Strip height prevents buffer overflow on budget Taobao printers
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private BluetoothAdapter getBtAdapter() {
        Context ctx = getContext();
        if (ctx != null) {
            BluetoothManager mgr = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
            if (mgr != null && mgr.getAdapter() != null) {
                return mgr.getAdapter();
            }
        }
        return BluetoothAdapter.getDefaultAdapter();
    }

    private boolean hasBtPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return getPermissionState("bluetooth") == PermissionState.GRANTED;
        }
        return true;
    }

    @PluginMethod
    public void listBluetoothPrinters(PluginCall call) {
        if (!hasBtPermission()) {
            requestPermissionForAlias("bluetooth", call, "btListPermissionCallback");
            return;
        }
        resolveBondedDevices(call);
    }

    @PermissionCallback
    private void btListPermissionCallback(PluginCall call) {
        if (hasBtPermission()) {
            resolveBondedDevices(call);
        } else {
            call.reject("Bluetooth permission denied. Allow Nearby Devices in Settings to list paired printers.");
        }
    }

    @SuppressLint("MissingPermission")
    private void resolveBondedDevices(PluginCall call) {
        BluetoothAdapter adapter = getBtAdapter();
        if (adapter == null) {
            call.reject("Bluetooth is not available on this device.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth is turned off. Please turn on Bluetooth and pair your thermal printer first.");
            return;
        }
        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        JSArray list = new JSArray();
        if (bonded != null) {
            for (BluetoothDevice dev : bonded) {
                JSObject item = new JSObject();
                item.put("name", dev.getName() != null ? dev.getName() : "Unknown Device");
                item.put("address", dev.getAddress());
                int majorClass = dev.getBluetoothClass() != null
                    ? dev.getBluetoothClass().getMajorDeviceClass()
                    : 0;
                item.put("isPrinter", majorClass == BluetoothClass.Device.Major.IMAGING);
                list.put(item);
            }
        }
        JSObject ret = new JSObject();
        ret.put("devices", list);
        call.resolve(ret);
    }

    @PluginMethod
    public void printImage(PluginCall call) {
        String mode = call.getString("mode", "bluetooth");
        if ("bluetooth".equalsIgnoreCase(mode) && !hasBtPermission()) {
            requestPermissionForAlias("bluetooth", call, "btPrintPermissionCallback");
            return;
        }
        executePrintImage(call);
    }

    @PermissionCallback
    private void btPrintPermissionCallback(PluginCall call) {
        if (hasBtPermission()) {
            executePrintImage(call);
        } else {
            call.reject("Bluetooth permission denied. Allow Nearby Devices permission to print.");
        }
    }

    private void executePrintImage(PluginCall call) {
        final String mode = call.getString("mode", "bluetooth");
        final String address = call.getString("address", "");
        final String host = call.getString("host", "");
        final int port = call.getInt("port", 9100);
        final String imageBase64 = call.getString("imageBase64", "");
        final int paperWidthPx = call.getInt("paperWidthPx", 576);
        final boolean cut = Boolean.TRUE.equals(call.getBoolean("cut", true));
        final boolean openDrawer = Boolean.TRUE.equals(call.getBoolean("openDrawer", false));
        final int chunkSize = call.getInt("chunkSize", "bluetooth".equalsIgnoreCase(mode) ? 256 : 4096);
        final int chunkDelayMs = call.getInt("chunkDelayMs", "bluetooth".equalsIgnoreCase(mode) ? 14 : 0);

        if (imageBase64 == null || imageBase64.isEmpty()) {
            call.reject("Missing receipt image data.");
            return;
        }

        executor.execute(() -> {
            try {
                String cleanB64 = imageBase64;
                int commaIdx = cleanB64.indexOf(',');
                if (commaIdx >= 0) {
                    cleanB64 = cleanB64.substring(commaIdx + 1);
                }
                byte[] pngBytes = Base64.decode(cleanB64, Base64.DEFAULT);
                Bitmap raw = BitmapFactory.decodeByteArray(pngBytes, 0, pngBytes.length);
                if (raw == null) {
                    call.reject("Could not decode receipt image.");
                    return;
                }

                byte[] escPos = buildEscPosRaster(raw, paperWidthPx, cut, openDrawer);
                raw.recycle();

                if ("tcp".equalsIgnoreCase(mode)) {
                    sendViaTcp(host, port, escPos);
                } else {
                    sendViaBluetooth(address, escPos, chunkSize, chunkDelayMs);
                }

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("bytesSent", escPos.length);
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Print failed: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void openCashDrawer(PluginCall call) {
        String mode = call.getString("mode", "bluetooth");
        if ("bluetooth".equalsIgnoreCase(mode) && !hasBtPermission()) {
            requestPermissionForAlias("bluetooth", call, "btDrawerPermissionCallback");
            return;
        }
        executeOpenDrawer(call);
    }

    @PermissionCallback
    private void btDrawerPermissionCallback(PluginCall call) {
        if (hasBtPermission()) {
            executeOpenDrawer(call);
        } else {
            call.reject("Bluetooth permission denied.");
        }
    }

    private void executeOpenDrawer(PluginCall call) {
        final String mode = call.getString("mode", "bluetooth");
        final String address = call.getString("address", "");
        final String host = call.getString("host", "");
        final int port = call.getInt("port", 9100);

        executor.execute(() -> {
            try {
                // ESC @ (init) + Kick pin 2 (m=0) + Kick pin 5 (m=1)
                byte[] cmd = new byte[] {
                    0x1B, 0x40,
                    0x1B, 0x70, 0x00, 0x19, (byte) 0xFA,
                    0x1B, 0x70, 0x01, 0x19, (byte) 0xFA
                };
                if ("tcp".equalsIgnoreCase(mode)) {
                    sendViaTcp(host, port, cmd);
                } else {
                    sendViaBluetooth(address, cmd, 64, 10);
                }
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Cash drawer failed: " + ex.getMessage());
            }
        });
    }

    /**
     * Converts any Bitmap to crisp 1-bit monochrome ESC/POS GS v 0 raster bands.
     * Supports 80mm (576 dots) and 58mm (384 dots) thermal printers, preserving
     * Khmer, Chinese, English, logos, and QR codes with zero printer-font dependency.
     */
    private byte[] buildEscPosRaster(Bitmap src, int targetWidthPx, boolean cut, boolean openDrawer) throws IOException {
        int safeWidth = Math.max(128, (targetWidthPx / 8) * 8);
        int targetHeight = Math.max(1, Math.round((float) src.getHeight() * safeWidth / src.getWidth()));

        Bitmap scaled = Bitmap.createBitmap(safeWidth, targetHeight, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(scaled);
        canvas.drawColor(Color.WHITE);
        Bitmap resized = Bitmap.createScaledBitmap(src, safeWidth, targetHeight, true);
        canvas.drawBitmap(resized, 0f, 0f, null);
        if (resized != src) resized.recycle();

        int[] pixels = new int[safeWidth * targetHeight];
        scaled.getPixels(pixels, 0, safeWidth, 0, 0, safeWidth, targetHeight);
        scaled.recycle();

        int bytesPerRow = safeWidth / 8;
        ByteArrayOutputStream out = new ByteArrayOutputStream(bytesPerRow * targetHeight + 256);

        // Initialize printer & center alignment
        out.write(new byte[] { 0x1B, 0x40, 0x1B, 0x61, 0x01 });

        // Kick RJ11 cash drawer right at start of cash receipt if enabled
        if (openDrawer) {
            out.write(new byte[] { 0x1B, 0x70, 0x00, 0x19, (byte) 0xFA });
        }

        // Send horizontal bands (32px tall) so low-RAM Taobao printers never drop bytes
        for (int yStart = 0; yStart < targetHeight; yStart += BAND_HEIGHT) {
            int bandH = Math.min(BAND_HEIGHT, targetHeight - yStart);
            // GS v 0 m xL xH yL yH
            out.write(0x1D);
            out.write(0x76);
            out.write(0x30);
            out.write(0x00); // Normal 1x1 scale
            out.write(bytesPerRow & 0xFF);
            out.write((bytesPerRow >> 8) & 0xFF);
            out.write(bandH & 0xFF);
            out.write((bandH >> 8) & 0xFF);

            for (int y = yStart; y < yStart + bandH; y++) {
                int rowOffset = y * safeWidth;
                for (int xByte = 0; xByte < bytesPerRow; xByte++) {
                    int b = 0;
                    int xBase = xByte * 8;
                    for (int bit = 0; bit < 8; bit++) {
                        int c = pixels[rowOffset + xBase + bit];
                        int r = (c >> 16) & 0xFF;
                        int g = (c >> 8) & 0xFF;
                        int bl = c & 0xFF;
                        int lum = (r * 30 + g * 59 + bl * 11) / 100;
                        if (lum < 168) {
                            b |= (1 << (7 - bit));
                        }
                    }
                    out.write(b);
                }
            }
        }

        // Feed bottom margin past tear bar / cutter
        out.write(new byte[] { 0x1B, 0x64, 0x04 });

        if (cut) {
            // GS V 66 0 (feed & partial cut — supported by Xprinter, Gprinter, Epson, Rongta)
            out.write(new byte[] { 0x1D, 0x56, 0x42, 0x00 });
        }

        return out.toByteArray();
    }

    private void sendViaTcp(String host, int port, byte[] data) throws IOException {
        if (host == null || host.trim().isEmpty()) {
            throw new IOException("Printer IP address is empty. Enter it in Settings -> Thermal Printer.");
        }
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host.trim(), port > 0 ? port : 9100), TCP_TIMEOUT_MS);
            socket.setSoTimeout(TCP_TIMEOUT_MS);
            OutputStream os = socket.getOutputStream();
            os.write(data);
            os.flush();
            try {
                Thread.sleep(150);
            } catch (InterruptedException ignored) {
            }
        }
    }

    @SuppressLint("MissingPermission")
    private void sendViaBluetooth(String address, byte[] data, int chunkSize, int chunkDelayMs) throws IOException {
        if (address == null || address.trim().isEmpty()) {
            throw new IOException("No Bluetooth printer selected. Choose a paired printer in Settings.");
        }
        BluetoothAdapter adapter = getBtAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            throw new IOException("Bluetooth is turned off.");
        }
        adapter.cancelDiscovery();
        BluetoothDevice device = adapter.getRemoteDevice(address.trim());

        android.bluetooth.BluetoothSocket socket = null;
        try {
            socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
            socket.connect();
        } catch (IOException primaryErr) {
            closeQuietly(socket);
            // Fallback to direct RFCOMM channel 1 (helps with some generic Taobao Bluetooth modules)
            try {
                Method m = device.getClass().getMethod("createRfcommSocket", int.class);
                socket = (android.bluetooth.BluetoothSocket) m.invoke(device, 1);
                socket.connect();
            } catch (Exception fallbackErr) {
                closeQuietly(socket);
                throw new IOException("Could not connect to Bluetooth printer (" + primaryErr.getMessage() + ")");
            }
        }

        try {
            OutputStream os = socket.getOutputStream();
            int safeChunk = Math.max(64, chunkSize);
            for (int offset = 0; offset < data.length; offset += safeChunk) {
                int len = Math.min(safeChunk, data.length - offset);
                os.write(data, offset, len);
                os.flush();
                if (chunkDelayMs > 0) {
                    try {
                        Thread.sleep(chunkDelayMs);
                    } catch (InterruptedException ignored) {
                    }
                }
            }
            // Give thermal printer buffer time to finish pulling the last strip before socket close
            try {
                Thread.sleep(400);
            } catch (InterruptedException ignored) {
            }
        } finally {
            closeQuietly(socket);
        }
    }

    private void closeQuietly(android.bluetooth.BluetoothSocket s) {
        if (s != null) {
            try {
                s.close();
            } catch (IOException ignored) {
            }
        }
    }
}
