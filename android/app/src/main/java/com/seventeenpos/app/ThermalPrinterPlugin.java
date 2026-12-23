package com.seventeenpos.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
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
import java.util.HashMap;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Native ESC/POS Thermal Printer plugin for 7TeenPOS:
 * - USB-C / OTG Direct Cable (Android UsbManager Bulk OUT)
 * - Bluetooth Classic (SPP + RFCOMM ch.1 fallback)
 * - LAN / Wi-Fi TCP (IP:9100)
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
    private static final String ACTION_USB_PERMISSION = "com.seventeenpos.app.USB_PRINTER_PERMISSION";
    private static final int TCP_TIMEOUT_MS = 5000;
    private static final int USB_TIMEOUT_MS = 5000;
    private static final int BAND_HEIGHT = 32;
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

    private UsbManager getUsbManager() {
        Context ctx = getContext();
        if (ctx == null) return null;
        return (UsbManager) ctx.getSystemService(Context.USB_SERVICE);
    }

    private boolean hasBtPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return getPermissionState("bluetooth") == PermissionState.GRANTED;
        }
        return true;
    }

    // ---------- USB-C / OTG Printer Discovery ----------

    private UsbInterface findPrinterInterface(UsbDevice device) {
        // First pass: look specifically for USB Printer Class (7) with Bulk OUT endpoint
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface iface = device.getInterface(i);
            if (iface.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER && findBulkOutEndpoint(iface) != null) {
                return iface;
            }
        }
        // Second pass: fallback for vendor-specific Taobao USB-to-serial / printer chips with Bulk OUT
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface iface = device.getInterface(i);
            if (findBulkOutEndpoint(iface) != null) {
                return iface;
            }
        }
        return null;
    }

    private UsbEndpoint findBulkOutEndpoint(UsbInterface iface) {
        for (int j = 0; j < iface.getEndpointCount(); j++) {
            UsbEndpoint ep = iface.getEndpoint(j);
            if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.getDirection() == UsbConstants.USB_DIR_OUT) {
                return ep;
            }
        }
        return null;
    }

    @PluginMethod
    public void listUsbPrinters(PluginCall call) {
        UsbManager usbMgr = getUsbManager();
        if (usbMgr == null) {
            call.reject("USB Host service is unavailable on this device.");
            return;
        }
        HashMap<String, UsbDevice> map = usbMgr.getDeviceList();
        JSArray list = new JSArray();
        if (map != null) {
            for (UsbDevice dev : map.values()) {
                UsbInterface iface = findPrinterInterface(dev);
                boolean isPrinterClass = iface != null && iface.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER;
                if (iface == null) continue;
                JSObject item = new JSObject();
                String prodName = null;
                try {
                    prodName = dev.getProductName();
                } catch (Exception ignored) {
                }
                if (prodName == null || prodName.trim().isEmpty()) {
                    prodName = String.format("USB Printer (%04X:%04X)", dev.getVendorId(), dev.getProductId());
                }
                item.put("name", prodName.trim());
                item.put("deviceName", dev.getDeviceName());
                item.put("vendorId", dev.getVendorId());
                item.put("productId", dev.getProductId());
                item.put("isPrinter", isPrinterClass);
                item.put("hasPermission", usbMgr.hasPermission(dev));
                list.put(item);
            }
        }
        JSObject ret = new JSObject();
        ret.put("devices", list);
        call.resolve(ret);
    }

    // ---------- Bluetooth Paired Printer Discovery ----------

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

    // ---------- Print Image (USB / Bluetooth / TCP) ----------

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
        final String usbDeviceName = call.getString("usbDeviceName", "");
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

                if ("usb".equalsIgnoreCase(mode)) {
                    sendViaUsb(usbDeviceName, escPos);
                } else if ("tcp".equalsIgnoreCase(mode)) {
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

    // ---------- Cash Drawer Kick (USB / Bluetooth / TCP) ----------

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
        final String usbDeviceName = call.getString("usbDeviceName", "");
        final String host = call.getString("host", "");
        final int port = call.getInt("port", 9100);

        executor.execute(() -> {
            try {
                byte[] cmd = new byte[] {
                    0x1B, 0x40,
                    0x1B, 0x70, 0x00, 0x19, (byte) 0xFA,
                    0x1B, 0x70, 0x01, 0x19, (byte) 0xFA
                };
                if ("usb".equalsIgnoreCase(mode)) {
                    sendViaUsb(usbDeviceName, cmd);
                } else if ("tcp".equalsIgnoreCase(mode)) {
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

    // ---------- ESC/POS 1-Bit Monochrome Raster Builder ----------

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

        if (openDrawer) {
            out.write(new byte[] { 0x1B, 0x70, 0x00, 0x19, (byte) 0xFA });
        }

        for (int yStart = 0; yStart < targetHeight; yStart += BAND_HEIGHT) {
            int bandH = Math.min(BAND_HEIGHT, targetHeight - yStart);
            out.write(0x1D);
            out.write(0x76);
            out.write(0x30);
            out.write(0x00);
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

        out.write(new byte[] { 0x1B, 0x64, 0x04 });

        if (cut) {
            out.write(new byte[] { 0x1D, 0x56, 0x42, 0x00 });
        }

        return out.toByteArray();
    }

    // ---------- USB-C / OTG Transport ----------

    private UsbDevice pickUsbPrinter(UsbManager usbMgr, String preferredDeviceName) {
        HashMap<String, UsbDevice> map = usbMgr.getDeviceList();
        if (map == null || map.isEmpty()) return null;

        if (preferredDeviceName != null && !preferredDeviceName.trim().isEmpty()) {
            UsbDevice exact = map.get(preferredDeviceName.trim());
            if (exact != null && findPrinterInterface(exact) != null) return exact;
        }

        // Auto-select first USB Printer Class (7) device
        UsbDevice fallback = null;
        for (UsbDevice dev : map.values()) {
            UsbInterface iface = findPrinterInterface(dev);
            if (iface == null) continue;
            if (iface.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER) {
                return dev;
            }
            if (fallback == null) fallback = dev;
        }
        return fallback;
    }

    private boolean requestUsbPermissionSync(UsbManager usbMgr, UsbDevice device) throws IOException {
        if (usbMgr.hasPermission(device)) return true;
        Context ctx = getContext();
        if (ctx == null) throw new IOException("App context unavailable.");

        CountDownLatch latch = new CountDownLatch(1);
        AtomicBoolean granted = new AtomicBoolean(false);

        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (ACTION_USB_PERMISSION.equals(intent.getAction())) {
                    granted.set(intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false));
                    latch.countDown();
                }
            }
        };

        IntentFilter filter = new IntentFilter(ACTION_USB_PERMISSION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ctx.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            ctx.registerReceiver(receiver, filter);
        }

        try {
            Intent permIntent = new Intent(ACTION_USB_PERMISSION);
            permIntent.setPackage(ctx.getPackageName());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                flags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent pi = PendingIntent.getBroadcast(ctx, 0, permIntent, flags);
            usbMgr.requestPermission(device, pi);
            latch.await(25, TimeUnit.SECONDS);
            return granted.get() || usbMgr.hasPermission(device);
        } catch (InterruptedException e) {
            return usbMgr.hasPermission(device);
        } finally {
            try {
                ctx.unregisterReceiver(receiver);
            } catch (Exception ignored) {
            }
        }
    }

    private void sendViaUsb(String preferredDeviceName, byte[] data) throws IOException {
        UsbManager usbMgr = getUsbManager();
        if (usbMgr == null) {
            throw new IOException("USB Host is not supported on this device.");
        }
        UsbDevice device = pickUsbPrinter(usbMgr, preferredDeviceName);
        if (device == null) {
            throw new IOException("No USB printer detected. Check that the printer is powered ON and plugged in with a data/OTG USB-C cable.");
        }
        if (!requestUsbPermissionSync(usbMgr, device)) {
            throw new IOException("USB permission denied. Please tap OK on the USB prompt and try again.");
        }

        UsbInterface iface = findPrinterInterface(device);
        if (iface == null) {
            throw new IOException("Connected USB device does not expose a printer Bulk OUT endpoint.");
        }
        UsbEndpoint outEp = findBulkOutEndpoint(iface);
        if (outEp == null) {
            throw new IOException("No USB Bulk OUT endpoint found on printer.");
        }

        UsbDeviceConnection conn = usbMgr.openDevice(device);
        if (conn == null) {
            throw new IOException("Failed to open USB printer connection.");
        }
        try {
            if (!conn.claimInterface(iface, true)) {
                throw new IOException("Could not claim USB printer interface.");
            }
            int chunkSize = Math.min(4096, Math.max(64, outEp.getMaxPacketSize() * 16));
            for (int offset = 0; offset < data.length; offset += chunkSize) {
                int len = Math.min(chunkSize, data.length - offset);
                byte[] slice = new byte[len];
                System.arraycopy(data, offset, slice, 0, len);
                int written = conn.bulkTransfer(outEp, slice, len, USB_TIMEOUT_MS);
                if (written < 0) {
                    throw new IOException("USB write failed at byte " + offset + " (check cable/paper).");
                }
            }
            conn.releaseInterface(iface);
        } finally {
            conn.close();
        }
    }

    // ---------- TCP (LAN / Wi-Fi) Transport ----------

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

    // ---------- Bluetooth Classic SPP Transport ----------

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
