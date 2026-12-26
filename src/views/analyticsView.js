// Sales Analytics Dashboard & Order History View
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { downloadCsv, escapeHtml, formatDateTime, formatKhr, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { renderBarChart, renderDonutChart, renderHorizontalBars } from '../components/charts.js';
import { openReceiptModal, showToast } from '../components/modals.js';

export function renderAnalyticsView(container) {
  const { state } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;
  const perms = store.getPermissions();

  const paidOrders = state.orders.filter((o) => o.paymentStatus === 'paid' && o.status !== 'voided');

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayTs = todayStart.getTime();
  const weekTs = todayTs - 6 * 24 * 3600 * 1000;

  const todayOrders = paidOrders.filter((o) => (o.paidAt || o.createdAt) >= todayTs);
  const weekOrders = paidOrders.filter((o) => (o.paidAt || o.createdAt) >= weekTs);

  const todayRev = todayOrders.reduce((s, o) => s + o.total, 0);
  const weekRev = weekOrders.reduce((s, o) => s + o.total, 0);
  const avgOrder = weekOrders.length ? weekRev / weekOrders.length : 0;

  // 7-day trend
  const dayBuckets = [];
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(todayTs - d * 24 * 3600 * 1000);
    const label = dt.toLocaleDateString('en-US', { weekday: 'short' });
    const start = dt.getTime();
    const end = start + 24 * 3600 * 1000;
    const sum = paidOrders
      .filter((o) => {
        const ts = o.paidAt || o.createdAt;
        return ts >= start && ts < end;
      })
      .reduce((s, o) => s + o.total, 0);
    dayBuckets.push({ label, value: Number(sum.toFixed(2)) });
  }

  // Payment breakdown
  const paySums = { cash: 0, khqr: 0, aba: 0, card: 0 };
  weekOrders.forEach((o) => {
    const m = o.paymentMethod || 'cash';
    paySums[m] = (paySums[m] || 0) + o.total;
  });

  // Top sellers + Recipe COGS & Gross Profit Margin
  const menuMap = Object.fromEntries(state.menu.map((m) => [m.id, m]));
  let weekCogs = 0;
  let todayCogs = 0;
  const itemStats = new Map();

  const orderCogs = (o) =>
    (o.items || []).reduce((sum, it) => {
      const m = menuMap[it.itemId];
      return sum + store.computeItemCogs(m) * (Number(it.qty) || 1);
    }, 0);

  todayOrders.forEach((o) => {
    todayCogs += orderCogs(o);
  });

  weekOrders.forEach((o) => {
    weekCogs += orderCogs(o);
    o.items.forEach((it) => {
      const m = menuMap[it.itemId];
      const unitCogs = store.computeItemCogs(m);
      const prev = itemStats.get(it.itemId) || {
        label: getLocalized(it.name, lang),
        qty: 0,
        value: 0,
        cogs: 0,
      };
      prev.qty += it.qty;
      prev.value += it.qty * it.unitPrice;
      prev.cogs += it.qty * unitCogs;
      itemStats.set(it.itemId, prev);
    });
  });

  const weekProfit = Math.max(0, weekRev - weekCogs);
  const weekMarginPct = weekRev > 0 ? Math.round((weekProfit / weekRev) * 100) : 0;
  const todayProfit = Math.max(0, todayRev - todayCogs);
  const showProfitCogs = store.hasFeature('profitCogs');

  const topItems = Array.from(itemStats.values())
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  // Peak hours (8:00 - 20:00)
  const hourMap = {};
  for (let h = 8; h <= 20; h += 2) hourMap[h] = 0;
  weekOrders.forEach((o) => {
    const h = new Date(o.createdAt).getHours();
    const bucket = Math.min(20, Math.max(8, Math.floor(h / 2) * 2));
    hourMap[bucket] = (hourMap[bucket] || 0) + 1;
  });
  const hourData = Object.entries(hourMap).map(([h, count]) => ({
    label: `${String(h).padStart(2, '0')}h`,
    value: count,
  }));

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('reportsTitle')}</h1>
          <p>${t('reportsSubtitle')}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${
            store.isOwner()
              ? `<button type="button" class="btn btn-danger-soft" id="btn-clear-reports">${icon('trash', 15)} Clear Report Data (Go Live)</button>`
              : ''
          }
          <button type="button" class="btn btn-secondary" id="btn-export-csv">${icon('download', 16)} ${t('exportCsv')}</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">${t('todayRevenue')}</span>
          <span class="kpi-value num">${formatUsd(todayRev)}</span>
          <span class="kpi-sub num">${formatKhr(todayRev, rate)}${showProfitCogs ? ` · Profit ${formatUsd(todayProfit)}` : ''}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${t('weekRevenue')}</span>
          <span class="kpi-value num">${formatUsd(weekRev)}</span>
          <span class="kpi-sub num">${formatKhr(weekRev, rate)}</span>
        </div>
        ${
          showProfitCogs
            ? `
              <div class="kpi-card">
                <span class="kpi-label">${t('grossProfit7d')}</span>
                <span class="kpi-value num" style="color:var(--success)">${formatUsd(weekProfit)}</span>
                <span class="kpi-sub num">${t('recipeCogs')}: ${formatUsd(weekCogs)} · <strong>${weekMarginPct}% margin</strong></span>
              </div>
            `
            : `
              <div class="kpi-card">
                <span class="kpi-label">${t('ordersCount')}</span>
                <span class="kpi-value num">${weekOrders.length}</span>
                <span class="kpi-sub">Today: ${todayOrders.length}</span>
              </div>
            `
        }
        <div class="kpi-card">
          <span class="kpi-label">${t('avgOrder')}</span>
          <span class="kpi-value num">${formatUsd(avgOrder)}</span>
          <span class="kpi-sub num">${weekOrders.length} orders · Today: ${todayOrders.length}</span>
        </div>
      </div>

      <div class="charts-grid">
        <div class="chart-card">
          <h3>${t('revenueTrend')}</h3>
          ${renderBarChart(dayBuckets, { height: 215, color: '#1371B8', valueFmt: (v) => '$' + v.toFixed(0) })}
        </div>
        <div class="chart-card">
          <h3>${t('paymentMix')}</h3>
          ${renderDonutChart(
            [
              { label: t('payCash'), value: paySums.cash, color: '#1371B8' },
              { label: t('payKhqr'), value: paySums.khqr, color: '#c81e2b' },
              { label: t('payAba'), value: paySums.aba, color: '#005b7f' },
              { label: t('payCard'), value: paySums.card, color: '#b45309' },
            ],
            formatUsd(weekRev)
          )}
        </div>
      </div>

      <div class="charts-grid">
        <div class="chart-card">
          <h3>${t('topSellers')}${showProfitCogs ? ' &amp; Profit Margin' : ''}</h3>
          ${renderHorizontalBars(topItems)}
          ${
            showProfitCogs && topItems.length
              ? `<div style="margin-top:10px;border-top:1px solid var(--border-subtle);padding-top:10px;display:flex;flex-direction:column;gap:6px">
                   ${topItems
                     .map((it) => {
                       const prof = Math.max(0, it.value - it.cogs);
                       const mPct = it.value > 0 ? Math.round((prof / it.value) * 100) : 0;
                       return `
                         <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">
                           <span class="truncate fw-600">${escapeHtml(it.label)}</span>
                           <span class="num muted">COGS ${formatUsd(it.cogs)} · <strong style="color:var(--success)">+${formatUsd(prof)} (${mPct}%)</strong></span>
                         </div>
                       `;
                     })
                     .join('')}
                 </div>`
              : ''
          }
        </div>
        <div class="chart-card">
          <h3>${t('peakHours')}</h3>
          ${renderBarChart(hourData, { height: 200, color: '#1d4ed8', valueFmt: (v) => String(v) })}
        </div>
      </div>

      <h3 style="margin:6px 0 10px;font-size:15.5px">${t('recentOrders')}</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${t('orderNo')}</th>
              <th>Time</th>
              <th>Type / Source</th>
              <th>Payment</th>
              <th>${t('total')}</th>
              <th>${t('status')}</th>
              <th>${t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.orders.length === 0
                ? `<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted)">No sales recorded yet — reports are clean and ready for your first customer order!</td></tr>`
                : state.orders
                    .slice(0, 25)
                    .map(
                      (o) => `
                <tr>
                  <td class="fw-700 num">#${escapeHtml(o.orderNo)}</td>
                  <td class="text-xs muted num">${formatDateTime(o.createdAt)}</td>
                  <td>
                    <span class="badge badge-neutral">${t(o.orderType)}${o.tableCode ? ` · ${escapeHtml(o.tableCode)}` : ''}</span>
                    ${o.source === 'qr' ? `<span class="badge badge-info">QR</span>` : ''}
                  </td>
                  <td class="text-sm fw-600">${o.paymentMethod ? String(o.paymentMethod).toUpperCase() : '—'}</td>
                  <td>
                    <div class="num fw-700">${formatUsd(o.total)}</div>
                    <div class="text-xs subtle num">${formatKhr(o.total, rate)}</div>
                  </td>
                  <td>
                    ${
                      o.status === 'voided'
                        ? `<span class="badge badge-danger">${t('voided')}</span>`
                        : o.paymentStatus === 'paid'
                        ? `<span class="badge badge-success">${t('paid')}</span>`
                        : `<span class="badge badge-warning">Open</span>`
                    }
                  </td>
                  <td>
                    <div style="display:flex;gap:6px">
                      <button type="button" class="btn btn-secondary btn-sm" data-reprint="${o.id}">${icon('printer', 13)} ${t('reprint')}</button>
                      ${
                        perms.canVoid && o.status !== 'voided'
                          ? `<button type="button" class="btn btn-danger-soft btn-sm" data-void="${o.id}">${t('voidOrder')}</button>`
                          : ''
                      }
                    </div>
                  </td>
                </tr>
              `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-clear-reports')?.addEventListener('click', async () => {
    const typed = prompt(
      'CLEAR ALL TEST ORDERS & REPORT DATA FOR PRODUCTION?\n\nThis wipes all orders, sales reports, Z-reports, attendance logs, stock logs, and resets tables to Available (locally + Cloud Live).\n\nYour 28-drink 7Teen Café menu, staff, PINs, ABA/KHQR, Telegram, and Guard rules stay untouched.\n\nType CLEAR to confirm:'
    );
    if (String(typed || '').trim().toUpperCase() !== 'CLEAR') return;
    const btn = container.querySelector('#btn-clear-reports');
    if (btn) btn.disabled = true;
    const res = await store.clearProductionData();
    if (btn) btn.disabled = false;
    if (res.cloud && !res.cloud.ok) {
      showToast(`Cleared local reports (Cloud warning: ${res.cloud.error})`, 'warning');
    } else if (res.cloud?.ok) {
      showToast('All test orders & reports cleared locally and in Cloud Live! Ready for production.', 'success');
    } else {
      showToast('All test orders & reports cleared! Ready for production.', 'success');
    }
  });

  container.querySelector('#btn-export-csv')?.addEventListener('click', () => {
    const rows = [
      ['OrderNo', 'Date', 'Type', 'Table', 'Source', 'Method', 'SubtotalUSD', 'DiscountUSD', 'TotalUSD', 'TotalKHR', 'Status'],
      ...state.orders.map((o) => [
        o.orderNo,
        new Date(o.createdAt).toISOString(),
        o.orderType,
        o.tableCode || '',
        o.source,
        o.paymentMethod || '',
        o.subtotal.toFixed(2),
        (o.discountUsd || 0).toFixed(2),
        o.total.toFixed(2),
        Math.round(o.total * rate),
        o.status === 'voided' ? 'voided' : o.paymentStatus,
      ]),
    ];
    downloadCsv(`7teenpos-sales-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    showToast('CSV exported', 'success');
  });

  container.querySelectorAll('[data-reprint]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ord = state.orders.find((o) => o.id === btn.dataset.reprint);
      if (ord) openReceiptModal(ord, 'customer');
    });
  });

  container.querySelectorAll('[data-void]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('Void this order?')) {
        store.voidOrder(btn.dataset.void);
        showToast('Order voided', 'warning');
      }
    });
  });
}
