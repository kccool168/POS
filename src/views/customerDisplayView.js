// Customer-Facing Counter Screen & Live Order Pickup Queue (#display)
// Syncs live orders via Supabase Cloud Live AND live cashier cart/KHQR via BroadcastChannel / localStorage.
import { DISPLAY_LIVE_KEY, store } from '../data/store.js';
import { createTranslator, LANGUAGES } from '../data/i18n.js';
import { escapeHtml, formatKhr, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { renderQrInto, resolvePaymentQr } from '../utils/qr.js';

let liveDisplayData = null;
let displayListenersBound = false;
let clockTimer = null;

function readLiveDisplay() {
  try {
    const raw = localStorage.getItem(DISPLAY_LIVE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return null;
}

function bindLiveDisplayChannels() {
  if (displayListenersBound) return;
  displayListenersBound = true;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('7teenpos_display');
      ch.onmessage = (evt) => {
        if (evt?.data) {
          liveDisplayData = evt.data;
          if (store.ui.route === 'display') store.emit(false);
        }
      };
    }
  } catch {
    // ignore
  }

  window.addEventListener('storage', (evt) => {
    if (evt.key === DISPLAY_LIVE_KEY && evt.newValue) {
      try {
        liveDisplayData = JSON.parse(evt.newValue);
        if (store.ui.route === 'display') store.emit(false);
      } catch {
        // ignore
      }
    }
  });
}

export function renderCustomerDisplayView(container) {
  bindLiveDisplayChannels();
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const s = state.settings;
  const rate = Number(s.exchangeRate) || 4100;
  const isCloudLive = ui.cloud?.status === 'connected';

  // Read latest cashier broadcast (ignore stale data older than 20 minutes)
  const stored = liveDisplayData || readLiveDisplay();
  const activeCartData =
    stored && Date.now() - (stored.ts || 0) < 20 * 60 * 1000 && Array.isArray(stored.cart) && stored.cart.length > 0
      ? stored
      : null;

  const readyOrders = state.orders
    .filter((o) => o.status !== 'voided' && o.kitchenStatus === 'ready')
    .slice(0, 8);
  const preparingOrders = state.orders
    .filter((o) => o.status !== 'voided' && (o.kitchenStatus === 'preparing' || o.kitchenStatus === 'pending'))
    .slice(0, 10);

  const dueUsd = activeCartData
    ? Number(activeCartData.checkoutTotalUsd ?? activeCartData.totals?.total ?? 0)
    : 0;
  const provider = activeCartData?.checkoutMethod === 'aba' ? 'aba' : 'khqr';
  const qrInfo = resolvePaymentQr({
    settings: s,
    provider,
    amountUsd: dueUsd,
    orderNo: activeCartData?.orderNo || '',
  });

  const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  container.innerHTML = `
    <div class="cfd-shell">
      <header class="cfd-topbar">
        <div class="cfd-brand">
          <img src="./icons/logo-7teen.png" alt="7Teen Café" class="cfd-logo" />
          <div>
            <div class="cfd-title">${escapeHtml(s.storeName)}</div>
            <div class="cfd-sub">
              ${escapeHtml(s.storeAddress || '')}
              ${isCloudLive ? ` · <span style="color:#bbf7d0;font-weight:700">● ${t('cloudLive')}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="cfd-controls">
          <div class="cfd-clock num" id="cfd-clock">${nowStr}</div>
          <div class="lang-switch" style="background:rgba(255,255,255,0.18)">
            ${LANGUAGES.map(
              (l) => `<button type="button" class="lang-btn ${lang === l.code ? 'active' : ''}" data-cfd-lang="${l.code}" style="${lang === l.code ? 'color:#1371B8' : 'color:#fff'}">${l.label}</button>`
            ).join('')}
          </div>
          <button type="button" class="btn btn-sm" id="cfd-fullscreen-btn" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.3)">
            ${icon('tv', 14)} Fullscreen
          </button>
          <button type="button" class="btn btn-sm" id="cfd-back-btn" style="background:#F8F3E7;color:#1371B8;font-weight:700">
            ${icon('arrowLeft', 14)} ${t('backToPos')}
          </button>
        </div>
      </header>

      <div class="cfd-grid">
        <!-- Left: Live Order Pickup Queue -->
        <section class="cfd-queue-panel">
          <div class="cfd-queue-card ready">
            <div class="cfd-queue-head">
              <span>${icon('check', 20)} ${t('readyForPickup')}</span>
              <span class="cfd-queue-count num">${readyOrders.length}</span>
            </div>
            <div class="cfd-ticket-grid">
              ${
                readyOrders.length === 0
                  ? `<div class="cfd-empty">${t('noReadyOrders')}</div>`
                  : readyOrders
                      .map(
                        (o) => `
                        <div class="cfd-ticket ready num">
                          <div class="cfd-ticket-no">#${escapeHtml(o.orderNo)}</div>
                          ${o.tableCode ? `<div class="cfd-ticket-meta">${t('table')} ${escapeHtml(o.tableCode)}</div>` : `<div class="cfd-ticket-meta">${escapeHtml(t(o.orderType))}</div>`}
                        </div>
                      `
                      )
                      .join('')
              }
            </div>
          </div>

          <div class="cfd-queue-card preparing">
            <div class="cfd-queue-head">
              <span>${icon('coffee', 20)} ${t('nowPreparing')}</span>
              <span class="cfd-queue-count num">${preparingOrders.length}</span>
            </div>
            <div class="cfd-ticket-grid">
              ${
                preparingOrders.length === 0
                  ? `<div class="cfd-empty">${t('allCaughtUpQueue')}</div>`
                  : preparingOrders
                      .map(
                        (o) => `
                        <div class="cfd-ticket preparing num">
                          <div class="cfd-ticket-no">#${escapeHtml(o.orderNo)}</div>
                          ${o.tableCode ? `<div class="cfd-ticket-meta">${t('table')} ${escapeHtml(o.tableCode)}</div>` : `<div class="cfd-ticket-meta">${escapeHtml(t(o.orderType))}</div>`}
                        </div>
                      `
                      )
                      .join('')
              }
            </div>
          </div>
        </section>

        <!-- Right: Live Order Total + Real Zero-Fee ABA / KHQR Scan Card -->
        <aside class="cfd-pay-panel">
          ${
            activeCartData
              ? `
                <div class="cfd-live-cart">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                    <h2 style="font-size:18px;color:var(--primary)">${t('yourOrder')} #${escapeHtml(activeCartData.orderNo || '')}</h2>
                    <span class="badge badge-primary">${activeCartData.cart.reduce((s, l) => s + l.qty, 0)} ${t('items')}</span>
                  </div>
                  <div class="cfd-cart-list">
                    ${activeCartData.cart
                      .map(
                        (l) => `
                        <div class="cfd-cart-row">
                          <div style="min-width:0">
                            <div class="fw-700">${l.qty}× ${escapeHtml(getLocalized(l.name, lang))}</div>
                            ${l.mods?.length ? `<div class="text-xs muted">${escapeHtml(l.mods.join(' · '))}</div>` : ''}
                          </div>
                          <div class="fw-700 num">${formatUsd(l.unitPrice * l.qty)}</div>
                        </div>
                      `
                      )
                      .join('')}
                  </div>
                  <div class="cfd-total-box">
                    <div>
                      <div class="text-xs fw-700 muted">${t('total')}</div>
                      <div class="cfd-total-usd num">${formatUsd(dueUsd)}</div>
                    </div>
                    <div class="cfd-total-khr num">${formatKhr(dueUsd, rate)}</div>
                  </div>
                </div>
              `
              : `
                <div class="cfd-welcome-banner">
                  <img src="./icons/logo-7teen.png" alt="7Teen Café" style="width:76px;height:76px;border-radius:50%;border:3px solid var(--primary-ring)" />
                  <h2 style="font-size:21px;color:var(--primary)">${t('welcomeCustomer')}</h2>
                  <p class="text-sm muted">${escapeHtml(s.receiptFooter || '')}</p>
                </div>
              `
          }

          <div class="cfd-qr-card">
            <div class="khqr-header ${provider === 'aba' ? 'aba' : ''}">
              <span>${provider === 'aba' ? 'ABA PAY · KHQR' : 'KHQR · ABA PAY'}</span>
              <span style="font-size:11px;opacity:0.95">${qrInfo.isReal ? 'ZERO-FEE LIVE' : 'DEMO'}</span>
            </div>
            <div class="cfd-qr-body">
              ${
                qrInfo.mode === 'static-image'
                  ? `<img src="${escapeHtml(qrInfo.imageDataUrl)}" alt="ABA KHQR" style="width:210px;max-height:220px;object-fit:contain;border-radius:10px" />`
                  : `<div id="cfd-qr-slot" style="width:196px;height:196px;display:flex;align-items:center;justify-content:center"></div>`
              }
              <div class="fw-700" style="font-size:13.5px;color:var(--text-primary);margin-top:6px">
                ${
                  dueUsd > 0
                    ? `${t('scanToPay')} · <span style="color:var(--primary)">${formatUsd(dueUsd)}</span>`
                    : `${escapeHtml(qrInfo.merchantName || s.storeName)}`
                }
              </div>
              <div class="text-xs muted">ABA · Bakong · ACLEDA · Wing · All KHQR Banks</div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  `;

  // Render QR SVG if not static image
  const qrSlot = container.querySelector('#cfd-qr-slot');
  if (qrSlot && qrInfo.payload) {
    renderQrInto(qrSlot, qrInfo.payload, { dark: provider === 'aba' ? '#00425c' : '#111111' });
  }

  container.querySelectorAll('[data-cfd-lang]').forEach((btn) => {
    btn.addEventListener('click', () => store.setLang(btn.dataset.cfdLang));
  });

  container.querySelector('#cfd-back-btn')?.addEventListener('click', () => {
    store.setRoute('pos');
  });

  container.querySelector('#cfd-fullscreen-btn')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    const el = document.getElementById('cfd-clock');
    if (el) {
      el.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } else if (clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  }, 15000);
}
