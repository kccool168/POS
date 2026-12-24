// Order History, Receipt & Cup Label Reprint, and Audited Void View
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatDateTime, formatKhr, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { loadPrinterConfig } from '../utils/printer.js';
import { openCheckoutModal, openReceiptModal, openVoidOrderModal, showToast } from '../components/modals.js';

export function renderOrdersView(container) {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;
  const perms = store.getPermissions();

  const filter = ui.ordersFilter || 'all';
  const query = (ui.ordersSearch || '').trim().toLowerCase();

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const todayTs = startOfDay.getTime();

  const todayOrders = state.orders.filter((o) => (o.createdAt || 0) >= todayTs);
  const paidCount = state.orders.filter((o) => o.status !== 'voided' && o.paymentStatus === 'paid').length;
  const unpaidCount = state.orders.filter((o) => o.status !== 'voided' && o.paymentStatus !== 'paid').length;
  const voidCount = state.orders.filter((o) => o.status === 'voided').length;

  const filtered = state.orders.filter((o) => {
    if (filter === 'paid' && !(o.status !== 'voided' && o.paymentStatus === 'paid')) return false;
    if (filter === 'unpaid' && !(o.status !== 'voided' && o.paymentStatus !== 'paid')) return false;
    if (filter === 'voided' && o.status !== 'voided') return false;
    if (!query) return true;
    const itemsText = (o.items || [])
      .map((it) => `${it.name?.en || ''} ${it.name?.km || ''} ${it.name?.zh || ''}`)
      .join(' ')
      .toLowerCase();
    return (
      String(o.orderNo || '').toLowerCase().includes(query) ||
      String(o.tableCode || '').toLowerCase().includes(query) ||
      String(o.cashierName || '').toLowerCase().includes(query) ||
      String(o.paymentMethod || '').toLowerCase().includes(query) ||
      itemsText.includes(query)
    );
  });

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('ordersTitle')}</h1>
          <p>${t('ordersSubtitle')}</p>
        </div>
        <button type="button" class="btn btn-secondary" id="btn-open-display-from-orders">
          ${icon('tv', 15)} ${t('customerDisplay')}
        </button>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">${t('todayOrders')}</div>
          <div class="kpi-value num">${todayOrders.length}</div>
          <div class="kpi-sub">${state.orders.length} total stored</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${t('paid')}</div>
          <div class="kpi-value num" style="color:var(--success)">${paidCount}</div>
          <div class="kpi-sub">Ready for 1-tap reprint</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${t('unpaid')}</div>
          <div class="kpi-value num" style="color:var(--warning)">${unpaidCount}</div>
          <div class="kpi-sub">Open dine-in / QR bills</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${t('voided')}</div>
          <div class="kpi-value num" style="color:var(--danger)">${voidCount}</div>
          <div class="kpi-sub">Audited with reason</div>
        </div>
      </div>

      <div class="pos-toolbar" style="margin-bottom:14px">
        <div class="search-wrap" style="max-width:340px">
          ${icon('search', 16)}
          <input id="orders-search" class="input" type="search" value="${escapeHtml(ui.ordersSearch || '')}" placeholder="${escapeHtml(t('searchOrders'))}" />
        </div>
        <div class="pill-tabs" style="padding-bottom:0">
          ${[
            ['all', `${t('all')} (${state.orders.length})`],
            ['paid', `${t('paid')} (${paidCount})`],
            ['unpaid', `${t('unpaid')} (${unpaidCount})`],
            ['voided', `${t('voided')} (${voidCount})`],
          ]
            .map(
              ([id, label]) => `<button type="button" class="pill-tab ${filter === id ? 'active' : ''}" data-order-filter="${id}">${label}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${t('orderNo')}</th>
              <th>Items</th>
              <th>Type / Staff</th>
              <th>${t('status')}</th>
              <th style="text-align:right">${t('total')}</th>
              <th style="text-align:right">${t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="6" style="text-align:center;padding:34px;color:var(--text-muted)">No orders match this filter.</td></tr>`
                : filtered
                    .slice(0, 80)
                    .map((o) => {
                      const isVoided = o.status === 'voided';
                      const isPaid = o.paymentStatus === 'paid';
                      const itemSummary = (o.items || [])
                        .map((it) => `${it.qty}× ${getLocalized(it.name, lang)}${it.mods?.length ? ` (${it.mods.join(', ')})` : ''}`)
                        .join(', ');
                      const totalCups = (o.items || []).reduce((s, it) => s + (Number(it.qty) || 1), 0);
                      return `
                        <tr style="${isVoided ? 'opacity:0.68' : ''}">
                          <td>
                            <div class="fw-700 num">#${escapeHtml(o.orderNo)}</div>
                            <div class="text-xs subtle">${formatDateTime(o.createdAt)}</div>
                          </td>
                          <td style="max-width:300px">
                            <div class="text-sm fw-600" style="white-space:normal;line-height:1.35">${escapeHtml(itemSummary)}</div>
                            ${
                              isVoided && o.voidReason
                                ? `<div class="text-xs" style="color:var(--danger);margin-top:3px">Reason: ${escapeHtml(o.voidReason)}${o.voidedBy ? ` · by ${escapeHtml(o.voidedBy)}` : ''}</div>`
                                : ''
                            }
                          </td>
                          <td>
                            <div class="text-sm fw-600">${escapeHtml(t(o.orderType))}${o.tableCode ? ` · ${escapeHtml(o.tableCode)}` : ''}</div>
                            <div class="text-xs muted">${escapeHtml(o.cashierName || '')}</div>
                          </td>
                          <td>
                            ${
                              isVoided
                                ? `<span class="badge badge-danger">${t('voided')}</span>`
                                : isPaid
                                ? `<span class="badge badge-success">${String(o.paymentMethod || 'cash').toUpperCase()}</span>`
                                : `<span class="badge badge-warning">${t('unpaid')}</span>`
                            }
                          </td>
                          <td style="text-align:right">
                            <div class="fw-700 num">${formatUsd(o.total)}</div>
                            <div class="text-xs subtle num">${formatKhr(o.total, rate)}</div>
                          </td>
                          <td style="text-align:right">
                            <div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                              ${
                                !isVoided && !isPaid
                                  ? `<button type="button" class="btn btn-primary btn-sm" data-ord-pay="${o.id}">${icon('cash', 13)} ${t('payNow')}</button>`
                                  : ''
                              }
                              <button type="button" class="btn btn-secondary btn-sm" data-ord-receipt="${o.id}" title="${escapeHtml(t('reprintReceipt'))}">
                                ${icon('printer', 13)} ${t('reprintReceipt')}
                              </button>
                              <button type="button" class="btn btn-ghost btn-sm" data-ord-labels="${o.id}" title="${escapeHtml(t('cupLabels'))}">
                                ${icon('tag', 13)} ${totalCups}
                              </button>
                              ${
                                !isVoided && perms.canVoid
                                  ? `<button type="button" class="btn btn-danger-soft btn-sm" data-ord-void="${o.id}">${icon('trash', 13)} ${t('voidOrder')}</button>`
                                  : ''
                              }
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  const searchEl = container.querySelector('#orders-search');
  searchEl?.addEventListener('input', (e) => {
    store.ui.ordersSearch = e.target.value;
    const pos = e.target.selectionStart;
    renderOrdersView(container);
    const next = container.querySelector('#orders-search');
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  });

  container.querySelectorAll('[data-order-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.ordersFilter = btn.dataset.orderFilter;
      renderOrdersView(container);
    });
  });

  container.querySelector('#btn-open-display-from-orders')?.addEventListener('click', () => {
    store.setRoute('display');
  });

  container.querySelectorAll('[data-ord-receipt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = state.orders.find((o) => o.id === btn.dataset.ordReceipt);
      if (order) openReceiptModal(order, 'customer');
    });
  });

  container.querySelectorAll('[data-ord-labels]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = state.orders.find((o) => o.id === btn.dataset.ordLabels);
      if (order) openReceiptModal(order, 'labels');
    });
  });

  container.querySelectorAll('[data-ord-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = state.orders.find((o) => o.id === btn.dataset.ordPay);
      if (!order) return;
      openCheckoutModal({
        totalUsd: order.total,
        orderNoPreview: order.orderNo,
        onComplete(payment) {
          const updated = store.completeOrderPayment(order.id, payment);
          showToast(`${t('paymentSuccess')} (#${order.orderNo})`, 'success');
          if (updated) {
            openReceiptModal(updated, 'customer', { autoPrint: Boolean(loadPrinterConfig().autoPrintReceipt) });
          }
        },
      });
    });
  });

  container.querySelectorAll('[data-ord-void]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = state.orders.find((o) => o.id === btn.dataset.ordVoid);
      if (order) openVoidOrderModal(order);
    });
  });
}
