// Free Telegram Owner Alerts for 7TeenPOS (Voided Orders, Discounts, Low Stock, Daily Sales Summary)
// Stored locally on the cashier/owner device so the Bot Token is never exposed to public customer QR menus.
import { formatKhr, formatUsd, getLocalized } from './format.js';

const TELEGRAM_STORAGE_KEY = '7teenpos_telegram_v1';

export function loadTelegramConfig() {
  try {
    const raw = localStorage.getItem(TELEGRAM_STORAGE_KEY);
    if (raw) {
      return {
        enabled: false,
        botToken: '',
        chatId: '',
        notifyVoid: true,
        notifyDiscount: true,
        notifyLowStock: true,
        notifyAttendance: true,
        minDiscountPct: 10,
        ...JSON.parse(raw),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    enabled: false,
    botToken: '',
    chatId: '',
    notifyVoid: true,
    notifyDiscount: true,
    notifyLowStock: true,
    notifyAttendance: true,
    minDiscountPct: 10,
  };
}

export function saveTelegramConfig(partial) {
  const next = { ...loadTelegramConfig(), ...partial };
  try {
    localStorage.setItem(TELEGRAM_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function sendTelegramMessage(text, overrideCfg = null) {
  const cfg = overrideCfg || loadTelegramConfig();
  const token = String(cfg.botToken || '').trim();
  const chatId = String(cfg.chatId || '').trim();
  if (!token || !chatId) {
    return { ok: false, error: 'Missing Telegram Bot Token or Chat ID.' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error reaching Telegram.' };
  }
}

export async function sendTelegramTest(storeName = '7Teen Café') {
  const cfg = loadTelegramConfig();
  const msg = [
    `<b>✅ ${escapeTg(storeName)} — Telegram Alerts Connected!</b>`,
    `Your 7TeenPOS alerts are active:`,
    `• Voided Orders: ${cfg.notifyVoid ? 'ON' : 'OFF'}`,
    `• Discounts (≥${cfg.minDiscountPct}%): ${cfg.notifyDiscount ? 'ON' : 'OFF'}`,
    `• Low Stock Alerts: ${cfg.notifyLowStock ? 'ON' : 'OFF'}`,
    `• Staff Clock-In / Out: ${cfg.notifyAttendance ? 'ON' : 'OFF'}`,
  ].join('\n');
  return sendTelegramMessage(msg, cfg);
}

export function notifyTelegramAttendance(action, staff, record, settings) {
  const cfg = loadTelegramConfig();
  if (!cfg.enabled || !cfg.notifyAttendance || !cfg.botToken || !cfg.chatId) return;
  const timeStr = new Date(action === 'in' ? record.clockInAt : record.clockOutAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const hrs = record.durationMin
    ? `${Math.floor(record.durationMin / 60)}h ${record.durationMin % 60}m`
    : '0m';
  const verifyObj = action === 'in' ? record.clockInVerify : record.clockOutVerify;
  const verifyLine = verifyObj?.summary ? `📍 Verified: <b>${escapeTg(verifyObj.summary)} ✅</b>` : '';
  const msg =
    action === 'in'
      ? [
          `<b>🟢 STAFF CLOCK-IN — ${escapeTg(settings?.storeName || '7Teen Café')}</b>`,
          `Staff: <b>${escapeTg(staff.name)}</b> (${escapeTg(staff.role)})`,
          `Time: <b>${timeStr}</b>`,
          verifyLine,
          record.note ? `Note: <i>${escapeTg(record.note)}</i>` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `<b>🔴 STAFF CLOCK-OUT — ${escapeTg(settings?.storeName || '7Teen Café')}</b>`,
          `Staff: <b>${escapeTg(staff.name)}</b> (${escapeTg(staff.role)})`,
          `Clock-Out: <b>${timeStr}</b>`,
          `Shift Worked: <b>${hrs}</b>`,
          verifyLine,
          record.note ? `Note: <i>${escapeTg(record.note)}</i>` : '',
        ]
          .filter(Boolean)
          .join('\n');
  sendTelegramMessage(msg, cfg).catch(() => {});
}

export function notifyTelegramShiftClosed(shift, settings) {
  const cfg = loadTelegramConfig();
  if (!cfg.enabled || !cfg.botToken || !cfg.chatId) return;
  const diffUsd = Number(shift.diffUsd || 0);
  const diffKhr = Number(shift.diffKhr || 0);
  const statusIcon = Math.abs(diffUsd) < 0.01 && Math.abs(diffKhr) < 100 ? '✅ BALANCED' : diffUsd < 0 || diffKhr < 0 ? '⚠️ SHORT' : 'ℹ️ OVER';
  const msg = [
    `<b>🧾 SHIFT CLOSED (Z-REPORT) — ${escapeTg(settings?.storeName || '7Teen Café')}</b>`,
    `Opened by: ${escapeTg(shift.openedBy)} · Closed by: <b>${escapeTg(shift.closedBy)}</b>`,
    `Orders: <b>${shift.orderCount}</b> (Voided: ${shift.voidCount})`,
    `──────────────────`,
    `💰 Total Sales: <b>${formatUsd(shift.totalSalesUsd)}</b>`,
    `💵 Cash Sales: ${formatUsd(shift.cashSalesUsd)} + ${formatKhr(shift.cashSalesKhr)}`,
    `📱 KHQR / ABA: ${formatUsd(shift.khqrSalesUsd)}`,
    `💳 Card: ${formatUsd(shift.cardSalesUsd)}`,
    `──────────────────`,
    `Expected Drawer: ${formatUsd(shift.expectedUsd)} + ${formatKhr(shift.expectedKhr)}`,
    `Counted Drawer: <b>${formatUsd(shift.countedUsd)} + ${formatKhr(shift.countedKhr)}</b>`,
    `Variance: <b>${statusIcon}</b> (${diffUsd >= 0 ? '+' : ''}${formatUsd(diffUsd)} / ${diffKhr >= 0 ? '+' : ''}${formatKhr(diffKhr)})`,
    shift.note ? `Note: <i>${escapeTg(shift.note)}</i>` : '',
  ]
    .filter(Boolean)
    .join('\n');
  sendTelegramMessage(msg, cfg).catch(() => {});
}

export function notifyTelegramVoid(order, staffName, reason, settings) {
  const cfg = loadTelegramConfig();
  if (!cfg.enabled || !cfg.notifyVoid || !cfg.botToken || !cfg.chatId) return;
  const rate = Number(settings?.exchangeRate) || 4100;
  const msg = [
    `<b>🚨 ORDER VOIDED — ${escapeTg(settings?.storeName || '7Teen Café')}</b>`,
    `Order: <b>#${escapeTg(order.orderNo)}</b> (${escapeTg(order.orderType)}${order.tableCode ? ` · ${escapeTg(order.tableCode)}` : ''})`,
    `Amount: <b>${formatUsd(order.total)}</b> (${formatKhr(order.total, rate)})`,
    `Staff: ${escapeTg(staffName || 'Unknown')}`,
    `Reason: <i>${escapeTg(reason || 'No reason entered')}</i>`,
  ].join('\n');
  sendTelegramMessage(msg, cfg).catch(() => {});
}

export function notifyTelegramDiscount(order, discountPct, staffName, settings) {
  const cfg = loadTelegramConfig();
  if (!cfg.enabled || !cfg.notifyDiscount || !cfg.botToken || !cfg.chatId) return;
  if (Number(discountPct) < Number(cfg.minDiscountPct || 10)) return;
  const msg = [
    `<b>🏷️ DISCOUNT APPLIED — ${escapeTg(settings?.storeName || '7Teen Café')}</b>`,
    `Order: <b>#${escapeTg(order.orderNo)}</b>`,
    `Discount: <b>${discountPct}% (-${formatUsd(order.discountUsd)})</b>`,
    `Final Total: <b>${formatUsd(order.total)}</b>`,
    `Cashier: ${escapeTg(staffName || order.cashierName || 'Staff')}`,
  ].join('\n');
  sendTelegramMessage(msg, cfg).catch(() => {});
}

export function notifyTelegramLowStock(lowItems, settings) {
  const cfg = loadTelegramConfig();
  if (!cfg.enabled || !cfg.notifyLowStock || !cfg.botToken || !cfg.chatId) return;
  if (!lowItems || !lowItems.length) return;
  const lines = lowItems
    .slice(0, 8)
    .map((ing) => `• ${escapeTg(getLocalized(ing.name, 'en'))}: <b>${ing.stock} ${escapeTg(ing.unit)}</b> (min ${ing.reorderAt})`);
  const msg = [
    `<b>⚠️ LOW STOCK ALERT — ${escapeTg(settings?.storeName || '7Teen Café')}</b>`,
    ...lines,
  ].join('\n');
  sendTelegramMessage(msg, cfg).catch(() => {});
}

export async function sendTelegramDailySummary(state) {
  const cfg = loadTelegramConfig();
  const s = state.settings;
  const rate = Number(s?.exchangeRate) || 4100;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const todayTs = startOfDay.getTime();

  const todayOrders = state.orders.filter((o) => (o.createdAt || 0) >= todayTs);
  const validPaid = todayOrders.filter((o) => o.status !== 'voided' && o.paymentStatus === 'paid');
  const voided = todayOrders.filter((o) => o.status === 'voided');

  const revTotal = validPaid.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const cashSum = validPaid.filter((o) => o.paymentMethod === 'cash').reduce((sum, o) => sum + Number(o.total || 0), 0);
  const khqrSum = validPaid
    .filter((o) => o.paymentMethod === 'khqr' || o.paymentMethod === 'aba')
    .reduce((sum, o) => sum + Number(o.total || 0), 0);
  const cardSum = validPaid.filter((o) => o.paymentMethod === 'card').reduce((sum, o) => sum + Number(o.total || 0), 0);
  const discSum = validPaid.reduce((sum, o) => sum + Number(o.discountUsd || 0), 0);
  const lowCount = state.ingredients.filter((i) => i.stock <= i.reorderAt).length;

  const dateLabel = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const msg = [
    `<b>📊 DAILY SALES SUMMARY — ${escapeTg(s?.storeName || '7Teen Café')}</b>`,
    `Date: ${dateLabel}`,
    `──────────────────`,
    `💰 Total Sales: <b>${formatUsd(revTotal)}</b> (${formatKhr(revTotal, rate)})`,
    `🧾 Paid Orders: <b>${validPaid.length}</b>  |  Voided: <b>${voided.length}</b>`,
    `💵 Cash: ${formatUsd(cashSum)}`,
    `📱 KHQR / ABA: ${formatUsd(khqrSum)}`,
    `💳 Card: ${formatUsd(cardSum)}`,
    `🏷️ Total Discounts: -${formatUsd(discSum)}`,
    `📦 Low Stock Items: ${lowCount}`,
  ].join('\n');

  return sendTelegramMessage(msg, cfg);
}

function escapeTg(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
