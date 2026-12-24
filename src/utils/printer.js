// Unified Thermal Printer Engine for 7TeenPOS
// Supports Native Android/Huawei MatePad ESC/POS (Bluetooth Classic + LAN/Wi-Fi TCP) and PC Browser Print
import { Capacitor, registerPlugin } from '@capacitor/core';
import QRCode from 'qrcode';
import { formatDateTime, formatKhr, formatUsd, getLocalized } from './format.js';

const ThermalPrinter = registerPlugin('ThermalPrinter');
const PRINTER_CONFIG_KEY = '7teenpos_printer_config_v1';

export function isNativeAndroid() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isDesktopElectron() {
  return Boolean(typeof window !== 'undefined' && window.desktopPos?.isElectron);
}

export function loadPrinterConfig() {
  const defaults = {
    mode: isDesktopElectron() ? 'desktop-silent' : isNativeAndroid() ? 'usb' : 'browser', // desktop-silent | browser | usb | bluetooth | tcp
    paperWidth: 80, // 80 (576 dots) | 58 (384 dots)
    desktopPrinterName: '',
    usbDeviceName: '',
    usbName: '',
    btName: '',
    btAddress: '',
    tcpHost: '',
    tcpPort: 9100,
    autoCut: true,
    autoPrintReceipt: false,
    autoPrintKitchen: false,
    openDrawerOnCash: true,
    btSafeMode: true, // Smaller chunks + pacing delay for budget Taobao Bluetooth chips
  };
  try {
    const raw = localStorage.getItem(PRINTER_CONFIG_KEY);
    if (raw) {
      return { ...defaults, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore
  }
  return defaults;
}

export function savePrinterConfig(partial) {
  const next = { ...loadPrinterConfig(), ...partial };
  try {
    localStorage.setItem(PRINTER_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export async function listDesktopPrinters() {
  if (!isDesktopElectron()) {
    return {
      ok: false,
      error: 'Windows silent printer list is available inside the 7TeenPOS Windows Desktop (.exe) app.',
      devices: [],
    };
  }
  try {
    const devices = await window.desktopPos.listPrinters();
    return { ok: true, devices: Array.isArray(devices) ? devices : [] };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not list Windows printers.', devices: [] };
  }
}

export async function listConnectedUsbPrinters() {
  if (!isNativeAndroid()) {
    return {
      ok: false,
      error: 'Direct USB-C / OTG detection is available inside the 7TeenPOS Android / Huawei MatePad APK.',
      devices: [],
    };
  }
  try {
    const res = await ThermalPrinter.listUsbPrinters();
    return { ok: true, devices: res?.devices || [] };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not detect USB printers.', devices: [] };
  }
}

export async function listPairedBluetoothPrinters() {
  if (!isNativeAndroid()) {
    return {
      ok: false,
      error: 'Bluetooth scanning is available inside the 7TeenPOS Android / Huawei MatePad APK.',
      devices: [],
    };
  }
  try {
    const res = await ThermalPrinter.listBluetoothPrinters();
    return { ok: true, devices: res?.devices || [] };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not list Bluetooth printers.', devices: [] };
  }
}

export async function kickCashDrawer() {
  const cfg = loadPrinterConfig();
  if (!isNativeAndroid() || cfg.mode === 'browser') {
    return {
      ok: false,
      error: 'Cash drawer kick requires USB-C, Bluetooth, or LAN/Wi-Fi printer mode on the Android / MatePad APK.',
    };
  }
  try {
    await ThermalPrinter.openCashDrawer({
      mode: cfg.mode,
      usbDeviceName: cfg.usbDeviceName || '',
      address: cfg.btAddress,
      host: cfg.tcpHost,
      port: Number(cfg.tcpPort) || 9100,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Cash drawer command failed.' };
  }
}

// ---------- High-DPI (203 DPI) Khmer / Chinese / English Receipt Canvas Renderer ----------

const FONT_STACK = "'Inter', 'Noto Sans Khmer', 'Noto Sans SC', system-ui, sans-serif";

function wrapText(ctx, text, maxWidth) {
  const str = String(text || '').trim();
  if (!str) return [];
  if (ctx.measureText(str).width <= maxWidth) return [str];

  const words = str.split(/\s+/);
  const lines = [];
  let current = '';

  const pushWord = (word) => {
    // Character-by-character split for long Khmer/Chinese strings without spaces
    if (ctx.measureText(word).width > maxWidth) {
      for (const ch of Array.from(word)) {
        const test = current + ch;
        if (ctx.measureText(test).width > maxWidth && current) {
          lines.push(current);
          current = ch;
        } else {
          current = test;
        }
      }
      return;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  };

  words.forEach(pushWord);
  if (current) lines.push(current);
  return lines;
}

async function buildQrCanvas(payload, size) {
  const c = document.createElement('canvas');
  await QRCode.toCanvas(c, payload, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
  return c;
}

let cachedReceiptLogo = null;
async function loadReceiptLogo() {
  if (cachedReceiptLogo) return cachedReceiptLogo;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedReceiptLogo = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = './icons/logo-7teen-receipt.png';
  });
}

/**
 * Renders a crisp monochrome receipt PNG (base64) sized to exact thermal printer dots:
 * 576px for 80mm paper or 384px for 58mm paper.
 */
export async function renderReceiptCanvasPng({ order, mode = 'customer', settings, lang = 'en', t, paperWidth = 80 }) {
  const W = Number(paperWidth) === 58 ? 384 : 576;
  const pad = Number(paperWidth) === 58 ? 10 : 16;
  const innerW = W - pad * 2;
  const scale = Number(paperWidth) === 58 ? 0.78 : 1;
  const fs = (px) => Math.round(px * scale);

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');

  // Build ordered draw commands so we know exact total height first
  const cmds = [];
  let y = 14;

  const addSpace = (h) => {
    y += Math.round(h * scale);
  };

  const addDivider = (thick = false) => {
    addSpace(6);
    cmds.push({ type: 'hr', y, thick });
    addSpace(10);
  };

  const addCentered = (text, size, bold = false) => {
    mctx.font = `${bold ? '700' : '500'} ${fs(size)}px ${FONT_STACK}`;
    const lines = wrapText(mctx, text, innerW);
    const lh = Math.round(fs(size) * 1.42);
    lines.forEach((line) => {
      cmds.push({ type: 'center', text: line, y: y + fs(size), size: fs(size), bold });
      y += lh;
    });
  };

  const addRow = (left, right, size = 22, bold = false) => {
    mctx.font = `${bold ? '700' : '500'} ${fs(size)}px ${FONT_STACK}`;
    const rightW = right ? mctx.measureText(String(right)).width + 12 : 0;
    const leftLines = wrapText(mctx, left, Math.max(80, innerW - rightW));
    const lh = Math.round(fs(size) * 1.42);
    leftLines.forEach((line, idx) => {
      cmds.push({
        type: 'row',
        left: line,
        right: idx === 0 ? String(right || '') : '',
        y: y + fs(size),
        size: fs(size),
        bold,
      });
      y += lh;
    });
  };

  const addIndent = (text, size = 19) => {
    mctx.font = `500 ${fs(size)}px ${FONT_STACK}`;
    const indent = Math.round(20 * scale);
    const lines = wrapText(mctx, text, innerW - indent);
    const lh = Math.round(fs(size) * 1.38);
    lines.forEach((line) => {
      cmds.push({ type: 'left', text: line, x: pad + indent, y: y + fs(size), size: fs(size), bold: false });
      y += lh;
    });
  };

  const addBrandLogo = async () => {
    const logoImg = await loadReceiptLogo();
    if (!logoImg) return;
    const logoSz = Number(paperWidth) === 58 ? 128 : 168;
    cmds.push({ type: 'image', img: logoImg, x: Math.round((W - logoSz) / 2), y, w: logoSz, h: logoSz });
    y += logoSz + Math.round(10 * scale);
  };

  const rate = Number(settings.exchangeRate) || 4100;

  if (mode === 'test') {
    await addBrandLogo();
    addCentered(settings.storeName || '7Teen Café', 30, true);
    addCentered('THERMAL PRINTER TEST', 24, true);
    addDivider(true);
    addRow('Paper Width', `${paperWidth}mm (${W} dots)`, 22, false);
    addRow('English', '7TeenPOS Ready!', 22, false);
    addRow('Khmer', 'ប្រព័ន្ធគិតលុយ 7TeenPOS', 22, false);
    addRow('Chinese', '7TeenPOS 餐饮收银测试', 22, false);
    addDivider();
    addRow('Sample Total (USD)', '$10.00', 24, true);
    addRow('Sample Total (KHR)', formatKhr(10, rate), 24, true);
    addDivider();
    const qrSize = Number(paperWidth) === 58 ? 160 : 200;
    const qrCanvas = await buildQrCanvas('7TEENPOS:PRINTER_TEST_OK', qrSize);
    cmds.push({ type: 'image', img: qrCanvas, x: Math.round((W - qrSize) / 2), y, w: qrSize, h: qrSize });
    y += qrSize + 12;
    addCentered('Auto-cut & Khmer bitmap OK!', 20, true);
    addSpace(18);
  } else if (mode === 'zreport' && order) {
    // Shift Closing 80mm Z-Report (order parameter holds the closed shift object)
    await addBrandLogo();
    addCentered(settings.storeName || '7Teen Café', 28, true);
    addCentered('DAILY SHIFT Z-REPORT', 24, true);
    addDivider(true);
    addRow('Opened By', order.openedBy || '', 20, false);
    addRow('Closed By', order.closedBy || '', 20, true);
    addRow('Opened', formatDateTime(order.openedAt), 19, false);
    addRow('Closed', formatDateTime(order.closedAt), 19, false);
    addDivider();
    addRow('Paid Orders', String(order.orderCount || 0), 22, true);
    addRow('Voided Orders', String(order.voidCount || 0), 21, false);
    addRow('Discounts', `-${formatUsd(order.discountTotalUsd || 0)}`, 21, false);
    addDivider();
    addRow('Cash Sales (USD)', formatUsd(order.cashSalesUsd || 0), 21, false);
    addRow('Cash Sales (KHR)', formatKhr(order.cashSalesKhr || 0), 21, false);
    addRow('KHQR / ABA Sales', formatUsd(order.khqrSalesUsd || 0), 21, false);
    addRow('Card Sales', formatUsd(order.cardSalesUsd || 0), 21, false);
    addRow('TOTAL SALES', formatUsd(order.totalSalesUsd || 0), 26, true);
    addDivider(true);
    addRow('Opening Float', `${formatUsd(order.openingFloatUsd || 0)}`, 20, false);
    addRow('Opening Float (KHR)', formatKhr(order.openingFloatKhr || 0), 20, false);
    addRow('Expected USD', formatUsd(order.expectedUsd || 0), 21, true);
    addRow('Counted USD', formatUsd(order.countedUsd || 0), 21, true);
    addRow('USD Variance', `${order.diffUsd >= 0 ? '+' : ''}${formatUsd(order.diffUsd || 0)}`, 22, true);
    addSpace(4);
    addRow('Expected KHR', formatKhr(order.expectedKhr || 0), 21, true);
    addRow('Counted KHR', formatKhr(order.countedKhr || 0), 21, true);
    addRow('KHR Variance', `${order.diffKhr >= 0 ? '+' : ''}${formatKhr(order.diffKhr || 0)}`, 22, true);
    if (order.note) {
      addDivider();
      addCentered(`Note: ${order.note}`, 20, false);
    }
    addDivider();
    addCentered('Verified & Signed: ______________', 20, false);
    addSpace(20);
  } else if (mode === 'labels') {
    const stickers = [];
    (order.items || []).forEach((it) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      for (let i = 0; i < qty; i++) stickers.push(it);
    });
    const totalCups = stickers.length;
    stickers.forEach((it, idx) => {
      addRow(settings.storeName || '7Teen Café', `#${order.orderNo} (${idx + 1}/${totalCups})`, 24, true);
      addDivider(true);
      addCentered(getLocalized(it.name, lang), 30, true);
      if (it.mods?.length) addCentered(it.mods.join(' · '), 23, true);
      if (it.note) addCentered(`* ${it.note}`, 22, true);
      addSpace(6);
      addRow(
        `${t(order.orderType)}${order.tableCode ? ` · ${order.tableCode}` : ''}`,
        formatDateTime(order.createdAt),
        19,
        false
      );
      if (idx < totalCups - 1) {
        addSpace(10);
        addDivider(false);
        addSpace(14);
      }
    });
    addSpace(16);
  } else if (mode === 'kitchen') {
    addCentered(`*** ${(t('printKitchen') || 'KITCHEN TICKET').toUpperCase()} ***`, 26, true);
    addCentered(`#${order.orderNo}${order.tableCode ? ` · ${order.tableCode}` : ''}`, 36, true);
    addCentered(`${t(order.orderType)} · ${order.source === 'qr' ? t('sourceQr') : t('sourcePos')}`, 22, false);
    addCentered(formatDateTime(order.createdAt), 20, false);
    addDivider(true);
    for (const it of order.items) {
      addRow(`${it.qty}x ${getLocalized(it.name, lang)}`, `[${it.station === 'bar' ? 'BAR' : 'KIT'}]`, 26, true);
      if (it.mods?.length) addIndent(`+ ${it.mods.join(', ')}`, 21);
      if (it.note) addIndent(`* ${it.note}`, 21);
      addSpace(6);
    }
    addDivider();
    addCentered(settings.storeName || '7Teen Café', 20, false);
    addSpace(16);
  } else {
    // Customer Receipt
    await addBrandLogo();
    addCentered(settings.storeName || '7Teen Café', 30, true);
    if (settings.storeAddress) addCentered(settings.storeAddress, 20, false);
    if (settings.storePhone) addCentered(`Tel: ${settings.storePhone}`, 20, false);
    addDivider();
    addRow(`${t('orderNo')}: #${order.orderNo}`, formatDateTime(order.paidAt || order.createdAt), 20, false);
    addRow(
      `${t(order.orderType)}${order.tableCode ? ` · ${order.tableCode}` : ''}`,
      order.cashierName || '',
      20,
      false
    );
    addDivider();

    for (const it of order.items) {
      addRow(`${it.qty}x ${getLocalized(it.name, lang)}`, formatUsd(it.unitPrice * it.qty), 22, true);
      if (it.mods?.length) addIndent(it.mods.join(', '), 19);
      if (it.note) addIndent(`* ${it.note}`, 19);
      addSpace(4);
    }

    addDivider();
    addRow(t('subtotal'), formatUsd(order.subtotal), 21, false);
    if (order.discountUsd > 0) addRow(t('discount'), `-${formatUsd(order.discountUsd)}`, 21, false);
    if (order.serviceCharge > 0) addRow(t('serviceCharge'), formatUsd(order.serviceCharge), 21, false);
    if (order.tax > 0) addRow(t('tax'), formatUsd(order.tax), 21, false);
    addSpace(4);
    addRow(`${t('total')} (USD)`, formatUsd(order.total), 27, true);
    addRow(`${t('total')} (KHR)`, formatKhr(order.total, rate), 25, true);

    if (order.paymentStatus === 'paid') {
      addDivider();
      const paidStr = `${order.tenderedUsd > 0 ? formatUsd(order.tenderedUsd) : ''}${order.tenderedKhr > 0 ? ` ${formatKhr(order.tenderedKhr)}` : ''}`.trim() || formatUsd(order.total);
      addRow(`Paid (${String(order.paymentMethod || 'cash').toUpperCase()})`, paidStr, 21, false);
      if (order.changeUsd > 0.004) {
        addRow(t('changeDue'), `${formatUsd(order.changeUsd)} / ${formatKhr(order.changeUsd, rate)}`, 21, true);
      }
    }

    addDivider();
    if (settings.receiptFooter) {
      String(settings.receiptFooter)
        .split('\n')
        .filter((l) => l.trim())
        .forEach((line) => addCentered(line.trim(), 19, false));
    }
    addCentered(`${t('demoRateLabel')}: $1 = ${rate.toLocaleString()} ៛`, 19, false);
    addSpace(8);

    const qrSize = Number(paperWidth) === 58 ? 156 : 196;
    const qrCanvas = await buildQrCanvas(`7TEENPOS:${order.orderNo}:${Number(order.total || 0).toFixed(2)}`, qrSize);
    cmds.push({ type: 'image', img: qrCanvas, x: Math.round((W - qrSize) / 2), y, w: qrSize, h: qrSize });
    y += qrSize + 10;

    addCentered(t('thankYou'), 22, true);
    addSpace(18);
  }

  // Paint onto final canvas
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Math.max(64, y);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';

  for (const cmd of cmds) {
    if (cmd.type === 'hr') {
      ctx.save();
      ctx.lineWidth = cmd.thick ? 3 : 2;
      ctx.setLineDash(cmd.thick ? [] : [8, 6]);
      ctx.beginPath();
      ctx.moveTo(pad, cmd.y);
      ctx.lineTo(W - pad, cmd.y);
      ctx.stroke();
      ctx.restore();
    } else if (cmd.type === 'center') {
      ctx.font = `${cmd.bold ? '700' : '500'} ${cmd.size}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(cmd.text, W / 2, cmd.y);
    } else if (cmd.type === 'left') {
      ctx.font = `${cmd.bold ? '700' : '500'} ${cmd.size}px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(cmd.text, cmd.x, cmd.y);
    } else if (cmd.type === 'row') {
      ctx.font = `${cmd.bold ? '700' : '500'} ${cmd.size}px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(cmd.left, pad, cmd.y);
      if (cmd.right) {
        ctx.textAlign = 'right';
        ctx.fillText(cmd.right, W - pad, cmd.y);
      }
    } else if (cmd.type === 'image') {
      ctx.drawImage(cmd.img, cmd.x, cmd.y, cmd.w, cmd.h);
    }
  }

  return canvas.toDataURL('image/png');
}

/**
 * Renders a printable Table QR Code slip as a crisp PNG for thermal printers.
 */
export async function renderTableQrCanvasPng({ table, url, storeName, paperWidth = 80 }) {
  const W = Number(paperWidth) === 58 ? 384 : 576;
  const qrSize = Number(paperWidth) === 58 ? 260 : 340;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = qrSize + 185;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';

  ctx.font = `700 ${Number(paperWidth) === 58 ? 26 : 32}px ${FONT_STACK}`;
  ctx.fillText(storeName || '7TeenPOS', W / 2, 42);

  const qrCanvas = await buildQrCanvas(url, qrSize);
  ctx.drawImage(qrCanvas, Math.round((W - qrSize) / 2), 62, qrSize, qrSize);

  ctx.font = `800 ${Number(paperWidth) === 58 ? 30 : 38}px ${FONT_STACK}`;
  ctx.fillText(`TABLE ${table.code}`, W / 2, qrSize + 112);

  ctx.font = `600 ${Number(paperWidth) === 58 ? 20 : 24}px ${FONT_STACK}`;
  ctx.fillText('Scan to Order · ស្កេនដើម្បីកុម្ម៉ង់ · 扫码点餐', W / 2, qrSize + 154);

  return canvas.toDataURL('image/png');
}

/**
 * Unified print entry point:
 * - On Android/Huawei APK with Bluetooth or LAN TCP selected -> prints directly via native ESC/POS plugin!
 * - On PC Web Browser (or Browser Print mode) -> prints via dedicated 80mm/58mm @media print layout!
 */
export async function printViaConfiguredPrinter({
  order = null,
  mode = 'customer', // customer | kitchen | test | tableQr
  table = null,
  tableUrl = '',
  settings,
  lang = 'en',
  t,
  htmlFallback = '',
}) {
  const cfg = loadPrinterConfig();

  // Windows Desktop (.exe) Silent Print Path — zero print dialog popup!
  if (isDesktopElectron() && cfg.mode === 'desktop-silent') {
    const imageBase64 =
      mode === 'tableQr'
        ? await renderTableQrCanvasPng({ table, url: tableUrl, storeName: settings.storeName, paperWidth: cfg.paperWidth })
        : await renderReceiptCanvasPng({ order, mode, settings, lang, t, paperWidth: cfg.paperWidth });

    const aspectRatio = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.width > 0 ? img.height / img.width : 1.8);
      img.onerror = () => resolve(1.8);
      img.src = imageBase64;
    });

    const res = await window.desktopPos.printSilent({
      deviceName: cfg.desktopPrinterName || '',
      imageBase64,
      paperWidthMm: Number(cfg.paperWidth) || 80,
      aspectRatio,
    });
    if (!res?.ok) {
      return { ok: false, error: res?.error || 'Windows silent print failed.' };
    }
    return { ok: true, transport: 'windows-silent' };
  }

  // Browser print path (PC Chrome/Edge or explicit browser mode)
  if (cfg.mode === 'browser' || !isNativeAndroid()) {
    const printRoot = document.getElementById('print-root');
    if (printRoot) {
      printRoot.classList.toggle('paper-58', Number(cfg.paperWidth) === 58);
      if (htmlFallback) {
        printRoot.innerHTML = htmlFallback;
      } else {
        const png =
          mode === 'tableQr'
            ? await renderTableQrCanvasPng({ table, url: tableUrl, storeName: settings.storeName, paperWidth: cfg.paperWidth })
            : await renderReceiptCanvasPng({ order, mode, settings, lang, t, paperWidth: cfg.paperWidth });
        printRoot.innerHTML = `<div class="receipt-paper" style="padding:0;border:0"><img src="${png}" style="width:100%;display:block" alt="Receipt" /></div>`;
      }
      window.print();
      return { ok: true, transport: 'browser' };
    }
    return { ok: false, error: 'Print container unavailable.' };
  }

  // Native Android / Huawei MatePad ESC/POS path
  const paperWidthPx = Number(cfg.paperWidth) === 58 ? 384 : 576;
  const imageBase64 =
    mode === 'tableQr'
      ? await renderTableQrCanvasPng({ table, url: tableUrl, storeName: settings.storeName, paperWidth: cfg.paperWidth })
      : await renderReceiptCanvasPng({ order, mode, settings, lang, t, paperWidth: cfg.paperWidth });

  const openDrawer =
    mode === 'customer' &&
    cfg.openDrawerOnCash &&
    order?.paymentStatus === 'paid' &&
    order?.paymentMethod === 'cash';

  try {
    const res = await ThermalPrinter.printImage({
      mode: cfg.mode,
      usbDeviceName: cfg.usbDeviceName || '',
      address: cfg.btAddress,
      host: cfg.tcpHost,
      port: Number(cfg.tcpPort) || 9100,
      imageBase64,
      paperWidthPx,
      cut: Boolean(cfg.autoCut),
      openDrawer: Boolean(openDrawer),
      chunkSize: cfg.mode === 'bluetooth' ? (cfg.btSafeMode ? 256 : 512) : 4096,
      chunkDelayMs: cfg.mode === 'bluetooth' ? (cfg.btSafeMode ? 14 : 5) : 0,
    });
    return { ok: true, transport: cfg.mode, bytesSent: res?.bytesSent || 0 };
  } catch (err) {
    return { ok: false, error: err?.message || 'Thermal printer error.' };
  }
}
