// Formatting & currency utilities for dual-currency USD / KHR POS

export function roundKhr(amount) {
  return Math.round(amount / 100) * 100;
}

export function formatUsd(amount) {
  const n = Number(amount) || 0;
  return '$' + n.toFixed(2);
}

export function formatKhr(usdOrKhr, rate = null) {
  const raw = rate ? (Number(usdOrKhr) || 0) * rate : Number(usdOrKhr) || 0;
  return roundKhr(raw).toLocaleString('en-US') + ' ៛';
}

export function formatDual(usd, rate) {
  return `${formatUsd(usd)} · ${formatKhr(usd, rate)}`;
}

export function formatDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatElapsed(ts) {
  const secs = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getLocalized(obj, lang) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return obj[lang] || obj.en || obj.km || obj.zh || '';
}

export function downloadCsv(filename, rows) {
  const csv = rows
    .map((r) =>
      r
        .map((cell) => {
          const val = String(cell ?? '').replace(/"/g, '""');
          return /[",\n]/.test(val) ? `"${val}"` : val;
        })
        .join(',')
    )
    .join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Resizes an uploaded image file to a compact square/4:3 JPEG data URL
 * so user-uploaded coffee/food photos fit cleanly in localStorage.
 */
export function compressImageFile(file, maxSize = 480, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
