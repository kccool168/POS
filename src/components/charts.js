// Clean, zero-dependency responsive SVG chart builders
import { escapeHtml, formatUsd } from '../utils/format.js';

export function renderBarChart(data, { height = 210, color = '#1371B8', valueFmt = formatUsd } = {}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const w = 560;
  const padL = 44;
  const padR = 14;
  const padT = 22;
  const padB = 34;
  const innerW = w - padL - padR;
  const innerH = height - padT - padB;
  const step = innerW / Math.max(1, data.length);
  const barW = Math.min(44, step * 0.6);

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = padT + innerH * (1 - f);
      const label = f === 0 ? '0' : Math.round(maxVal * f);
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#e5e2da" stroke-dasharray="${f === 0 ? '' : '3 3'}" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#7b868f" font-size="11">${label}</text>
      `;
    })
    .join('');

  const bars = data
    .map((d, i) => {
      const bh = (d.value / maxVal) * innerH;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + innerH - bh;
      return `
        <g>
          <title>${escapeHtml(d.label)}: ${escapeHtml(valueFmt(d.value))}</title>
          <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(2, bh)}" rx="5" fill="${color}" opacity="${i === data.length - 1 ? 1 : 0.78}" />
          ${d.value > 0 ? `<text x="${x + barW / 2}" y="${Math.max(12, y - 6)}" text-anchor="middle" fill="#151b1e" font-size="10.5" font-weight="600">${escapeHtml(valueFmt(d.value))}</text>` : ''}
          <text x="${x + barW / 2}" y="${height - 12}" text-anchor="middle" fill="#535e66" font-size="11" font-weight="500">${escapeHtml(d.label)}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${w} ${height}" width="100%" style="display:block;max-height:${height}px" role="img" aria-label="Bar chart">
      ${gridLines}
      ${bars}
    </svg>
  `;
}

export function renderDonutChart(segments, totalLabel) {
  const total = Math.max(0.001, segments.reduce((s, x) => s + x.value, 0));
  const r = 64;
  const cx = 86;
  const cy = 86;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const rings = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const frac = s.value / total;
      const dash = frac * circ;
      const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="24" stroke-dasharray="${dash} ${circ - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += dash;
      return el;
    })
    .join('');

  const legend = segments
    .map((s) => {
      const pct = total > 0.01 ? Math.round((s.value / total) * 100) : 0;
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12.5px">
          <span style="display:inline-flex;align-items:center;gap:7px">
            <span style="width:10px;height:10px;border-radius:3px;background:${s.color};flex-shrink:0"></span>
            <span>${escapeHtml(s.label)}</span>
          </span>
          <span class="num fw-600">${formatUsd(s.value)} <span class="subtle" style="font-weight:500">(${pct}%)</span></span>
        </div>
      `;
    })
    .join('');

  return `
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:18px">
      <svg viewBox="0 0 172 172" width="160" height="160" style="flex-shrink:0">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#eceae3" stroke-width="24" />
        ${rings}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="11" fill="#7b868f">Total</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="15" font-weight="800" fill="#151b1e">${escapeHtml(totalLabel)}</text>
      </svg>
      <div style="display:flex;flex-direction:column;gap:9px;flex:1;min-width:150px">
        ${legend}
      </div>
    </div>
  `;
}

export function renderHorizontalBars(items) {
  if (!items.length) {
    return `<div class="subtle text-sm" style="padding:18px 0;text-align:center">No sales yet</div>`;
  }
  const max = Math.max(1, ...items.map((x) => x.value));
  return `
    <div style="display:flex;flex-direction:column;gap:11px">
      ${items
        .map(
          (item) => `
          <div style="display:flex;flex-direction:column;gap:4px">
            <div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px">
              <span class="fw-600 truncate">${escapeHtml(item.label)}</span>
              <span class="num muted">${item.qty} sold · <strong>${formatUsd(item.value)}</strong></span>
            </div>
            <div style="height:8px;background:#eceae3;border-radius:99px;overflow:hidden">
              <div style="height:100%;width:${Math.max(4, Math.round((item.value / max) * 100))}%;background:#1371B8;border-radius:99px"></div>
            </div>
          </div>
        `
        )
        .join('')}
    </div>
  `;
}
