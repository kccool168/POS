// Real scannable SVG QR code generator + Cambodian EMVCo KHQR / ABA Pay Zero-Fee Engine
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { roundKhr } from './format.js';

const qrCache = new Map();

/**
 * Generates an SVG QR string using a cache, or populates a target element asynchronously.
 */
export async function toQrSvg(payload, opts = {}) {
  const key = `${payload}|${opts.dark || '#111111'}|${opts.margin ?? 1}`;
  if (qrCache.has(key)) return qrCache.get(key);
  const svg = await QRCode.toString(payload, {
    type: 'svg',
    margin: opts.margin ?? 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: opts.dark || '#111111',
      light: opts.light || '#ffffff',
    },
  });
  qrCache.set(key, svg);
  return svg;
}

export function renderQrInto(el, payload, opts = {}) {
  if (!el) return;
  toQrSvg(payload, opts)
    .then((svg) => {
      if (el.isConnected) el.innerHTML = svg;
    })
    .catch(() => {
      el.textContent = 'QR unavailable';
    });
}

// ---------- Cambodian EMVCo / Bakong KHQR / ABA Pay Dynamic Amount Engine (Zero Fee) ----------

/**
 * Standard EMVCo CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no xorOut).
 */
export function crc16Ccitt(str) {
  let crc = 0xffff;
  const bytes = new TextEncoder().encode(str);
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function formatTlv(tag, value) {
  const v = String(value ?? '');
  const byteLen = new TextEncoder().encode(v).length;
  return `${tag}${String(byteLen).padStart(2, '0')}${v}`;
}

/**
 * Parses an EMVCo QR string into ordered { tag, value } entries.
 * Returns null if the string is not valid EMVCo TLV.
 */
export function parseEmvTlv(raw) {
  const str = String(raw || '').trim();
  if (!str.startsWith('000201') || str.length < 24) return null;
  const fields = [];
  let i = 0;
  while (i + 4 <= str.length) {
    const tag = str.slice(i, i + 2);
    const lenStr = str.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) return null;
    const len = parseInt(lenStr, 10);
    const val = str.slice(i + 4, i + 4 + len);
    if (val.length !== len) return null;
    fields.push({ tag, value: val });
    i += 4 + len;
    if (tag === '63') break;
  }
  if (fields.length < 4) return null;
  const hasMerchant = fields.some((f) => {
    const t = parseInt(f.tag, 10);
    return t >= 26 && t <= 51;
  });
  if (!hasMerchant) return null;
  return fields;
}

/**
 * Validates and summarizes a Cambodian KHQR / ABA Pay EMVCo string.
 */
export function inspectKhqrPayload(raw) {
  const str = String(raw || '').trim();
  const fields = parseEmvTlv(str);
  if (!fields) return { valid: false, error: 'Not a valid EMVCo / KHQR code string.' };
  const map = Object.fromEntries(fields.map((f) => [f.tag, f.value]));
  const currencyCode = map['53'] || '840';
  const currency = currencyCode === '116' ? 'KHR' : 'USD';
  const merchantName = map['59'] || 'KHQR Merchant';
  const merchantCity = map['60'] || 'Phnom Penh';
  const country = map['58'] || 'KH';
  const crcField = map['63'] || '';
  const bodyBeforeCrc = str.slice(0, str.lastIndexOf('6304') + 4);
  const expectedCrc = str.includes('6304') ? crc16Ccitt(bodyBeforeCrc) : '';
  const crcValid = Boolean(crcField && expectedCrc && crcField.toUpperCase() === expectedCrc);
  const merchantInfo = map['29'] || map['30'] || '';
  const isAba = /aba|abaa/i.test(merchantInfo);

  return {
    valid: true,
    crcValid,
    merchantName,
    merchantCity,
    country,
    currencyCode,
    currency,
    isAba,
    raw: str,
  };
}

/**
 * Converts a merchant's real static ABA / Bakong KHQR into a live Dynamic-Amount KHQR
 * so the customer's banking app automatically pre-fills the exact order amount ($0 bank fee!).
 */
