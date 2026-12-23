// Mobile-First Customer QR Self-Order Menu (syncs live via Supabase when connected)
import { store } from '../data/store.js';
import { createTranslator, LANGUAGES } from '../data/i18n.js';
import { escapeHtml, formatKhr, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { openModifierModal, showToast } from '../components/modals.js';

let qrCart = [];
let qrCategory = 'all';
let qrSubmittedOrderId = null;

export function renderCustomerOrderView(container) {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;
  const tableCode = ui.qrTableCode || 'T1';
  const catMap = Object.fromEntries(state.categories.map((c) => [c.id, c]));
  const isCloudLive = ui.cloud?.status === 'connected';
  const liveOrder = qrSubmittedOrderId
    ? state.orders.find((o) => o.id === qrSubmittedOrderId)
    : null;

  const items = state.menu.filter((m) => qrCategory === 'all' || m.categoryId === qrCategory);
  const totalUsd = qrCart.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const totalCount = qrCart.reduce((s, l) => s + l.qty, 0);

  const steps = ['pending', 'preparing', 'ready', 'served'];
  const currentStepIdx = liveOrder ? Math.max(0, steps.indexOf(liveOrder.kitchenStatus)) : 0;

  container.innerHTML = `
    <div class="qr-customer-shell">
      <div class="qr-customer-topbar">
        <button type="button" class="btn btn-secondary btn-sm" id="qr-back-btn">
          ${icon('arrowLeft', 15)} ${t('backToPos')}
        </button>
        <div class="lang-switch">
          ${LANGUAGES.map(
            (l) => `<button type="button" class="lang-btn ${lang === l.code ? 'active' : ''}" data-qr-lang="${l.code}">${l.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="qr-phone-frame">
        <div class="qr-phone-header">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
            <div class="qr-brand-row">
              <img src="./icons/logo-7teen.png" alt="7Teen Café" class="qr-brand-logo" />
              <div>
                <h1>${escapeHtml(state.settings.storeName)}</h1>
                <div style="font-size:12px;opacity:0.9">${escapeHtml(t('qrOrderingFor'))}: <strong>${t('table')} ${escapeHtml(tableCode)}</strong></div>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
              <span class="badge" style="background:rgba(248,243,231,0.22);color:#fff;border:1px solid rgba(248,243,231,0.35)">${icon('qr', 13)} ${escapeHtml(tableCode)}</span>
              <span style="font-size:10.5px;color:${isCloudLive ? '#bbf7d0' : '#dbeafe'};font-weight:600">
                ● ${isCloudLive ? t('cloudLive') : t('cloudLocal')}
              </span>
            </div>
          </div>

          <div class="pill-tabs" style="flex-wrap:wrap;gap:5px;padding-bottom:0">
            <button type="button" class="pill-tab ${qrCategory === 'all' ? 'active' : ''}" data-qr-cat="all" style="padding:5px 11px;font-size:11.5px;${qrCategory === 'all' ? 'background:#F8F3E7;border-color:#F8F3E7;color:#1371B8;box-shadow:0 2px 6px rgba(0,0,0,0.14)' : 'background:rgba(255,255,255,0.16);border-color:transparent;color:#F8F3E7;box-shadow:none'}">${t('all')}</button>
            ${state.categories
              .map(
                (c) => `<button type="button" class="pill-tab ${qrCategory === c.id ? 'active' : ''}" data-qr-cat="${c.id}" style="padding:5px 11px;font-size:11.5px;${qrCategory === c.id ? 'background:#F8F3E7;border-color:#F8F3E7;color:#1371B8;box-shadow:0 2px 6px rgba(0,0,0,0.14)' : 'background:rgba(255,255,255,0.16);border-color:transparent;color:#F8F3E7;box-shadow:none'}">${escapeHtml(getLocalized(c.name, lang))}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="qr-phone-scroll">
          ${
            liveOrder
              ? `
                <div class="card card-pad" style="text-align:center;margin:auto 0;display:flex;flex-direction:column;align-items:center;gap:12px">
                  <div style="width:54px;height:54px;border-radius:50%;background:var(--success-soft);color:var(--success);display:flex;align-items:center;justify-content:center">
                    ${icon('check', 28)}
                  </div>
                  <h2>${t('orderPlacedThanks')}</h2>
                  <div class="badge badge-primary num" style="font-size:14px">${t('orderNo')} #${escapeHtml(liveOrder.orderNo)} · ${t('table')} ${escapeHtml(tableCode)}</div>

                  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;width:100%;margin-top:4px">
                    ${steps
                      .map((st, idx) => {
                        const done = idx <= currentStepIdx;
                        return `
                          <div style="display:flex;flex-direction:column;align-items:center;gap:4px">
                            <div style="width:100%;height:5px;border-radius:99px;background:${done ? 'var(--primary)' : 'var(--bg-muted)'}"></div>
                            <span style="font-size:11px;font-weight:${done ? 700 : 500};color:${done ? 'var(--primary-text)' : 'var(--text-muted)'}">${t(st)}</span>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>

                  <p class="text-sm muted">${t('orderPlacedHint')}</p>
                  <button type="button" class="btn btn-primary" id="qr-order-more">${t('orderMore')}</button>
                </div>
              `
              : items
                  .map((item) => {
                    const cat = catMap[item.categoryId] || { icon: 'bowl', tone: 'tone-mains' };
                    const qtyInCart = qrCart.filter((l) => l.itemId === item.id).reduce((s, l) => s + l.qty, 0);
                    return `
                      <div class="qr-menu-item">
                        <div class="qr-menu-thumb">
                          ${
                            item.image
                              ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(getLocalized(item.name, lang))}" />`
                              : `<div class="product-tile-fallback ${cat.tone}">${icon(cat.icon, 24)}</div>`
                          }
                        </div>
                        <div style="min-width:0">
                          <div class="fw-700" style="font-size:13.5px">${escapeHtml(getLocalized(item.name, lang))}</div>
                          <div class="num fw-600" style="color:var(--primary-text);margin-top:3px">${formatUsd(item.price)}</div>
                          <div class="text-xs subtle num">${formatKhr(item.price, rate)}</div>
                        </div>
                        <button type="button" class="btn ${qtyInCart ? 'btn-primary' : 'btn-secondary'} btn-sm" data-qr-add="${item.id}">
                          ${qtyInCart ? `${qtyInCart} +` : icon('plus', 15)}
                        </button>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>

        ${
          !liveOrder && totalCount > 0
            ? `
              <div class="qr-phone-footer">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:13px">
                  <span class="muted fw-600">${totalCount} ${t('items')}</span>
                  <span class="num fw-700">${formatUsd(totalUsd)} <span class="subtle" style="font-weight:500">(${formatKhr(totalUsd, rate)})</span></span>
                </div>
                <button type="button" class="btn btn-primary btn-lg" style="width:100%" id="qr-submit-btn">
                  ${icon('check', 18)} ${t('placeOrder')}
                </button>
              </div>
            `
            : ''
        }
      </div>
    </div>
  `;

  container.querySelector('#qr-back-btn')?.addEventListener('click', () => {
    qrSubmittedOrderId = null;
    store.setRoute('tables');
  });

  container.querySelectorAll('[data-qr-lang]').forEach((btn) => {
    btn.addEventListener('click', () => store.setLang(btn.dataset.qrLang));
  });

  container.querySelectorAll('[data-qr-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      qrCategory = btn.dataset.qrCat;
      renderCustomerOrderView(container);
    });
  });

  container.querySelectorAll('[data-qr-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = state.menu.find((m) => m.id === btn.dataset.qrAdd);
      if (!item) return;
      const pushLine = (mods = [], delta = 0, note = '') => {
        const key = `${item.id}|${mods.join(',')}|${note}`;
        const existing = qrCart.find((l) => l.key === key);
        if (existing) existing.qty += 1;
        else {
          qrCart.push({
            key,
            itemId: item.id,
            name: item.name,
            qty: 1,
            unitPrice: item.price + delta,
            station: item.station || 'kitchen',
            mods,
            note,
            done: false,
          });
        }
        renderCustomerOrderView(container);
      };
      if (item.modifierGroups?.length) {
        openModifierModal(item, pushLine);
      } else {
        pushLine();
      }
    });
  });

  container.querySelector('#qr-submit-btn')?.addEventListener('click', () => {
    if (!qrCart.length) return;
    const order = store.createOrder({
      items: qrCart,
      orderType: 'dineIn',
      tableCode,
      source: 'qr',
      payment: null,
    });
    qrSubmittedOrderId = order.id;
    qrCart = [];
    showToast(`${t('orderSentKitchen')} (#${order.orderNo})`, 'success');
    renderCustomerOrderView(container);
  });

  container.querySelector('#qr-order-more')?.addEventListener('click', () => {
    qrSubmittedOrderId = null;
    renderCustomerOrderView(container);
  });
}
