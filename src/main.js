// Main Application Entry & Shell Renderer for 7TeenPOS
import './styles/tokens.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/pos.css';
import './styles/views.css';
import './styles/print.css';

import { store } from './data/store.js';
import { createTranslator, LANGUAGES } from './data/i18n.js';
import { escapeHtml, formatElapsed, getLocalized } from './utils/format.js';
import { icon } from './utils/icons.js';
import { openStaffSwitchModal, showToast } from './components/modals.js';

import { renderPosView } from './views/posView.js';
import { renderOrdersView } from './views/ordersView.js';
import { renderTablesView } from './views/tablesView.js';
import { renderCustomerOrderView } from './views/customerOrderView.js';
import { renderCustomerDisplayView } from './views/customerDisplayView.js';
import { renderKitchenView } from './views/kitchenView.js';
import { renderInventoryView } from './views/inventoryView.js';
import { renderMenuView } from './views/menuView.js';
import { renderAnalyticsView } from './views/analyticsView.js';
import { renderStaffView } from './views/staffView.js';
import { renderSettingsView } from './views/settingsView.js';

const NAV_ITEMS = [
  { id: 'pos', icon: 'pos' },
  { id: 'orders', icon: 'receipt' },
  { id: 'tables', icon: 'tables' },
  { id: 'kitchen', icon: 'kitchen' },
  { id: 'inventory', icon: 'inventory' },
  { id: 'menu', icon: 'menu' },
  { id: 'analytics', icon: 'analytics' },
  { id: 'staff', icon: 'staff' },
  { id: 'settings', icon: 'settings' },
];

const appEl = document.getElementById('app');

function handleHashRoute() {
  const h = window.location.hash || '';
  if (h.startsWith('#order/')) {
    const code = decodeURIComponent(h.slice(7));
    store.ui.route = 'qrOrder';
    store.ui.qrTableCode = code || 'T1';
  } else if (h === '#display') {
    store.ui.route = 'display';
  }
}