export function buildDynamicKhqrFromStatic(staticPayload, { amountUsd = 0, rate = 4100, orderNo = '' } = {}) {
  const fields = parseEmvTlv(staticPayload);
  if (!fields) return null;

  const map = Object.fromEntries(fields.map((f) => [f.tag, f.value]));
  const currencyCode = map['53'] || '840';
  const isKhr = currencyCode === '116';

  const numericAmount = isKhr
    ? String(Math.max(100, roundKhr(Number(amountUsd || 0) * (Number(rate) || 4100))))
    : Number(amountUsd || 0).toFixed(2);

  // Strip old tag 01, 54, 62, 63 and rebuild cleanly in EMVCo standard order
  const out = [];
  let insertedAmount = false;
  let existing62 = '';

  for (const f of fields) {
    if (f.tag === '63') continue; // CRC always recomputed at end
    if (f.tag === '01') {
      // Switch Initiation Method to '12' (Dynamic QR with amount)
      out.push(formatTlv('01', Number(amountUsd) > 0 ? '12' : '11'));
      continue;
    }
    if (f.tag === '54') continue; // Will insert exact amount cleanly after tag 53
    if (f.tag === '62') {
      existing62 = f.value;
      continue;
    }
    out.push(formatTlv(f.tag, f.value));
    if (f.tag === '53' && Number(amountUsd) > 0) {
      out.push(formatTlv('54', numericAmount));
      insertedAmount = true;
    }
  }

  if (!fields.some((f) => f.tag === '01')) {
    out.splice(1, 0, formatTlv('01', Number(amountUsd) > 0 ? '12' : '11'));
  }
  if (!insertedAmount && Number(amountUsd) > 0) {
    out.push(formatTlv('54', numericAmount));
  }

  // Add Bill Number (Tag 62 -> Subtag 01) if orderNo provided and not already present
  const cleanOrder = String(orderNo || '').replace(/[^A-Za-z0-9#-]/g, '').slice(0, 18);
  if (cleanOrder) {
    const subFields = [];
    let i = 0;
    while (existing62 && i + 4 <= existing62.length) {
      const st = existing62.slice(i, i + 2);
      const sl = parseInt(existing62.slice(i + 2, i + 4), 10);
      if (Number.isNaN(sl) || i + 4 + sl > existing62.length) break;
      const sv = existing62.slice(i + 4, i + 4 + sl);
      if (st !== '01') subFields.push(formatTlv(st, sv));
      i += 4 + sl;
    }
    subFields.unshift(formatTlv('01', cleanOrder));
    out.push(formatTlv('62', subFields.join('')));
  } else if (existing62) {
    out.push(formatTlv('62', existing62));
  }

  const body = `${out.join('')}6304`;
  const crc = crc16Ccitt(body);
  return {
    payload: `${body}${crc}`,
    isReal: true,
    currency: isKhr ? 'KHR' : 'USD',
    amountLabel: isKhr ? `${Number(numericAmount).toLocaleString()} ៛` : `$${numericAmount}`,
    merchantName: map['59'] || 'KHQR Merchant',
  };
}

/**
 * Resolves the best available QR payment payload or static image for checkout / display.
 * Automatically shares a real ABA/KHQR across both tabs if only one is configured.
 */
export function resolvePaymentQr({ settings, provider = 'khqr', amountUsd = 0, orderNo = '' }) {
  const rate = Number(settings?.exchangeRate) || 4100;
  const primaryRaw = provider === 'aba'
    ? (settings?.abaRawPayload || settings?.khqrRawPayload || '')
    : (settings?.khqrRawPayload || settings?.abaRawPayload || '');
  const primaryImg = provider === 'aba'
    ? (settings?.abaQrImage || settings?.khqrImage || '')
    : (settings?.khqrImage || settings?.abaQrImage || '');

  if (primaryRaw) {
    const dyn = buildDynamicKhqrFromStatic(primaryRaw, { amountUsd, rate, orderNo });
    if (dyn) {
      return { mode: 'dynamic-emv', ...dyn };
    }
  }
  if (primaryImg) {
    return {
      mode: 'static-image',
      isReal: true,
      imageDataUrl: primaryImg,
      merchantName: settings?.storeName || '7Teen Café',
    };
  }
  return {
    mode: 'demo',
    isReal: false,
    payload: buildDemoKhqrPayload({
      merchantName: settings?.storeName,
      accountId: provider === 'aba' ? settings?.abaMerchant : settings?.bakongId,
      amountUsd,
      orderNo,
      provider,
    }),
    merchantName: settings?.storeName || '7Teen Café',
  };
}

/**
 * Decodes a QR code string from an uploaded ABA / Bakong KHQR screenshot image file,
 * and also returns a compressed image Data URL fallback.
 */
export async function decodeQrFromImageFile(file) {
  const rawDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawDataUrl;
  });

  // Build compressed image preview (max 560px) for static fallback storage
  const maxPrev = 560;
  const pScale = Math.min(1, maxPrev / Math.max(img.width, img.height));
  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = Math.max(1, Math.round(img.width * pScale));
  prevCanvas.height = Math.max(1, Math.round(img.height * pScale));
  const pctx = prevCanvas.getContext('2d');
  pctx.fillStyle = '#ffffff';
  pctx.fillRect(0, 0, prevCanvas.width, prevCanvas.height);
  pctx.drawImage(img, 0, 0, prevCanvas.width, prevCanvas.height);
  const compressedImageUrl = prevCanvas.toDataURL('image/jpeg', 0.88);

  // Try decoding QR at multiple scales & center-crop regions (handles ABA tall card screenshots!)
  const tryDecode = (sx, sy, sw, sh, targetMax) => {
    const scale = Math.min(1, targetMax / Math.max(sw, sh));
    const cw = Math.max(1, Math.round(sw * scale));
    const ch = Math.max(1, Math.round(sh * scale));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
    const imgData = ctx.getImageData(0, 0, cw, ch);
    return jsQR(imgData.data, cw, ch, { inversionAttempts: 'attemptBoth' });
  };

  const W = img.width;
  const H = img.height;
  const attempts = [
    () => tryDecode(0, 0, W, H, 1000),
    () => tryDecode(0, 0, W, H, 640),
    // Lower-center crop where ABA/KHQR card places the square QR
    () => tryDecode(W * 0.08, H * 0.22, W * 0.84, H * 0.72, 900),
    () => tryDecode(W * 0.12, H * 0.15, W * 0.76, H * 0.76, 800),
  ];

  let decodedText = '';
  for (const run of attempts) {
    const res = run();
    if (res && res.data) {
      decodedText = res.data.trim();
      break;
    }
  }

  const inspection = decodedText ? inspectKhqrPayload(decodedText) : null;
  return {
    decodedText,
    inspection,
    imageDataUrl: compressedImageUrl,
  };
}

