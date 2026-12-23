// Kitchen & Bar Display System (KDS) View
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatElapsed, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { openReceiptModal } from '../components/modals.js';

export function renderKitchenView(container) {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);

  const station = ui.kitchenStation || 'all';
  const activeOrders = state.orders
    .filter((o) => o.status !== 'voided' && ['pending', 'preparing', 'ready'].includes(o.kitchenStatus))
    .map((o) => {
      const stationItems = station === 'all' ? o.items : o.items.filter((i) => i.station === station);
      return { order: o, items: stationItems };
    })
    .filter((entry) => entry.items.length > 0)
    .sort((a, b) => a.order.createdAt - b.order.createdAt);

  const countStatus = (s) =>
    state.orders.filter((o) => o.status !== 'voided' && o.kitchenStatus === s).length;

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('kitchenTitle')}</h1>
          <p>${t('kitchenSubtitle')}</p>
        </div>
        <div class="pill-tabs">
          <button type="button" class="pill-tab ${station === 'all' ? 'active' : ''}" data-kds-station="all">${t('allStations')}</button>
          <button type="button" class="pill-tab ${station === 'kitchen' ? 'active' : ''}" data-kds-station="kitchen">${t('kitchenStation')}</button>
          <button type="button" class="pill-tab ${station === 'bar' ? 'active' : ''}" data-kds-station="bar">${t('barStation')}</button>
        </div>
      </div>

      <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(120px,1fr))">
        <div class="kpi-card">
          <span class="kpi-label">${t('pending')}</span>
          <span class="kpi-value num" style="color:var(--warning)">${countStatus('pending')}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${t('preparing')}</span>
          <span class="kpi-value num" style="color:var(--info)">${countStatus('preparing')}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${t('ready')}</span>
          <span class="kpi-value num" style="color:var(--success)">${countStatus('ready')}</span>
        </div>
      </div>

      ${
        activeOrders.length === 0
          ? `<div class="card"><div class="empty-state" style="padding:60px 20px">${icon('check', 40)}<div class="fw-600">${t('noActiveTickets')}</div></div></div>`
          : `<div class="kds-board">
              ${activeOrders
                .map(({ order, items }) => {
                  const mins = (Date.now() - order.createdAt) / 60000;
                  const urgent = mins >= 10;
                  return `
                    <div class="kds-ticket status-${order.kitchenStatus}">
                      <div class="kds-ticket-head">
                        <div>
                          <div class="kds-order-no">#${escapeHtml(order.orderNo)} ${order.tableCode ? `· ${escapeHtml(order.tableCode)}` : ''}</div>
                          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:4px">
                            <span class="badge badge-neutral">${t(order.orderType)}</span>
                            <span class="badge ${order.source === 'qr' ? 'badge-info' : 'badge-neutral'}">${order.source === 'qr' ? t('sourceQr') : t('sourcePos')}</span>
                          </div>
                        </div>
                        <span class="kds-timer ${urgent ? 'urgent' : ''}" data-timer-ts="${order.createdAt}">${formatElapsed(order.createdAt)}</span>
                      </div>

                      <div class="kds-items">
                        ${items
                          .map(
                            (it) => `
                            <div class="kds-item-row ${it.done ? 'done' : ''}" data-kds-toggle="${order.id}|${escapeHtml(it.key)}">
                              <span class="kds-qty num">${it.qty}</span>
                              <div style="min-width:0;flex:1">
                                <div class="fw-600" style="font-size:13px">${escapeHtml(getLocalized(it.name, lang))}</div>
                                ${it.mods?.length ? `<div class="text-xs muted">${escapeHtml(it.mods.join(' · '))}</div>` : ''}
                                ${it.note ? `<div class="text-xs" style="color:var(--warning);font-weight:600">* ${escapeHtml(it.note)}</div>` : ''}
                              </div>
                              <span class="text-xs subtle">${it.station === 'bar' ? 'BAR' : 'KIT'}</span>
                            </div>
                          `
                          )
                          .join('')}
                      </div>

                      <div class="kds-ticket-foot">
                        <button type="button" class="btn btn-secondary btn-icon" title="${t('printKitchen')}" data-kds-print="${order.id}">${icon('printer', 15)}</button>
                        ${
                          order.kitchenStatus === 'pending'
                            ? `<button type="button" class="btn btn-primary" style="flex:1" data-kds-status="${order.id}|preparing">${t('startPrep')}</button>`
                            : order.kitchenStatus === 'preparing'
                            ? `<button type="button" class="btn btn-success" style="flex:1" data-kds-status="${order.id}|ready">${t('markReady')}</button>`
                            : `<button type="button" class="btn btn-secondary" style="flex:1" data-kds-status="${order.id}|served">${icon('check', 15)} ${t('markServed')}</button>`
                        }
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }
    </div>
  `;

  container.querySelectorAll('[data-kds-station]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.kitchenStation = btn.dataset.kdsStation;
      store.emit();
    });
  });

  container.querySelectorAll('[data-kds-toggle]').forEach((row) => {
    row.addEventListener('click', () => {
      const [ordId, key] = row.dataset.kdsToggle.split('|');
      store.toggleKitchenItemDone(ordId, key);
    });
  });

  container.querySelectorAll('[data-kds-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [ordId, status] = btn.dataset.kdsStatus.split('|');
      store.setKitchenStatus(ordId, status);
    });
  });

  container.querySelectorAll('[data-kds-print]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ord = state.orders.find((o) => o.id === btn.dataset.kdsPrint);
      if (ord) openReceiptModal(ord, 'kitchen');
    });
  });
}
