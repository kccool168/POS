// Real scannable SVG QR code generator powered by `qrcode`
import QRCode from 'qrcode';

const qrCache = new Map();

/**
 * Generates an SVG QR string synchronously using a cache, or populates
 * a target element asynchronously via renderQrInto().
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

/**
 * Builds an illustrative EMV-style KHQR / Bakong demo payload.
 * Note: For real bank settlement, replace with Bakong Open API KHQR output.
 */
export function buildDemoKhqrPayload({ merchantName, accountId, amountUsd, orderNo, provider }) {
  const tag = provider === 'aba' ? 'ABA' : 'BAKONG';
  const cleanName = (merchantName || '7TeenPOS Merchant').slice(0, 25);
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
