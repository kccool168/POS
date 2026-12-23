// Table Management Floor Plan & QR Self-Order Launcher
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatElapsed, formatKhr, formatUsd } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { loadPrinterConfig } from '../utils/printer.js';
import { openAddTableModal, openCheckoutModal, openReceiptModal, openTableQrModal, showToast } from '../components/modals.js';

export function renderTablesView(container) {
  const { state } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;

  const zones = ['All', ...Array.from(new Set(state.tables.map((tb) => tb.zone)))];
  let activeZone = container.dataset.zone || 'All';
  if (!zones.includes(activeZone)) activeZone = 'All';

  const statusBadge = {
    available: 'badge-success',
    occupied: 'badge-primary',
    billing: 'badge-warning',
    reserved: 'badge-info',
  };

  const countByStatus = (s) => state.tables.filter((tb) => tb.status === s).length;
  const visible = activeZone === 'All' ? state.tables : state.tables.filter((tb) => tb.zone === activeZone);

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('tablesTitle')}</h1>
          <p>${t('tablesSubtitle')}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-table">${icon('plus', 16)} ${t('addTable')}</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">${t('available')}</span>
          <span class="kpi-value num" style="color:var(--success)">${countByStatus('available')}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${t('occupied')}</span>
          <span class="kpi-value num" style="color:var(--primary)">${countByStatus('occupied')}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${t('billing')}</span>
          <span class="kpi-value num" style="color:var(--warning)">${countByStatus('billing')}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${t('reserved')}</span>
          <span class="kpi-value num" style="color:var(--info)">${countByStatus('reserved')}</span>
        </div>
      </div>

      <div class="pill-tabs" style="margin-bottom:16px">
        ${zones
          .map((z) => `<button type="button" class="pill-tab ${activeZone === z ? 'active' : ''}" data-zone="${escapeHtml(z)}">${z === 'All' ? t('all') : escapeHtml(t('zone_' + z))}</button>`)
          .join('')}
      </div>

      <div class="tables-grid">
        ${visible
          .map((tb) => {
            const ord = state.orders.find((o) => o.id === tb.activeOrderId && o.status === 'open');
            return `
              <div class="table-card status-${tb.status}">
                <div class="table-card-top">
                  <div>
                    <div class="table-number">${escapeHtml(tb.code)}</div>
                    <div class="table-seats">${escapeHtml(t('zone_' + tb.zone))} · ${tb.seats} ${t('seats')}</div>
                  </div>
                  <span class="badge ${statusBadge[tb.status] || 'badge-neutral'}">
                    <span class="badge-dot"></span> ${t(tb.status)}
                  </span>
                </div>

                <div class="table-order-info">
                  ${
                    ord
                      ? `<div class="fw-700 num" style="color:var(--text-primary)">#${escapeHtml(ord.orderNo)} · ${formatUsd(ord.total)}</div>
                         <div class="text-xs num muted">${formatKhr(ord.total, rate)} · ${formatElapsed(ord.createdAt)} · ${t(ord.kitchenStatus)}</div>`
                      : `<div class="text-xs subtle">${tb.status === 'reserved' ? 'Guest reservation held' : 'Ready for walk-in or QR scan'}</div>`
                  }
                </div>

                <div class="table-actions">
                  ${
                    ord
                      ? `<button type="button" class="btn btn-primary btn-sm" data-pay-table-ord="${ord.id}">${icon('cash', 14)} ${t('payNow')}</button>`
                      : `<button type="button" class="btn btn-primary btn-sm" data-open-pos="${escapeHtml(tb.code)}">${icon('pos', 14)} ${t('openPos')}</button>`
                  }
                  <button type="button" class="btn btn-secondary btn-sm" data-show-qr="${tb.id}">${icon('qr', 14)} ${t('showQr')}</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-sim-qr="${escapeHtml(tb.code)}">${icon('smartphone', 14)} ${t('customerMenu')}</button>
                  ${
                    tb.status !== 'available'
                      ? `<button type="button" class="btn btn-ghost btn-sm" data-clear-table="${tb.id}">${t('markClean')}</button>`
                      : `<button type="button" class="btn btn-ghost btn-sm" data-reserve-table="${tb.id}">${t('reserved')}</button>`
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;

  container.querySelector('#btn-add-table')?.addEventListener('click', openAddTableModal);
  container.querySelectorAll('[data-zone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.dataset.zone = btn.dataset.zone;
      renderTablesView(container);
    });
  });
  container.querySelectorAll('[data-open-pos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.setRoute('pos', { orderType: 'dineIn', selectedTableCode: btn.dataset.openPos });
    });
  });
  container.querySelectorAll('[data-show-qr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tb = state.tables.find((x) => x.id === btn.dataset.showQr);
      if (tb) openTableQrModal(tb);
    });
  });
  container.querySelectorAll('[data-sim-qr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.setRoute('qrOrder', { qrTableCode: btn.dataset.simQr });
    });
  });
  container.querySelectorAll('[data-clear-table]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.updateTableStatus(btn.dataset.clearTable, 'available');
      showToast('Table marked available', 'success');
    });
  });
  container.querySelectorAll('[data-reserve-table]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.updateTableStatus(btn.dataset.reserveTable, 'reserved');
    });
  });
  container.querySelectorAll('[data-pay-table-ord]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ord = state.orders.find((o) => o.id === btn.dataset.payTableOrd);
      if (!ord) return;
      openCheckoutModal({
        totalUsd: ord.total,
        orderNoPreview: ord.orderNo,
        onComplete(payment) {
          const paid = store.completeOrderPayment(ord.id, payment);
          showToast(`${t('paymentSuccess')} (#${ord.orderNo})`, 'success');
          if (paid) openReceiptModal(paid, 'customer', { autoPrint: Boolean(loadPrinterConfig().autoPrintReceipt) });
        },
      });
    });
  });
}