/**
 * Builds an illustrative EMV-style KHQR / Bakong demo payload when no real QR is configured yet.
 */
export function buildDemoKhqrPayload({ merchantName, accountId, amountUsd, orderNo, provider }) {
  const tag = provider === 'aba' ? 'ABA' : 'BAKONG';
  const cleanName = (merchantName || '7Teen Café').slice(0, 25);
  const amt = Number(amountUsd || 0).toFixed(2);
  return `00020101021229370016${tag}@7teenpos.demo0112${encodeURIComponent(accountId || '000000000')}520458125303840540${amt.length}${amt}5802KH59${String(cleanName.length).padStart(2, '0')}${cleanName}621401${String(orderNo.length).padStart(2, '0')}${orderNo}6304DEMO`;
}

export function buildTableQrUrl(tableCode, cloudConfig = null) {
  const customBase = (cloudConfig?.publicMenuUrl || '').trim().replace(/\/+$/, '');
  const base = customBase || window.location.href.split('#')[0].split('?')[0];
  let query = '';
  if (cloudConfig?.enabled && cloudConfig.url && cloudConfig.anonKey && !cloudConfig.usingEnv) {
    try {
      const encoded = btoa(
        unescape(encodeURIComponent(JSON.stringify({ u: cloudConfig.url, k: cloudConfig.anonKey })))
      )
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      query = `?cloud=${encoded}`;
    } catch {
      query = '';
    }
  }
  return `${base}${query}#order/${encodeURIComponent(tableCode)}`;
}

export function buildCustomerDisplayUrl(cloudConfig = null) {
  const customBase = (cloudConfig?.publicMenuUrl || '').trim().replace(/\/+$/, '');
  const base = customBase || window.location.href.split('#')[0].split('?')[0];
  let query = '';
  if (cloudConfig?.enabled && cloudConfig.url && cloudConfig.anonKey && !cloudConfig.usingEnv) {
    try {
      const encoded = btoa(
        unescape(encodeURIComponent(JSON.stringify({ u: cloudConfig.url, k: cloudConfig.anonKey })))
      )
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      query = `?cloud=${encoded}`;
    } catch {
      query = '';
    }
  }
  return `${base}${query}#display`;
}