function renderApp() {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  document.documentElement.lang = lang;

  // Standalone mobile customer QR self-order view (no POS rail chrome)
  if (ui.route === 'qrOrder') {
    renderCustomerOrderView(appEl);
    return;
  }

  // Standalone Customer-Facing Counter Screen & Order Queue (#display)
  if (ui.route === 'display' && store.hasFeature('customerDisplay')) {
    renderCustomerDisplayView(appEl);
    return;
  }

  const activeStaff = store.getActiveStaff();
  const perms = store.getPermissions(activeStaff.role);
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => store.hasFeature(item.id) && perms.tabs.includes(item.id)
  );
  if (
    ui.route !== 'qrOrder' &&
    ui.route !== 'display' &&
    (!store.hasFeature(ui.route) || !perms.tabs.includes(ui.route))
  ) {
    ui.route = visibleNavItems[0]?.id || 'pos';
  }
  const initials = activeStaff.name.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  const kdsCount = store.getActiveKitchenCount();
  const lowStockCount = store.getLowStockCount();

  appEl.innerHTML = `
    <div class="app-shell">
      <nav class="nav-rail" aria-label="Main navigation">
        <button type="button" class="brand-mark" id="brand-home-btn" title="${escapeHtml(state.settings.storeName)}">
          <img src="./icons/logo-7teen.png" alt="7Teen Café" />
        </button>
        <div class="nav-items">
          ${visibleNavItems.map((item) => {
            const active = ui.route === item.id;
            const badge =
              item.id === 'kitchen' && kdsCount > 0
                ? `<span class="nav-badge num">${kdsCount}</span>`
                : item.id === 'inventory' && lowStockCount > 0
                ? `<span class="nav-badge num" style="background:var(--warning)">${lowStockCount}</span>`
                : '';
            return `
              <button type="button" class="nav-btn ${active ? 'active' : ''}" data-nav="${item.id}" title="${t('nav_' + item.id)}">
                ${badge}
                ${icon(item.icon, 21)}
                <span>${t('nav_' + item.id)}</span>
              </button>
            `;
          }).join('')}
        </div>
        <div class="nav-footer">
          <button type="button" class="staff-avatar-btn" id="rail-staff-btn" title="${escapeHtml(activeStaff.name)}" style="background:${perms.color}">
            ${initials}
          </button>
        </div>
      </nav>

      <div class="main-column">
        <header class="topbar">
          <div class="topbar-left">
            <img src="./icons/logo-7teen.png" alt="7Teen Café" class="topbar-logo" />
            <div class="topbar-title-group">
              <span class="topbar-title">${escapeHtml(state.settings.storeName)}</span>
              <span class="topbar-route-pill">${t('nav_' + ui.route)}</span>
            </div>
          </div>

          <div class="topbar-right">
            <button
              type="button"
              class="cloud-chip ${ui.cloud?.status || 'local'}"
              id="topbar-cloud-btn"
              title="${escapeHtml(ui.cloud?.errorMessage || t('cloudSyncTitle'))}"
            >
              <span class="cloud-dot"></span>
              <span>${
                ui.cloud?.status === 'connected'
                  ? t('cloudLive')
                  : ui.cloud?.status === 'connecting'
                  ? t('cloudConnecting')
                  : ui.cloud?.status === 'error'
                  ? t('cloudError')
                  : t('cloudLocal')
              }</span>
            </button>
            <div class="rate-chip num">
              <span>$1 =</span>
              <strong>${Number(state.settings.exchangeRate).toLocaleString()} ៛</strong>
            </div>
            <div class="lang-switch" role="group" aria-label="Language">
              ${LANGUAGES.map(
                (l) => `<button type="button" class="lang-btn ${lang === l.code ? 'active' : ''}" data-lang="${l.code}">${l.label}</button>`
              ).join('')}
            </div>
            <button type="button" class="staff-chip" id="topbar-staff-btn" title="${t('switchStaff')}">
              <span class="staff-chip-dot" style="background:${perms.color}">${initials}</span>
              <span class="staff-chip-name">${escapeHtml(activeStaff.name.split(' ')[0])} · ${escapeHtml(getLocalized(perms.label, lang))}</span>
            </button>
          </div>
        </header>

        <main class="workspace" id="workspace-root"></main>
      </div>
    </div>
  `;

  // Bind shell controls
  appEl.querySelector('#brand-home-btn')?.addEventListener('click', () => store.setRoute(visibleNavItems[0]?.id || 'pos'));
  appEl.querySelector('#topbar-cloud-btn')?.addEventListener('click', () => {
    if (store.canAccessTab('settings')) {
      store.setRoute('settings');
    }
  });
  appEl.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => store.setRoute(btn.dataset.nav));
  });
  appEl.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => store.setLang(btn.dataset.lang));
  });
  appEl.querySelector('#topbar-staff-btn')?.addEventListener('click', () => openStaffSwitchModal());
  appEl.querySelector('#rail-staff-btn')?.addEventListener('click', () => openStaffSwitchModal());

  const workspace = appEl.querySelector('#workspace-root');
  if (!perms.tabs.includes(ui.route)) {
    workspace.innerHTML = `
      <div class="view-scroll">
        <div class="card empty-state" style="max-width:440px;margin:60px auto;padding:40px 24px">
          ${icon('lock', 40)}
          <h2>${t('accessRestricted')}</h2>
          <p class="text-sm muted">${t('accessRestrictedHint')}</p>
          <button type="button" class="btn btn-primary" id="btn-restricted-switch" style="margin-top:8px">${t('switchRoleBtn')}</button>
        </div>
      </div>
    `;
    workspace.querySelector('#btn-restricted-switch')?.addEventListener('click', () => openStaffSwitchModal());
    return;
  }

  switch (ui.route) {
    case 'pos':
      renderPosView(workspace);
      break;
    case 'orders':
      renderOrdersView(workspace);
      break;
    case 'tables':
      renderTablesView(workspace);
      break;
    case 'kitchen':
      renderKitchenView(workspace);
      break;
    case 'inventory':
      renderInventoryView(workspace);
      break;
    case 'menu':
      renderMenuView(workspace);
      break;
    case 'analytics':
      renderAnalyticsView(workspace);
      break;
    case 'staff':
      renderStaffView(workspace);
      break;
    case 'settings':
      renderSettingsView(workspace);
      break;
    default:
      renderPosView(workspace);
  }
}

// Live KDS timer updater every second without full re-render
setInterval(() => {
  document.querySelectorAll('[data-timer-ts]').forEach((el) => {
    const ts = Number(el.dataset.timerTs);
    if (!ts) return;
    el.textContent = formatElapsed(ts);
    el.classList.toggle('urgent', (Date.now() - ts) / 60000 >= 10);
  });
}, 1000);

window.addEventListener('hashchange', () => {
  handleHashRoute();
  renderApp();
});

handleHashRoute();
store.subscribe(renderApp);
store.onRemoteOrder((order) => {
  const t = createTranslator(store.state.lang);
  const tbl = order.tableCode ? ` · ${t('table')} ${order.tableCode}` : '';
  showToast(`${t('newRemoteOrder')} #${order.orderNo}${tbl}`, 'success');
});
renderApp();
store.initCloudSync();

// Register offline Service Worker for PC/Mobile Web App (PWA) builds
if (
  'serviceWorker' in navigator &&
  import.meta.env.PROD &&
  !window.Capacitor?.isNativePlatform?.() &&
  !window.desktopPos?.isElectron
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
