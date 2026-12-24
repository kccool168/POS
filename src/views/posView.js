// Full Cashier POS Register View — 7Teen Café Speed UX
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatKhr, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { loadPrinterConfig } from '../utils/printer.js';
import {
  openCheckoutModal,
  openLoyaltyMemberModal,
  openModifierModal,
  openReceiptModal,
  showToast,
} from '../components/modals.js';

const GRID_MODE_KEY = '7teenpos_grid_mode';

function getGridMode() {
  try {
    return localStorage.getItem(GRID_MODE_KEY) === 'compact' ? 'compact' : 'photo';
  } catch {
    return 'photo';
  }
}

function setGridMode(mode) {
  try {
    localStorage.setItem(GRID_MODE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

// Compute default modifier labels & price delta for 1-Tap Quick-Add
function getDefaultModifiers(item, lang) {
  const mods = [];
  let delta = 0;
  if (Array.isArray(item.modifierGroups) && item.modifierGroups.length > 0) {
    item.modifierGroups.forEach((g) => {
      const first = g.options?.[0];
      if (first) {
        mods.push(getLocalized(first.label, lang));
        delta += Number(first.delta) || 0;
      }
    });
  }
  return { mods, delta };
}

// Rank top 6 popular available items from order history (fallback to café drinks & top menu)
function getPopularItems(state) {
  const counts = {};
  state.orders.forEach((order) => {
    if (order.status === 'voided') return;
    (order.items || []).forEach((it) => {
      const key = it.itemId || it.id;
      if (key) counts[key] = (counts[key] || 0) + (Number(it.qty) || 1);
    });
  });

  const available = state.menu.filter((item) => store.getItemAvailability(item) !== 'out');
  const ranked = [...available].sort((a, b) => {
    const diff = (counts[b.id] || 0) - (counts[a.id] || 0);
    if (diff !== 0) return diff;
    // Prioritize coffee/tea drinks when tied (café counter speed)
    const drinkA = a.categoryId === 'coffee' || a.categoryId === 'tea' ? 1 : 0;
    const drinkB = b.categoryId === 'coffee' || b.categoryId === 'tea' ? 1 : 0;
    return drinkB - drinkA;
  });
  return ranked.slice(0, 6);
}

export function renderPosView(container) {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;
  const perms = store.getPermissions();
  const gridMode = getGridMode();

  const catMap = Object.fromEntries(state.categories.map((c) => [c.id, c]));
  const query = ui.searchQuery.trim().toLowerCase();

  const filteredMenu = state.menu.filter((item) => {
    if (ui.activeCategory !== 'all' && item.categoryId !== ui.activeCategory) return false;
    if (!query) return true;
    return (
      (item.code || '').toLowerCase().includes(query) ||
      (item.name.en || '').toLowerCase().includes(query) ||
      (item.name.km || '').toLowerCase().includes(query) ||
      (item.name.zh || '').toLowerCase().includes(query)
    );
  });

  const popularItems = !query ? getPopularItems(state) : [];

  const cartCountMap = {};
  ui.cart.forEach((l) => {
    cartCountMap[l.itemId] = (cartCountMap[l.itemId] || 0) + l.qty;
  });

  const cartItemCount = ui.cart.reduce((s, l) => s + l.qty, 0);
  const totals = store.getCartTotals();

  const loyaltyEnabled = store.hasFeature('loyalty');
  const loyaltyTarget = Math.max(2, Number(state.settings.loyaltyTarget) || 10);
  const attachedMember = loyaltyEnabled && ui.memberPhone ? store.findLoyaltyMember(ui.memberPhone) : null;
  const canRedeemLoyalty = Boolean(attachedMember && (attachedMember.stamps || 0) >= loyaltyTarget);

  const completeAndShowReceipt = (payment) => {
    const order = store.createOrder({
      items: ui.cart,
      orderType: ui.orderType,
      tableCode: ui.selectedTableCode,
      discountPct: ui.discountPct,
      memberPhone: ui.memberPhone,
      loyaltyRedeem: ui.loyaltyRedeem,
      source: 'pos',
      payment,
    });
    store.clearCart();
    showToast(`${t('paymentSuccess')} (#${order.orderNo})`, 'success');
    openReceiptModal(order, 'customer', { autoPrint: Boolean(loadPrinterConfig().autoPrintReceipt) });
  };

  container.innerHTML = `
    <div class="pos-layout">
      <section class="pos-catalog" aria-label="Menu catalog">
        <div class="pos-toolbar">
          <div class="search-wrap">
            ${icon('search', 16)}
            <input id="pos-search" class="input" type="search" value="${escapeHtml(ui.searchQuery)}" placeholder="${escapeHtml(t('searchMenu'))}" />
          </div>

          <div class="grid-mode-toggle" role="group" aria-label="Grid layout">
            <button type="button" class="grid-mode-btn ${gridMode === 'photo' ? 'active' : ''}" data-grid-mode="photo" title="${t('photoGrid')}">
              ${icon('grid', 14)}<span>${t('photoGrid')}</span>
            </button>
            <button type="button" class="grid-mode-btn ${gridMode === 'compact' ? 'active' : ''}" data-grid-mode="compact" title="${t('compactGrid')}">
              ${icon('compactGrid', 14)}<span>${t('compactGrid')}</span>
            </button>
          </div>

          ${
            state.heldOrders.length
              ? `
                <div class="hold-bar">
                  ${state.heldOrders
                    .slice(0, 3)
                    .map(
                      (h) => `
                      <button type="button" class="btn btn-secondary btn-sm" data-recall-hold="${h.id}">
                        ${icon('pause', 13)} ${escapeHtml(h.label)} (${h.cart.reduce((s, x) => s + x.qty, 0)})
                      </button>
                    `
                    )
                    .join('')}
                </div>
              `
              : ''
          }
        </div>

        <div class="pill-tabs" role="tablist">
          <button type="button" class="pill-tab ${ui.activeCategory === 'all' ? 'active' : ''}" data-cat="all">${t('all')}</button>
          ${state.categories
            .map(
              (c) => `<button type="button" class="pill-tab ${ui.activeCategory === c.id ? 'active' : ''}" data-cat="${c.id}">${escapeHtml(getLocalized(c.name, lang))}</button>`
            )
            .join('')}
        </div>

        ${
          popularItems.length
            ? `
              <div class="popular-strip" aria-label="${escapeHtml(t('popularDrinks'))}">
                <span class="popular-label">${icon('star', 13)} ${t('popularDrinks')}</span>
                ${popularItems
                  .map(
                    (item) => `
                    <button type="button" class="popular-chip" data-quick-add="${item.id}" title="${escapeHtml(getLocalized(item.name, lang))}">
                      <span>${escapeHtml(getLocalized(item.name, lang))}</span>
                      <span class="popular-chip-price num">${formatUsd(item.price)}</span>
                    </button>
                  `
                  )
                  .join('')}
              </div>
            `
            : ''
        }

        <div class="pos-grid-scroll">
          ${
            filteredMenu.length === 0
              ? `<div class="empty-state">${icon('search', 36)}<div>No matching menu items</div></div>`
              : `<div class="product-grid ${gridMode === 'compact' ? 'compact' : ''}">
                  ${filteredMenu
                    .map((item) => {
                      const cat = catMap[item.categoryId] || { icon: 'bowl', tone: 'tone-mains' };
                      const avail = store.getItemAvailability(item);
                      const inCart = cartCountMap[item.id] || 0;
                      const hasMods = Array.isArray(item.modifierGroups) && item.modifierGroups.length > 0;
                      const isOut = avail === 'out';

                      if (gridMode === 'compact') {
                        return `
                          <div class="product-card ${isOut ? 'out-of-stock' : ''} ${inCart > 0 ? 'in-cart' : ''}" role="button" tabindex="${isOut ? '-1' : '0'}" data-add-item="${item.id}" aria-disabled="${isOut}">
                            <div class="compact-top-row">
                              <span class="compact-code-badge ${cat.tone}">
                                ${icon(cat.icon, 12)} ${escapeHtml(item.code || cat.id)}
                              </span>
                              ${
                                isOut
                                  ? `<span class="badge badge-danger" style="padding:2px 6px;font-size:10px">${t('outOfStock')}</span>`
                                  : inCart > 0
                                  ? `<span class="compact-qty-badge num">${inCart}</span>`
                                  : avail === 'low'
                                  ? `<span class="badge badge-warning" style="padding:2px 6px;font-size:10px">${t('lowStock')}</span>`
                                  : ''
                              }
                            </div>
                            <div class="product-name">${escapeHtml(getLocalized(item.name, lang))}</div>
                            <div class="product-prices">
                              <div class="product-price-stack">
                                <span class="product-price-usd num">${formatUsd(item.price)}</span>
                                <span class="product-price-khr num">${formatKhr(item.price, rate)}</span>
                              </div>
                              ${
                                hasMods && !isOut
                                  ? `<button type="button" class="product-custom-btn" data-customize-item="${item.id}" title="${escapeHtml(t('customize'))}">${icon('sliders', 12)}</button>`
                                  : ''
                              }
                            </div>
                          </div>
                        `;
                      }

                      return `
                        <div class="product-card ${isOut ? 'out-of-stock' : ''} ${inCart > 0 ? 'in-cart' : ''}" role="button" tabindex="${isOut ? '-1' : '0'}" data-add-item="${item.id}" aria-disabled="${isOut}">
                          <div class="product-media">
                            ${
                              item.image
                                ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(getLocalized(item.name, lang))}" loading="lazy" />`
                                : `<div class="product-tile-fallback ${cat.tone}">
                                     ${icon(cat.icon, 28)}
                                     <span class="product-tile-code">${escapeHtml(item.code || cat.id)}</span>
                                   </div>`
                            }
                            ${avail === 'low' ? `<span class="product-stock-flag low">${t('lowStock')}</span>` : ''}
                            ${avail === 'out' ? `<span class="product-stock-flag out">${t('outOfStock')}</span>` : ''}
                            ${inCart > 0 ? `<span class="product-qty-pill num">${inCart}</span>` : ''}
                          </div>
                          <div class="product-body">
                            <div class="product-name">${escapeHtml(getLocalized(item.name, lang))}</div>
                            <div class="product-prices">
                              <div class="product-price-stack">
                                <span class="product-price-usd num">${formatUsd(item.price)}</span>
                                <span class="product-price-khr num">${formatKhr(item.price, rate)}</span>
                              </div>
                              ${
                                hasMods && !isOut
                                  ? `<button type="button" class="product-custom-btn" data-customize-item="${item.id}" title="${escapeHtml(t('customize'))}">
                                       ${icon('sliders', 12)}<span>${t('customize')}</span>
                                     </button>`
                                  : ''
                              }
                            </div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>
      </section>

      <aside class="pos-cart ${ui.mobileCartOpen ? 'open' : ''}" aria-label="Order cart">
        <div class="cart-header">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <h2 style="font-size:15.5px">${t('orderNo')} #${state.nextOrderSeq}</h2>
            <div style="display:flex;gap:4px">
              <button type="button" class="btn btn-ghost btn-sm" id="cart-hold-btn" ${ui.cart.length === 0 ? 'disabled' : ''}>${icon('pause', 13)} ${t('holdOrder')}</button>
              <button type="button" class="btn btn-ghost btn-sm" id="cart-clear-btn" ${ui.cart.length === 0 ? 'disabled' : ''}>${t('clearCart')}</button>
              <button type="button" class="btn btn-ghost btn-icon" id="cart-mobile-close" style="display:none" aria-label="${t('close')}">${icon('x', 16)}</button>
            </div>
          </div>

          <div class="order-type-seg">
            ${['dineIn', 'takeaway', 'delivery']
              .map(
                (type) => `<button type="button" class="${ui.orderType === type ? 'active' : ''}" data-order-type="${type}">${t(type)}</button>`
              )
              .join('')}
          </div>

          ${
            ui.orderType === 'dineIn'
              ? `
                <select id="cart-table-select" class="select" aria-label="${t('table')}">
                  <option value="">${t('selectTable')}</option>
                  ${state.tables
                    .map(
                      (tb) => `<option value="${tb.code}" ${ui.selectedTableCode === tb.code ? 'selected' : ''}>${t('table')} ${escapeHtml(tb.code)} · ${escapeHtml(t('zone_' + tb.zone))} (${t(tb.status)})</option>`
                    )
                    .join('')}
                </select>
              `
              : ''
          }

          ${
            loyaltyEnabled
              ? `
                <div class="loyalty-cart-bar">
                  <button type="button" class="btn ${attachedMember ? 'btn-primary' : 'btn-secondary'} btn-sm" id="cart-loyalty-btn" style="flex:1;justify-content:space-between">
                    <span style="display:inline-flex;align-items:center;gap:5px">
                      ${icon('star', 13)}
                      ${
                        attachedMember
                          ? escapeHtml(attachedMember.name || attachedMember.phone)
                          : t('loyaltyAddMember')
                      }
                    </span>
                    ${
                      attachedMember
                        ? `<span class="num" style="font-weight:800">${attachedMember.stamps}/${loyaltyTarget} ★</span>`
                        : `<span class="text-xs" style="opacity:0.75">Buy ${loyaltyTarget} Get 1</span>`
                    }
                  </button>
                  ${
                    canRedeemLoyalty
                      ? `<button type="button" class="btn ${ui.loyaltyRedeem ? 'btn-success' : 'btn-secondary'} btn-sm" id="cart-loyalty-redeem">
                           ${ui.loyaltyRedeem ? '✓ Free Drink ON' : 'Redeem Free'}
                         </button>`
                      : ''
                  }
                </div>
              `
              : ''
          }
        </div>

        <div class="cart-items">
          ${
            ui.cart.length === 0
              ? `<div class="empty-state" style="margin:auto 0">
                   ${icon('cart', 36)}
                   <div class="fw-600" style="color:var(--text-secondary)">${t('cartEmpty')}</div>
                   <div class="text-xs">${t('cartEmptyHint')}</div>
                 </div>`
              : ui.cart
                  .map(
                    (line) => `
                    <div class="cart-line cart-line-editable" data-edit-cart-line="${escapeHtml(line.key)}" title="${escapeHtml(t('editItemTip'))}">
                      <div class="cart-line-top">
                        <div style="min-width:0">
                          <div class="cart-line-name">${escapeHtml(getLocalized(line.name, lang))}</div>
                          ${line.mods?.length ? `<div class="cart-line-mods">${escapeHtml(line.mods.join(' · '))}</div>` : ''}
                          ${line.note ? `<div class="cart-line-mods" style="color:var(--warning)">* ${escapeHtml(line.note)}</div>` : ''}
                        </div>
                        <div class="cart-line-price num">${formatUsd(line.unitPrice * line.qty)}</div>
                      </div>
                      <div class="cart-line-bottom">
                        <div style="display:flex;align-items:center;gap:6px">
                          <span class="text-xs subtle num">${formatUsd(line.unitPrice)} × ${line.qty}</span>
                          <button type="button" class="cart-edit-pill" data-edit-cart-btn="${escapeHtml(line.key)}">
                            ${icon('edit', 11)} ${t('edit')}
                          </button>
                        </div>
                        <div class="qty-stepper">
                          <button type="button" data-qty-dec="${escapeHtml(line.key)}" aria-label="Decrease">−</button>
                          <span class="num">${line.qty}</span>
                          <button type="button" data-qty-inc="${escapeHtml(line.key)}" aria-label="Increase">+</button>
                        </div>
                      </div>
                    </div>
                  `
                  )
                  .join('')
          }
        </div>

        <div class="cart-footer">
          ${
            perms.canDiscount
              ? `
                <div class="cart-discount-row">
                  <span class="text-xs fw-600 muted" style="white-space:nowrap">${t('discount')}:</span>
                  ${[0, 5, 10, 15]
                    .map(
                      (pct) => `<button type="button" class="btn ${ui.discountPct === pct ? 'btn-primary' : 'btn-secondary'} btn-sm num" data-disc="${pct}" style="flex:1;padding:5px 0">${pct}%</button>`
                    )
                    .join('')}
                </div>
              `
              : ''
          }

          <div class="totals-list">
            <div class="totals-row"><span>${t('subtotal')}</span><span class="num">${formatUsd(totals.subtotal)}</span></div>
            ${totals.discountUsd > 0 ? `<div class="totals-row" style="color:var(--danger)"><span>${t('discount')} (${ui.discountPct}%)</span><span class="num">-${formatUsd(totals.discountUsd)}</span></div>` : ''}
            ${totals.serviceCharge > 0 ? `<div class="totals-row"><span>${t('serviceCharge')} (${state.settings.serviceRate}%)</span><span class="num">${formatUsd(totals.serviceCharge)}</span></div>` : ''}
            ${totals.tax > 0 ? `<div class="totals-row"><span>${t('tax')} (${state.settings.vatRate}%)</span><span class="num">${formatUsd(totals.tax)}</span></div>` : ''}
            <div class="totals-row grand">
              <span>${t('total')}</span>
              <div style="text-align:right">
                <div class="num">${formatUsd(totals.total)}</div>
                <div class="totals-khr num">${formatKhr(totals.total, rate)}</div>
              </div>
            </div>
          </div>

          <div class="speed-pay-row">
            <button type="button" class="btn btn-speed-cash" id="btn-speed-cash" ${ui.cart.length === 0 ? 'disabled' : ''}>
              ${icon('zap', 15)} ${t('quickCash')}
            </button>
            <button type="button" class="btn btn-speed-khqr" id="btn-speed-khqr" ${ui.cart.length === 0 ? 'disabled' : ''}>
              ${icon('qr', 15)} ${t('quickKhqr')}
            </button>
          </div>

          <div class="cart-actions">
            <button type="button" class="btn btn-secondary btn-lg" id="btn-send-kitchen" ${ui.cart.length === 0 ? 'disabled' : ''}>
              ${icon('kitchen', 16)} ${t('sendKitchen')}
            </button>
            <button type="button" class="btn btn-primary btn-lg" id="btn-checkout" ${ui.cart.length === 0 ? 'disabled' : ''}>
              ${icon('cash', 16)} ${t('payNow')}
            </button>
          </div>
        </div>
      </aside>

      <button type="button" class="mobile-cart-bar" id="mobile-cart-toggle">
        <span>${icon('cart', 18)} &nbsp;${cartItemCount} ${t('items')}</span>
        <span class="num">${formatUsd(totals.total)} · ${t('viewCart')}</span>
      </button>
    </div>
  `;

  // Bind events
  const searchEl = container.querySelector('#pos-search');
  searchEl?.addEventListener('input', (e) => {
    store.ui.searchQuery = e.target.value;
    const pos = e.target.selectionStart;
    renderPosView(container);
    const next = container.querySelector('#pos-search');
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  });

  container.querySelectorAll('[data-grid-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setGridMode(btn.dataset.gridMode);
      renderPosView(container);
    });
  });

  container.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.activeCategory = btn.dataset.cat;
      store.emit();
    });
  });

  // 1-Tap Quick-Add helper
  const quickAddItem = (itemId) => {
    const item = state.menu.find((m) => m.id === itemId);
    if (!item || store.getItemAvailability(item) === 'out') return;
    const { mods, delta } = getDefaultModifiers(item, lang);
    store.addToCart(item, mods, delta, '');
  };

  // Popular bar 1-tap add
  container.querySelectorAll('[data-quick-add]').forEach((btn) => {
    btn.addEventListener('click', () => quickAddItem(btn.dataset.quickAdd));
  });

  // Card Customize button (stops bubbling so card quick-add doesn't fire)
  container.querySelectorAll('[data-customize-item]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const item = state.menu.find((m) => m.id === btn.dataset.customizeItem);
      if (!item || store.getItemAvailability(item) === 'out') return;
      openModifierModal(item, (mods, delta, note) => {
        store.addToCart(item, mods, delta, note);
      });
    });
  });

  // Main Product Card 1-Tap Quick-Add
  container.querySelectorAll('[data-add-item]').forEach((card) => {
    const triggerAdd = () => quickAddItem(card.dataset.addItem);
    card.addEventListener('click', triggerAdd);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerAdd();
      }
    });
  });

  container.querySelectorAll('[data-order-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.orderType = btn.dataset.orderType;
      store.emit();
    });
  });

  container.querySelector('#cart-table-select')?.addEventListener('change', (e) => {
    store.ui.selectedTableCode = e.target.value || null;
    store.emit();
  });

  const openCartLineEditor = (lineKey) => {
    const line = ui.cart.find((l) => l.key === lineKey);
    if (!line) return;
    const menuItem = state.menu.find((m) => m.id === line.itemId) || {
      id: line.itemId,
      name: line.name,
      price: line.unitPrice,
      modifierGroups: [],
    };
    openModifierModal(
      menuItem,
      (mods, delta, note) => {
        store.updateCartLine(line.key, menuItem, mods, delta, note);
      },
      { mods: line.mods || [], note: line.note || '' }
    );
  };

  container.querySelectorAll('[data-edit-cart-line]').forEach((row) => {
    row.addEventListener('click', () => openCartLineEditor(row.dataset.editCartLine));
  });
  container.querySelectorAll('[data-edit-cart-btn]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCartLineEditor(btn.dataset.editCartBtn);
    });
  });

  container.querySelectorAll('[data-qty-dec]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      store.updateCartQty(btn.dataset.qtyDec, -1);
    });
  });
  container.querySelectorAll('[data-qty-inc]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      store.updateCartQty(btn.dataset.qtyInc, 1);
    });
  });

  container.querySelectorAll('[data-disc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.discountPct = Number(btn.dataset.disc);
      store.broadcastCustomerDisplay();
      store.emit();
    });
  });

  container.querySelector('#cart-clear-btn')?.addEventListener('click', () => store.clearCart());

  container.querySelector('#cart-hold-btn')?.addEventListener('click', () => {
    const held = store.holdCurrentCart();
    if (held) showToast(t('orderHeld'), 'warning');
  });

  container.querySelectorAll('[data-recall-hold]').forEach((btn) => {
    btn.addEventListener('click', () => store.recallHeldOrder(btn.dataset.recallHold));
  });

  container.querySelector('#cart-loyalty-btn')?.addEventListener('click', () => {
    openLoyaltyMemberModal();
  });

  container.querySelector('#cart-loyalty-redeem')?.addEventListener('click', () => {
    const active = store.toggleLoyaltyRedeem();
    showToast(active ? 'Free drink loyalty reward applied!' : 'Loyalty reward removed', 'success');
  });

  container.querySelector('#btn-send-kitchen')?.addEventListener('click', () => {
    if (!ui.cart.length) return;
    const order = store.createOrder({
      items: ui.cart,
      orderType: ui.orderType,
      tableCode: ui.selectedTableCode,
      discountPct: ui.discountPct,
      memberPhone: ui.memberPhone,
      loyaltyRedeem: ui.loyaltyRedeem,
      source: 'pos',
      payment: null,
    });
    store.clearCart();
    showToast(`${t('orderSentKitchen')} (#${order.orderNo})`, 'success');
    openReceiptModal(order, 'kitchen', { autoPrint: Boolean(loadPrinterConfig().autoPrintKitchen) });
  });

  // Speed Pay #1: 1-Tap Exact Cash & Receipt
  container.querySelector('#btn-speed-cash')?.addEventListener('click', () => {
    if (!ui.cart.length) return;
    completeAndShowReceipt({
      method: 'cash',
      tenderedUsd: Number(totals.total),
      tenderedKhr: 0,
      changeUsd: 0,
    });
  });

  // Speed Pay #2: 1-Tap Open KHQR Payment Screen
  container.querySelector('#btn-speed-khqr')?.addEventListener('click', () => {
    if (!ui.cart.length) return;
    openCheckoutModal({
      totalUsd: totals.total,
      orderNoPreview: String(state.nextOrderSeq),
      initialMethod: 'khqr',
      onComplete: completeAndShowReceipt,
    });
  });

  // Full Dual-Currency Checkout Modal
  container.querySelector('#btn-checkout')?.addEventListener('click', () => {
    if (!ui.cart.length) return;
    openCheckoutModal({
      totalUsd: totals.total,
      orderNoPreview: String(state.nextOrderSeq),
      initialMethod: 'cash',
      onComplete: completeAndShowReceipt,
    });
  });

  const mobileToggle = container.querySelector('#mobile-cart-toggle');
  const mobileClose = container.querySelector('#cart-mobile-close');
  if (window.innerWidth <= 980 && mobileClose) mobileClose.style.display = 'inline-flex';
  mobileToggle?.addEventListener('click', () => {
    store.ui.mobileCartOpen = !store.ui.mobileCartOpen;
    store.emit();
  });
  mobileClose?.addEventListener('click', () => {
    store.ui.mobileCartOpen = false;
    store.emit();
  });
}
