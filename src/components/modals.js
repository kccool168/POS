// Shared modals, toast notifications, KHQR checkout, 80mm receipt printer, and photo uploader
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import {
  compressImageFile,
  escapeHtml,
  formatDateTime,
  formatKhr,
  formatUsd,
  getLocalized,
  roundKhr,
} from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { buildTableQrUrl, renderQrInto, resolvePaymentQr } from '../utils/qr.js';
import { cloudSync } from '../data/supabaseSync.js';
import { loadPrinterConfig, printViaConfiguredPrinter } from '../utils/printer.js';

const modalRoot = () => document.getElementById('modal-root');
const toastRoot = () => document.getElementById('toast-root');
const printRoot = () => document.getElementById('print-root');

export function showToast(msg, tone = 'default') {
  const root = toastRoot();
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2400);
}

export function closeModal() {
  const root = modalRoot();
  if (root) root.innerHTML = '';
}

function openModal(html, { size = '', onMount, onClose } = {}) {
  const root = modalRoot();
  if (!root) return;
  const doClose = () => {
    closeModal();
    if (onClose) onClose();
  };
  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <div class="modal-dialog ${size}" role="dialog" aria-modal="true">
        ${html}
      </div>
    </div>
  `;
  root.querySelector('[data-modal-backdrop]').addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-modal-backdrop')) doClose();
  });
  root.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', doClose);
  });
  if (onMount) onMount(root, doClose);
}

// 1. Modifier Picker Modal (supports both adding new items and editing existing cart lines)
export function openModifierModal(item, onAdd, initial = null) {
  const lang = store.state.lang;
  const t = createTranslator(lang);
  const selections = {};
  const existingMods = Array.isArray(initial?.mods) ? initial.mods : [];
  (item.modifierGroups || []).forEach((g) => {
    if (!g.options.length) return;
    // Match previously selected modifier label if editing a cart line
    const matched = g.options.find(
      (opt) =>
        existingMods.includes(getLocalized(opt.label, lang)) ||
        existingMods.includes(opt.label?.en) ||
        existingMods.includes(opt.label?.km) ||
        existingMods.includes(opt.label?.zh)
    );
    selections[g.id] = matched || g.options[0];
  });

  const calcDelta = () =>
    Object.values(selections).reduce((s, opt) => s + (opt?.delta || 0), 0);

  const isEditing = Boolean(initial);

  const renderBody = () => `
    <div class="modal-header">
      <div>
        <h2>${escapeHtml(getLocalized(item.name, lang))}</h2>
        <div class="text-sm muted num">${formatUsd(item.price)} · ${formatKhr(item.price, store.state.settings.exchangeRate)}</div>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal aria-label="${t('close')}">${icon('x')}</button>
    </div>
    <div class="modal-body">
      ${(item.modifierGroups || [])
        .map(
          (g) => `
          <div class="mod-group">
            <div class="mod-group-title">${escapeHtml(getLocalized(g.label, lang))}</div>
            <div class="mod-options">
              ${g.options
                .map((opt) => {
                  const active = selections[g.id]?.id === opt.id;
                  return `
                    <button type="button" class="mod-chip ${active ? 'active' : ''}" data-mod-group="${g.id}" data-mod-opt="${opt.id}">
                      <span>${escapeHtml(getLocalized(opt.label, lang))}</span>
                      ${opt.delta > 0 ? `<span class="num">+${formatUsd(opt.delta)}</span>` : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        )
        .join('')}
      <div class="field" style="margin-top:8px">
        <label>${t('notePlaceholder')}</label>
        <input id="mod-note-input" class="input" type="text" value="${escapeHtml(initial?.note || '')}" placeholder="${escapeHtml(t('notePlaceholder'))}" />
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
      <button class="btn btn-primary" id="mod-confirm-btn">
        ${isEditing ? icon('check', 16) : icon('plus', 16)} ${isEditing ? t('save') : t('addToOrder')} · <span class="num" id="mod-price-preview">${formatUsd(item.price + calcDelta())}</span>
      </button>
    </div>
  `;

  openModal(renderBody(), {
    onMount(root) {
      root.querySelectorAll('[data-mod-group]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const gId = btn.dataset.modGroup;
          const oId = btn.dataset.modOpt;
          const group = item.modifierGroups.find((g) => g.id === gId);
          const opt = group?.options.find((o) => o.id === oId);
          if (!opt) return;
          selections[gId] = opt;
          root.querySelectorAll(`[data-mod-group="${gId}"]`).forEach((b) => {
            b.classList.toggle('active', b.dataset.modOpt === oId);
          });
          const priceEl = document.getElementById('mod-price-preview');
          if (priceEl) priceEl.textContent = formatUsd(item.price + calcDelta());
        });
      });

      document.getElementById('mod-confirm-btn').addEventListener('click', () => {
        const note = (document.getElementById('mod-note-input')?.value || '').trim();
        const modLabels = Object.values(selections)
          .filter(Boolean)
          .map((o) => getLocalized(o.label, lang));
        onAdd(modLabels, calcDelta(), note);
        closeModal();
      });
    },
  });
}

// 2. Dual-Currency Checkout Modal (Cash USD + KHR split, Real Zero-Fee ABA Pay / KHQR, Card)
export function openCheckoutModal({ totalUsd, orderNoPreview, initialMethod = 'cash', onComplete }) {
  const lang = store.state.lang;
  const t = createTranslator(lang);
  const rate = Number(store.state.settings.exchangeRate) || 4100;
  const totalKhr = roundKhr(totalUsd * rate);

  let method = initialMethod || 'cash';
  let tenderedUsd = totalUsd;
  let tenderedKhr = 0;

  const computePayment = () => {
    const receivedUsdEquiv = (Number(tenderedUsd) || 0) + (Number(tenderedKhr) || 0) / rate;
    const diffUsd = receivedUsdEquiv - totalUsd;
    return { receivedUsdEquiv, diffUsd };
  };

  const syncDisplayCheckout = () => {
    store.broadcastCustomerDisplay({
      checkoutActive: true,
      checkoutMethod: method,
      checkoutTotalUsd: totalUsd,
      orderNo: orderNoPreview || String(store.state.nextOrderSeq),
    });
  };

  const renderInner = () => {
    const { diffUsd } = computePayment();
    const isCashOk = diffUsd >= -0.005;
    const qrInfo =
      method === 'khqr' || method === 'aba'
        ? resolvePaymentQr({
            settings: store.state.settings,
            provider: method,
            amountUsd: totalUsd,
            orderNo: orderNoPreview || 'NEW',
          })
        : null;

    return `
      <div class="modal-header">
        <h2>${t('checkoutTitle')}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal aria-label="${t('close')}">${icon('x')}</button>
      </div>
      <div class="modal-body">
        <div class="checkout-summary-banner">
          <div>
            <div class="text-xs muted fw-600">${t('amountDue')}</div>
            <div class="checkout-due-usd num">${formatUsd(totalUsd)}</div>
          </div>
          <div style="text-align:right">
            <div class="text-xs muted">${t('demoRateLabel')}: 1 USD = ${rate.toLocaleString()} ៛</div>
            <div class="checkout-due-khr num">${formatKhr(totalKhr)}</div>
          </div>
        </div>

        <div class="pay-methods">
          <button type="button" class="pay-method-btn ${method === 'cash' ? 'active' : ''}" data-pay-method="cash">
            ${icon('cash', 20)}<span>${t('payCash')}</span>
          </button>
          <button type="button" class="pay-method-btn khqr ${method === 'khqr' ? 'active' : ''}" data-pay-method="khqr">
            ${icon('qr', 20)}<span>${t('payKhqr')}</span>
          </button>
          <button type="button" class="pay-method-btn aba ${method === 'aba' ? 'active' : ''}" data-pay-method="aba">
            ${icon('smartphone', 20)}<span>${t('payAba')}</span>
          </button>
          <button type="button" class="pay-method-btn ${method === 'card' ? 'active' : ''}" data-pay-method="card">
            ${icon('card', 20)}<span>${t('payCard')}</span>
          </button>
        </div>

        <div id="pay-method-body">
          ${
            method === 'cash'
              ? `
                <div class="form-grid-2">
                  <div class="field">
                    <label>${t('tenderedUsd')}</label>
                    <input id="tender-usd" class="input num" type="number" step="0.25" min="0" value="${Number(tenderedUsd).toFixed(2)}" />
                  </div>
                  <div class="field">
                    <label>${t('tenderedKhr')}</label>
                    <input id="tender-khr" class="input num" type="number" step="100" min="0" value="${tenderedKhr}" />
                  </div>
                </div>
                <div class="quick-cash-row">
                  <button type="button" class="btn btn-primary btn-sm" data-quick="exact-usd">${t('exactUsd')}</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-quick="exact-khr">${t('exactKhr')}</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="u1">$1</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="u2">$2</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="u5">$5</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="u10">$10</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="u20">$20</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="k10000">10,000 ៛</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="k20000">20,000 ៛</button>
                  <button type="button" class="btn btn-secondary btn-sm num" data-quick="k50000">50,000 ៛</button>
                </div>
                <div id="change-box" class="change-box ${isCashOk ? 'ok' : 'short'}">
                  <span>${isCashOk ? t('changeDue') : t('remainingDue')}</span>
                  <span class="num" style="text-align:right">
                    ${formatUsd(Math.abs(diffUsd))} <span style="font-size:12.5px;opacity:0.85">(${formatKhr(Math.abs(diffUsd), rate)})</span>
                  </span>
                </div>
              `
              : method === 'khqr' || method === 'aba'
              ? `
                <div class="khqr-card">
                  <div class="khqr-header ${method === 'aba' ? 'aba' : ''}">
                    <span>${method === 'aba' ? 'ABA PAY · KHQR' : 'KHQR'}</span>
                    <span style="font-size:11px;opacity:0.95">${qrInfo?.isReal ? 'LIVE · $0 FEE' : 'DEMO'}</span>
                  </div>
                  <div class="khqr-meta">
                    <div class="text-xs muted">${escapeHtml(qrInfo?.merchantName || store.state.settings.storeName)}</div>
                    <div class="fw-700 num" style="font-size:20px;margin-top:2px">${formatUsd(totalUsd)}</div>
                    <div class="text-xs subtle num">${formatKhr(totalKhr)}</div>
                  </div>
                  <div class="khqr-qr-box">
                    ${
                      qrInfo?.mode === 'static-image'
                        ? `<img src="${escapeHtml(qrInfo.imageDataUrl)}" alt="Real ABA KHQR" style="width:185px;max-height:210px;object-fit:contain;border-radius:10px" />`
                        : `<div id="checkout-qr-target" style="width:166px;height:166px;display:flex;align-items:center;justify-content:center"></div>`
                    }
                    <div class="text-xs" style="text-align:center;font-weight:600;color:${qrInfo?.isReal ? 'var(--success)' : 'var(--text-muted)'}">
                      ${
                        qrInfo?.mode === 'dynamic-emv'
                          ? `Auto-fills ${escapeHtml(qrInfo.amountLabel)} in ABA / Bakong app`
                          : qrInfo?.mode === 'static-image'
                          ? `Scan & enter ${formatUsd(totalUsd)} in ABA / Bakong app`
                          : t('scanToPay')
                      }
                    </div>
                  </div>
                </div>
                ${
                  !qrInfo?.isReal
                    ? `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;margin-top:8px">
                         <p class="text-xs muted" style="text-align:center">${t('khqrHint')}</p>
                         <button type="button" class="btn btn-secondary btn-sm" id="btn-goto-khqr-setup">${icon('settings', 13)} Upload My Real ABA / KHQR</button>
                       </div>`
                    : `<p class="text-xs muted" style="text-align:center;margin-top:8px">Check ABA Mobile notification / sound alert, then tap Complete Payment.</p>`
                }
              `
              : `
                <div class="card card-pad" style="text-align:center;background:var(--bg-subtle)">
                  <div style="margin-bottom:8px;color:var(--primary)">${icon('card', 36)}</div>
                  <div class="fw-700" style="font-size:15px">${formatUsd(totalUsd)} · ${formatKhr(totalKhr)}</div>
                  <p class="text-sm muted" style="margin-top:6px">${t('cardHint')}</p>
                </div>
              `
          }
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
        <button class="btn btn-primary btn-lg" id="complete-pay-btn" ${method === 'cash' && !isCashOk ? 'disabled' : ''}>
          ${icon('check', 18)} ${t('markPaid')}
        </button>
      </div>
    `;
  };

  const bindDynamic = (root, doClose) => {
    syncDisplayCheckout();

    root.querySelectorAll('[data-pay-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        method = btn.dataset.payMethod;
        const dialog = root.querySelector('.modal-dialog');
        dialog.innerHTML = renderInner();
        root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', doClose));
        bindDynamic(root, doClose);
      });
    });

    if (method === 'khqr' || method === 'aba') {
      const target = document.getElementById('checkout-qr-target');
      if (target) {
        const qrInfo = resolvePaymentQr({
          settings: store.state.settings,
          provider: method,
          amountUsd: totalUsd,
          orderNo: orderNoPreview || 'NEW',
        });
        if (qrInfo.payload) {
          renderQrInto(target, qrInfo.payload, { dark: method === 'aba' ? '#00425c' : '#111111' });
        }
      }
      document.getElementById('btn-goto-khqr-setup')?.addEventListener('click', () => {
        doClose();
        store.setRoute('settings');
      });
    }

    const updateCashUi = () => {
      const { diffUsd } = computePayment();
      const ok = diffUsd >= -0.005;
      const box = document.getElementById('change-box');
      if (box) {
        box.className = `change-box ${ok ? 'ok' : 'short'}`;
        box.innerHTML = `
          <span>${ok ? t('changeDue') : t('remainingDue')}</span>
          <span class="num" style="text-align:right">
            ${formatUsd(Math.abs(diffUsd))} <span style="font-size:12.5px;opacity:0.85">(${formatKhr(Math.abs(diffUsd), rate)})</span>
          </span>
        `;
      }
      const btn = document.getElementById('complete-pay-btn');
      if (btn) btn.disabled = !ok;
    };

    const uInput = document.getElementById('tender-usd');
    const kInput = document.getElementById('tender-khr');
    if (uInput) {
      uInput.addEventListener('input', () => {
        tenderedUsd = parseFloat(uInput.value) || 0;
        updateCashUi();
      });
    }
    if (kInput) {
      kInput.addEventListener('input', () => {
        tenderedKhr = parseFloat(kInput.value) || 0;
        updateCashUi();
      });
    }

    root.querySelectorAll('[data-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quick;
        if (q === 'exact-usd') { tenderedUsd = totalUsd; tenderedKhr = 0; }
        else if (q === 'exact-khr') { tenderedUsd = 0; tenderedKhr = totalKhr; }
        else if (q === 'u1') { tenderedUsd = 1; tenderedKhr = 0; }
        else if (q === 'u2') { tenderedUsd = 2; tenderedKhr = 0; }
        else if (q === 'u5') { tenderedUsd = 5; tenderedKhr = 0; }
        else if (q === 'u10') { tenderedUsd = 10; tenderedKhr = 0; }
        else if (q === 'u20') { tenderedUsd = 20; tenderedKhr = 0; }
        else if (q === 'k10000') { tenderedUsd = 0; tenderedKhr = 10000; }
        else if (q === 'k20000') { tenderedUsd = 0; tenderedKhr = 20000; }
        else if (q === 'k50000') { tenderedUsd = 0; tenderedKhr = 50000; }
        if (uInput) uInput.value = Number(tenderedUsd).toFixed(2);
        if (kInput) kInput.value = String(tenderedKhr);
        updateCashUi();
      });
    });

    document.getElementById('complete-pay-btn')?.addEventListener('click', () => {
      const { diffUsd } = computePayment();
      const paymentPayload = {
        method,
        tenderedUsd: method === 'cash' ? Number(tenderedUsd) : 0,
        tenderedKhr: method === 'cash' ? Number(tenderedKhr) : 0,
        changeUsd: method === 'cash' ? Math.max(0, diffUsd) : 0,
      };
      closeModal();
      store.broadcastCustomerDisplay({ checkoutActive: false, checkoutMethod: null });
      onComplete(paymentPayload);
    });
  };

  openModal(renderInner(), {
    onMount: bindDynamic,
    onClose: () => store.broadcastCustomerDisplay({ checkoutActive: false, checkoutMethod: null }),
  });
}

// 3. Printable 80mm Thermal Receipt / Kitchen Ticket / Drink Cup Labels Modal
export function buildReceiptHtml(order, mode = 'customer') {
  const lang = store.state.lang;
  const t = createTranslator(lang);
  const s = store.state.settings;
  const rate = Number(s.exchangeRate) || 4100;

  if (mode === 'labels') {
    // Expand each drink / item quantity into individual Drink Cup Sticker Labels
    const stickers = [];
    (order.items || []).forEach((it) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      for (let i = 0; i < qty; i++) {
        stickers.push(it);
      }
    });
    const totalCups = stickers.length;
    return `
      <div class="cup-labels-stack">
        ${stickers
          .map(
            (it, idx) => `
            <div class="receipt-paper cup-label-slip">
              <div class="receipt-row" style="font-weight:800;font-size:13px;border-bottom:1.5px solid #111;padding-bottom:4px;margin-bottom:5px">
                <span>${escapeHtml(s.storeName)}</span>
                <span class="num">#${escapeHtml(order.orderNo)} (${idx + 1}/${totalCups})</span>
              </div>
              <div style="font-size:15px;font-weight:800;line-height:1.25;margin-bottom:4px">
                ${escapeHtml(getLocalized(it.name, lang))}
              </div>
              ${
                it.mods?.length
                  ? `<div style="font-size:12px;font-weight:700;margin-bottom:3px">${escapeHtml(it.mods.join(' · '))}</div>`
                  : ''
              }
              ${
                it.note
                  ? `<div style="font-size:11.5px;font-weight:700;border:1px dashed #111;padding:2px 4px;margin-bottom:3px">* ${escapeHtml(it.note)}</div>`
                  : ''
              }
              <div class="receipt-row" style="font-size:10.5px;border-top:1px dashed #333;padding-top:4px;margin-top:4px">
                <span>${escapeHtml(t(order.orderType))}${order.tableCode ? ` · ${escapeHtml(order.tableCode)}` : ''}</span>
                <span>${formatDateTime(order.createdAt)}</span>
              </div>
            </div>
          `
          )
          .join('')}
      </div>
    `;
  }

  if (mode === 'kitchen') {
    return `
      <div class="receipt-paper">
        <div class="receipt-center">
          <div style="font-size:15px;font-weight:700">*** ${t('printKitchen').toUpperCase()} ***</div>
          <div style="font-size:18px;font-weight:700;margin:4px 0">#${escapeHtml(order.orderNo)} ${order.tableCode ? `· ${escapeHtml(order.tableCode)}` : ''}</div>
          <div>${escapeHtml(t(order.orderType))} · ${escapeHtml(order.source === 'qr' ? t('sourceQr') : t('sourcePos'))}</div>
          <div>${formatDateTime(order.createdAt)}</div>
        </div>
        <hr class="receipt-hr" />
        ${order.items
          .map(
            (it) => `
            <div style="margin-bottom:6px">
              <div class="receipt-row" style="font-weight:700;font-size:13px">
                <span>${it.qty}x ${escapeHtml(getLocalized(it.name, lang))}</span>
                <span>[${it.station === 'bar' ? 'BAR' : 'KIT'}]</span>
              </div>
              ${it.mods?.length ? `<div class="receipt-item-mods">+ ${escapeHtml(it.mods.join(', '))}</div>` : ''}
              ${it.note ? `<div class="receipt-item-mods">* ${escapeHtml(it.note)}</div>` : ''}
            </div>
          `
          )
          .join('')}
        <hr class="receipt-hr" />
        <div class="receipt-center" style="font-size:11px">${escapeHtml(s.storeName)}</div>
      </div>
    `;
  }

  return `
    <div class="receipt-paper">
      <div class="receipt-center">
        <div class="receipt-logo-wrap">
          <img src="./icons/logo-7teen-receipt.png" alt="7Teen Café" class="receipt-logo" />
        </div>
        <div style="font-size:15px;font-weight:700">${escapeHtml(s.storeName)}</div>
        <div>${escapeHtml(s.storeAddress)}</div>
        <div>Tel: ${escapeHtml(s.storePhone)}</div>
      </div>
      <hr class="receipt-hr" />
      <div class="receipt-row"><span>${t('orderNo')}: #${escapeHtml(order.orderNo)}</span><span>${formatDateTime(order.paidAt || order.createdAt)}</span></div>
      <div class="receipt-row"><span>${escapeHtml(t(order.orderType))}${order.tableCode ? ` · ${escapeHtml(order.tableCode)}` : ''}</span><span>${escapeHtml(order.cashierName || '')}</span></div>
      <hr class="receipt-hr" />
      ${order.items
        .map(
          (it) => `
          <div style="margin-bottom:4px">
            <div class="receipt-row">
              <span>${it.qty}x ${escapeHtml(getLocalized(it.name, lang))}</span>
              <span class="num">${formatUsd(it.unitPrice * it.qty)}</span>
            </div>
            ${it.mods?.length ? `<div class="receipt-item-mods">${escapeHtml(it.mods.join(', '))}</div>` : ''}
            ${it.note ? `<div class="receipt-item-mods">* ${escapeHtml(it.note)}</div>` : ''}
          </div>
        `
        )
        .join('')}
      <hr class="receipt-hr" />
      <div class="receipt-row"><span>${t('subtotal')}</span><span class="num">${formatUsd(order.subtotal)}</span></div>
      ${order.discountUsd > 0 ? `<div class="receipt-row"><span>${t('discount')}</span><span class="num">-${formatUsd(order.discountUsd)}</span></div>` : ''}
      ${order.serviceCharge > 0 ? `<div class="receipt-row"><span>${t('serviceCharge')}</span><span class="num">${formatUsd(order.serviceCharge)}</span></div>` : ''}
      ${order.tax > 0 ? `<div class="receipt-row"><span>${t('tax')}</span><span class="num">${formatUsd(order.tax)}</span></div>` : ''}
      <div class="receipt-row" style="font-weight:700;font-size:14px;margin-top:4px">
        <span>${t('total')} (USD)</span>
        <span class="num">${formatUsd(order.total)}</span>
      </div>
      <div class="receipt-row" style="font-weight:700">
        <span>${t('total')} (KHR)</span>
        <span class="num">${formatKhr(order.total, rate)}</span>
      </div>
      ${
        order.paymentStatus === 'paid'
          ? `
            <hr class="receipt-hr" />
            <div class="receipt-row"><span>Paid (${String(order.paymentMethod || 'cash').toUpperCase()})</span><span class="num">${order.tenderedUsd > 0 ? formatUsd(order.tenderedUsd) : ''}${order.tenderedKhr > 0 ? ` ${formatKhr(order.tenderedKhr)}` : ''}</span></div>
            ${order.changeUsd > 0.004 ? `<div class="receipt-row"><span>${t('changeDue')}</span><span class="num">${formatUsd(order.changeUsd)} / ${formatKhr(order.changeUsd, rate)}</span></div>` : ''}
          `
          : ''
      }
      <hr class="receipt-hr" />
      <div class="receipt-center" style="font-size:11px;white-space:pre-line">${escapeHtml(s.receiptFooter)}</div>
      <div class="receipt-center" style="font-size:10.5px;margin-top:4px">${t('demoRateLabel')}: $1 = ${rate.toLocaleString()} ៛</div>
      <div class="receipt-qr" id="receipt-qr-slot"></div>
      <div class="receipt-center" style="margin-top:4px;font-weight:700">${t('thankYou')}</div>
    </div>
  `;
}

export function openReceiptModal(order, initialMode = 'customer', { autoPrint = false } = {}) {
  const lang = store.state.lang;
  const t = createTranslator(lang);
  const printerCfg = loadPrinterConfig();
  let mode = initialMode;

  const printLabel = `${t('print').replace('80mm', `${printerCfg.paperWidth || 80}mm`)}`;

  const render = () => `
    <div class="modal-header">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <h2>#${escapeHtml(order.orderNo)}</h2>
        <div class="lang-switch">
          <button type="button" class="lang-btn ${mode === 'customer' ? 'active' : ''}" data-rec-mode="customer">${t('printReceipt')}</button>
          <button type="button" class="lang-btn ${mode === 'kitchen' ? 'active' : ''}" data-rec-mode="kitchen">${t('printKitchen')}</button>
          <button type="button" class="lang-btn ${mode === 'labels' ? 'active' : ''}" data-rec-mode="labels">${t('cupLabels')}</button>
        </div>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal aria-label="${t('close')}">${icon('x')}</button>
    </div>
    <div class="modal-body" style="background:var(--bg-canvas)">
      <div id="receipt-preview-area">${buildReceiptHtml(order, mode)}</div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" data-close-modal>${t('close')}</button>
      <button class="btn btn-primary" id="do-print-btn">${icon('printer', 16)} ${escapeHtml(printLabel)}</button>
    </div>
  `;

  const syncQrAndPrint = () => {
    const slot = document.getElementById('receipt-qr-slot');
    if (slot) {
      const qrInfo = resolvePaymentQr({
        settings: store.state.settings,
        provider: 'khqr',
        amountUsd: order.total,
        orderNo: order.orderNo,
      });
      const payload =
        qrInfo.mode === 'dynamic-emv' && qrInfo.payload
          ? qrInfo.payload
          : `7TEENPOS:${order.orderNo}:${order.total.toFixed(2)}`;
      renderQrInto(slot, payload);
    }
  };

  const triggerPrint = async () => {
    const btn = document.getElementById('do-print-btn');
    if (btn) btn.disabled = true;
    const area = document.getElementById('receipt-preview-area');
    const res = await printViaConfiguredPrinter({
      order,
      mode,
      settings: store.state.settings,
      lang,
      t,
      htmlFallback: area?.innerHTML || '',
    });
    if (btn) btn.disabled = false;
    if (!res.ok) {
      showToast(res.error || 'Print failed', 'error');
    } else if (res.transport !== 'browser') {
      showToast(`Printed via ${res.transport.toUpperCase()} printer!`, 'success');
    }
  };

  openModal(render(), {
    onMount(root) {
      syncQrAndPrint();
      const bind = () => {
        root.querySelectorAll('[data-rec-mode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            mode = btn.dataset.recMode;
            root.querySelector('.modal-dialog').innerHTML = render();
            root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
            bind();
            syncQrAndPrint();
          });
        });
        document.getElementById('do-print-btn')?.addEventListener('click', triggerPrint);
      };
      bind();
      if (autoPrint) {
        setTimeout(() => triggerPrint(), 180);
      }
    },
  });
}

// 3b. Void Order Modal with Reason Audit + Telegram Alert
export function openVoidOrderModal(order) {
  const t = createTranslator(store.state.lang);
  const quickReasons = [
    'Customer changed mind',
    'Wrong drink / item entered',
    'Duplicate order',
    'Staff test order',
  ];
  let selectedReason = quickReasons[0];

  openModal(
    `
    <div class="modal-header">
      <div>
        <h2>${t('voidOrder')} #${escapeHtml(order.orderNo)}</h2>
        <div class="text-xs muted num">${formatUsd(order.total)} · ${escapeHtml(order.cashierName || '')}</div>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal aria-label="${t('close')}">${icon('x')}</button>
    </div>
    <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
      <div class="mod-options">
        ${quickReasons
          .map(
            (r, i) => `<button type="button" class="mod-chip ${i === 0 ? 'active' : ''}" data-void-reason="${escapeHtml(r)}">${escapeHtml(r)}</button>`
          )
          .join('')}
      </div>
      <div class="field">
        <label>${t('voidReasonLabel')}</label>
        <input id="void-reason-input" class="input" value="${escapeHtml(selectedReason)}" placeholder="${escapeHtml(t('voidReasonPlaceholder'))}" />
      </div>
      <div class="text-xs muted">Voided orders are logged with staff name and sent to Telegram if owner alerts are enabled.</div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
      <button class="btn btn-danger" id="confirm-void-btn">${icon('trash', 15)} ${t('confirmVoid')}</button>
    </div>
  `,
    {
      size: 'sm',
      onMount(root) {
        const input = document.getElementById('void-reason-input');
        root.querySelectorAll('[data-void-reason]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedReason = btn.dataset.voidReason;
            if (input) input.value = selectedReason;
            root.querySelectorAll('[data-void-reason]').forEach((b) =>
              b.classList.toggle('active', b === btn)
            );
          });
        });
        document.getElementById('confirm-void-btn')?.addEventListener('click', () => {
          const reason = (input?.value || selectedReason || '').trim();
          store.voidOrder(order.id, reason);
          closeModal();
          showToast(`${t('voided')} #${order.orderNo}`, 'warning');
        });
      },
    }
  );
}

// 4. Table QR Code Preview Modal
export function openTableQrModal(table) {
  const t = createTranslator(store.state.lang);
  const url = buildTableQrUrl(table.code, cloudSync.config);
  const isLocalhostUrl = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(url);
  openModal(
    `
      <div class="modal-header">
        <h2>${t('table')} ${escapeHtml(table.code)} · ${t('showQr')}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body">
        <div class="qr-preview-box">
          <div style="font-family:var(--font-display);font-weight:800;font-size:18px">${escapeHtml(store.state.settings.storeName)}</div>
          <div id="table-qr-svg"></div>
          <div class="badge badge-primary">${t('table')} ${escapeHtml(table.code)} · ${escapeHtml(t('zone_' + table.zone))} · ${table.seats} ${t('seats')}</div>
          <div class="text-xs subtle" style="word-break:break-all;text-align:center;max-width:320px">${escapeHtml(url)}</div>
          ${
            isLocalhostUrl
              ? `<div class="text-xs" style="color:var(--warning);text-align:center;max-width:310px">Tip: Set <strong>Public Web App URL</strong> in Settings → Cloud Sync so customers on their phones can open this QR link.</div>`
              : ''
          }
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="qr-print-btn">${icon('printer', 15)} ${t('print')}</button>
        <button class="btn btn-primary" id="qr-launch-btn">${icon('smartphone', 15)} ${t('customerMenu')}</button>
      </div>
    `,
    {
      size: 'modal-sm',
      onMount() {
        const slot = document.getElementById('table-qr-svg');
        renderQrInto(slot, url);
        document.getElementById('qr-launch-btn')?.addEventListener('click', () => {
          closeModal();
          store.setRoute('qrOrder', { qrTableCode: table.code });
        });
        document.getElementById('qr-print-btn')?.addEventListener('click', async () => {
          const htmlFallback = `<div class="receipt-paper receipt-center"><h3>${escapeHtml(store.state.settings.storeName)}</h3><div style="margin:8px 0">${slot.innerHTML}</div><div style="font-size:18px;font-weight:700">${t('table')} ${escapeHtml(table.code)}</div><div>${t('qrMenuTitle')}</div></div>`;
          const res = await printViaConfiguredPrinter({
            mode: 'tableQr',
            table,
            tableUrl: url,
            settings: store.state.settings,
            lang: store.state.lang,
            t,
            htmlFallback,
          });
          if (!res.ok) showToast(res.error || 'Print failed', 'error');
          else if (res.transport !== 'browser') showToast(`Table QR printed via ${res.transport.toUpperCase()}!`, 'success');
        });
      },
    }
  );
}

// 5. Staff Switch / PIN Modal (private PINs, 4-6 digits + quick link to Clock In/Out)
export function openStaffSwitchModal(targetStaffId = null) {
  const lang = store.state.lang;
  const t = createTranslator(lang);
  let selectedId = targetStaffId || store.state.activeStaffId;

  openModal(
    `
      <div class="modal-header">
        <h2>${t('switchStaff')}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body">
        <div class="field" style="margin-bottom:14px">
          <label>${t('nav_staff')}</label>
          <select id="pin-staff-select" class="select">
            ${store.state.staff
              .map((s) => {
                const roleLabel = getLocalized(store.getPermissions(s.role).label, lang);
                const onDuty = Boolean(store.getOpenAttendance(s.id));
                return `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${escapeHtml(s.name)} — ${escapeHtml(roleLabel)}${onDuty ? ' (On Duty)' : ''}</option>`;
              })
              .join('')}
          </select>
        </div>
        <div class="field">
          <label>${t('enterPin')}</label>
          <input id="pin-input" class="input num" type="password" inputmode="numeric" maxlength="6" placeholder="••••" autofocus style="font-size:20px;letter-spacing:0.35em;text-align:center" />
        </div>
        <div id="pin-error" class="text-xs" style="color:var(--danger);margin-top:8px;min-height:16px"></div>
      </div>
      <div class="modal-footer" style="justify-content:space-between">
        <button class="btn btn-secondary btn-sm" id="pin-open-clock-btn">${icon('clock', 14)} ${t('clockInOut')}</button>
        <div style="display:flex;gap:8px">
          <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
          <button class="btn btn-primary" id="pin-submit-btn">${icon('lock', 15)} ${t('confirm')}</button>
        </div>
      </div>
    `,
    {
      size: 'modal-sm',
      onMount() {
        const submit = () => {
          const id = document.getElementById('pin-staff-select').value;
          const pin = document.getElementById('pin-input').value.trim();
          const target = store.state.staff.find((s) => s.id === id);
          if (!target || target.pin !== pin) {
            document.getElementById('pin-error').textContent = t('wrongPin');
            return;
          }
          store.switchStaff(id);
          closeModal();
          showToast(`${target.name} (${getLocalized(store.getPermissions(target.role).label, lang)})`, 'success');
        };
        document.getElementById('pin-submit-btn')?.addEventListener('click', submit);
        document.getElementById('pin-input')?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') submit();
        });
        document.getElementById('pin-open-clock-btn')?.addEventListener('click', () => {
          openClockInOutModal();
        });
      },
    }
  );
}

// 5b. Owner Staff Add / Edit / Delete Modal
export function openStaffEditorModal(existing = null) {
  const lang = store.state.lang;
  const t = createTranslator(lang);
  const isEdit = Boolean(existing);
  const roles = ['owner', 'manager', 'cashier', 'kitchen'];

  openModal(
    `
      <div class="modal-header">
        <h2>${isEdit ? t('editStaff') : t('addStaff')}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
        <div class="field">
          <label>${t('staffNameLabel')}</label>
          <input id="st-name" class="input" value="${escapeHtml(existing?.name || '')}" placeholder="e.g. Sreypov N." />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>${t('staffRoleLabel')}</label>
            <select id="st-role" class="select">
              ${roles
                .map((r) => {
                  const lbl = getLocalized(store.getPermissions(r).label, lang);
                  return `<option value="${r}" ${(existing?.role || 'cashier') === r ? 'selected' : ''}>${escapeHtml(lbl)}</option>`;
                })
                .join('')}
            </select>
          </div>
          <div class="field">
            <label>${t('staffPinLabel')}</label>
            <div style="display:flex;gap:6px">
              <input id="st-pin" class="input num" type="password" inputmode="numeric" maxlength="6" value="${escapeHtml(existing?.pin || '')}" placeholder="4-6 digits" />
              <button type="button" class="btn btn-secondary btn-sm" id="st-toggle-pin" title="Show/Hide PIN">Show</button>
            </div>
          </div>
        </div>
        <div class="field">
          <label>${t('staffPhoneLabel')}</label>
          <input id="st-phone" class="input" value="${escapeHtml(existing?.phone || '')}" placeholder="+855 ..." />
        </div>
        <div id="st-error" class="text-xs" style="color:var(--danger);min-height:16px"></div>
      </div>
      <div class="modal-footer" style="justify-content:space-between">
        <div>
          ${
            isEdit && existing.id !== store.state.activeStaffId
              ? `<button type="button" class="btn btn-danger-soft btn-sm" id="st-delete-btn">${icon('trash', 14)} ${t('delete')}</button>`
              : ''
          }
        </div>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
          <button type="button" class="btn btn-primary" id="st-save-btn">${icon('check', 15)} ${t('save')}</button>
        </div>
      </div>
    `,
    {
      size: 'modal-sm',
      onMount() {
        const pinInput = document.getElementById('st-pin');
        const toggleBtn = document.getElementById('st-toggle-pin');
        toggleBtn?.addEventListener('click', () => {
          if (!pinInput) return;
          const isPwd = pinInput.type === 'password';
          pinInput.type = isPwd ? 'text' : 'password';
          toggleBtn.textContent = isPwd ? 'Hide' : 'Show';
        });

        document.getElementById('st-save-btn')?.addEventListener('click', () => {
          const res = store.saveStaffMember({
            id: existing?.id || null,
            name: document.getElementById('st-name').value,
            role: document.getElementById('st-role').value,
            pin: document.getElementById('st-pin').value,
            phone: document.getElementById('st-phone').value,
          });
          if (!res.ok) {
            document.getElementById('st-error').textContent = res.error;
            return;
          }
          closeModal();
          showToast(isEdit ? t('staffUpdated') : t('staffAdded'), 'success');
        });

        document.getElementById('st-delete-btn')?.addEventListener('click', () => {
          if (!confirm(`Delete staff member "${existing.name}"?`)) return;
          const res = store.deleteStaffMember(existing.id);
          if (!res.ok) {
            document.getElementById('st-error').textContent = res.error;
            return;
          }
          closeModal();
          showToast(`${t('delete')}: ${existing.name}`, 'warning');
        });
      },
    }
  );
}

// 5c. Touch-Friendly PIN Staff Attendance Clock-In / Clock-Out Modal
export function openClockInOutModal() {
  const t = createTranslator(store.state.lang);
  let pinVal = '';

  openModal(
    `
      <div class="modal-header">
        <div>
          <h2>${t('clockInOut')}</h2>
          <div class="text-xs muted">${t('clockPinHint')}</div>
        </div>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
        <input id="att-pin-input" class="input num" type="password" inputmode="numeric" maxlength="6" placeholder="••••" autocomplete="off" style="font-size:24px;letter-spacing:0.4em;text-align:center;font-weight:800;padding:12px" />
        <div class="pin-keypad">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫']
            .map((k) => `<button type="button" class="pin-key-btn num" data-att-key="${k}">${k}</button>`)
            .join('')}
        </div>
        <div class="field">
          <label>${t('shiftNoteLabel')}</label>
          <input id="att-note-input" class="input" placeholder="e.g. Morning shift, Opening..." />
        </div>
        <div id="att-error" class="text-xs" style="color:var(--danger);min-height:16px;text-align:center;font-weight:600"></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
        <button type="button" class="btn btn-primary btn-lg" id="att-submit-btn">${icon('clock', 16)} ${t('clockInOut')}</button>
      </div>
    `,
    {
      size: 'modal-sm',
      onMount(root) {
        const input = document.getElementById('att-pin-input');
        const errEl = document.getElementById('att-error');

        const syncInput = () => {
          if (input) input.value = pinVal;
          if (errEl) errEl.textContent = '';
        };

        input?.addEventListener('input', () => {
          pinVal = input.value.replace(/\D/g, '').slice(0, 6);
          syncInput();
        });

        root.querySelectorAll('[data-att-key]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const k = btn.dataset.attKey;
            if (k === 'C') pinVal = '';
            else if (k === '⌫') pinVal = pinVal.slice(0, -1);
            else if (pinVal.length < 6) pinVal += k;
            syncInput();
          });
        });

        const submit = () => {
          const note = (document.getElementById('att-note-input')?.value || '').trim();
          const res = store.clockInOutByPin(pinVal, note);
          if (!res.ok) {
            if (errEl) errEl.textContent = res.error || t('wrongPin');
            pinVal = '';
            if (input) input.value = '';
            return;
          }
          closeModal();
          if (res.action === 'in') {
            showToast(`${res.staff.name} — ${t('clockedInMsg')}`, 'success');
          } else {
            const m = res.record.durationMin || 0;
            const dur = `${Math.floor(m / 60)}h ${m % 60}m`;
            showToast(`${res.staff.name} — ${t('clockedOutMsg')} (${dur})`, 'success');
          }
        };

        document.getElementById('att-submit-btn')?.addEventListener('click', submit);
        input?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') submit();
        });
      },
    }
  );
}

// 6. Menu Item Editor + Custom Photo Upload Modal
export function openMenuItemModal(existing = null) {
  const lang = store.state.lang;
  const t = createTranslator(lang);
  let imageData = existing?.image || '';
  const recipe = existing?.recipe ? structuredClone(existing.recipe) : [];

  const renderPhotoPreview = () =>
    imageData
      ? `<img src="${escapeHtml(imageData)}" alt="Preview" />`
      : `<span class="subtle text-xs" style="text-align:center;padding:8px">No photo</span>`;

  openModal(
    `
      <div class="modal-header">
        <h2>${existing ? t('edit') : t('addItem')}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px">
          <div class="photo-upload-preview" id="mi-photo-preview">${renderPhotoPreview()}</div>
          <div style="display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <label class="btn btn-secondary btn-sm" style="cursor:pointer">
                ${icon('upload', 14)} ${t('uploadPhoto')}
                <input id="mi-photo-input" type="file" accept="image/*" style="display:none" />
              </label>
              <button type="button" class="btn btn-ghost btn-sm" id="mi-photo-remove">${t('removePhoto')}</button>
            </div>
            <span class="text-xs subtle">Upload your own coffee or dish photo (auto-resized for speed).</span>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Name (English)</label>
            <input id="mi-name-en" class="input" value="${escapeHtml(existing?.name?.en || '')}" placeholder="e.g. Iced Caramel Latte" />
          </div>
          <div class="field">
            <label>Code</label>
            <input id="mi-code" class="input" value="${escapeHtml(existing?.code || '')}" placeholder="e.g. CF-05" />
          </div>
          <div class="field">
            <label>Name (Khmer ខ្មែរ)</label>
            <input id="mi-name-km" class="input" value="${escapeHtml(existing?.name?.km || '')}" />
          </div>
          <div class="field">
            <label>Name (Chinese 中文)</label>
            <input id="mi-name-zh" class="input" value="${escapeHtml(existing?.name?.zh || '')}" />
          </div>
          <div class="field">
            <label>${t('category')}</label>
            <select id="mi-cat" class="select">
              ${store.state.categories
                .map((c) => `<option value="${c.id}" ${existing?.categoryId === c.id ? 'selected' : ''}>${escapeHtml(getLocalized(c.name, lang))}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label>${t('station')}</label>
            <select id="mi-station" class="select">
              <option value="bar" ${existing?.station === 'bar' ? 'selected' : ''}>${t('barStation')}</option>
              <option value="kitchen" ${existing?.station === 'kitchen' ? 'selected' : ''}>${t('kitchenStation')}</option>
            </select>
          </div>
          <div class="field">
            <label>${t('priceUsd')}</label>
            <input id="mi-price" class="input num" type="number" step="0.05" min="0" value="${existing?.price ?? 2.5}" />
          </div>
        </div>
        <div style="margin-top:16px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <span class="text-sm fw-700">${t('recipeTitle')}</span>
            <button type="button" class="btn btn-secondary btn-sm" id="mi-add-recipe">${icon('plus', 13)} Add</button>
          </div>
          <div id="mi-recipe-list" style="display:flex;flex-direction:column;gap:6px"></div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
        <button class="btn btn-primary" id="mi-save-btn">${icon('save', 15)} ${t('save')}</button>
      </div>
    `,
    {
      size: 'modal-lg',
      onMount() {
        const previewEl = document.getElementById('mi-photo-preview');
        document.getElementById('mi-photo-input')?.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const compressed = await compressImageFile(file, 480, 0.82);
            const cloudUrl = await cloudSync.uploadMenuPhotoDataUrl(
              compressed,
              existing?.id || document.getElementById('mi-code')?.value || 'item'
            );
            imageData = cloudUrl || compressed;
            previewEl.innerHTML = renderPhotoPreview();
            if (cloudUrl) showToast('Photo uploaded to Supabase Storage', 'success');
          } catch {
            showToast('Could not read image', 'error');
          }
        });
        document.getElementById('mi-photo-remove')?.addEventListener('click', () => {
          imageData = '';
          previewEl.innerHTML = renderPhotoPreview();
        });

        const renderRecipe = () => {
          const list = document.getElementById('mi-recipe-list');
          if (!list) return;
          list.innerHTML = recipe
            .map(
              (r, idx) => `
              <div style="display:grid;grid-template-columns:1fr 110px auto;gap:8px;align-items:center">
                <select class="select" data-rec-ing="${idx}">
                  ${store.state.ingredients
                    .map((ing) => `<option value="${ing.id}" ${ing.id === r.ingredientId ? 'selected' : ''}>${escapeHtml(getLocalized(ing.name, lang))} (${ing.unit})</option>`)
                    .join('')}
                </select>
                <input class="input num" type="number" step="1" min="0" value="${r.qty}" data-rec-qty="${idx}" />
                <button type="button" class="btn btn-danger-soft btn-icon" data-rec-del="${idx}">${icon('trash', 14)}</button>
              </div>
            `
            )
            .join('');
          list.querySelectorAll('[data-rec-ing]').forEach((el) => {
            el.addEventListener('change', () => {
              recipe[Number(el.dataset.recIng)].ingredientId = el.value;
            });
          });
          list.querySelectorAll('[data-rec-qty]').forEach((el) => {
            el.addEventListener('input', () => {
              recipe[Number(el.dataset.recQty)].qty = parseFloat(el.value) || 0;
            });
          });
          list.querySelectorAll('[data-rec-del]').forEach((el) => {
            el.addEventListener('click', () => {
              recipe.splice(Number(el.dataset.recDel), 1);
              renderRecipe();
            });
          });
        };
        renderRecipe();

        document.getElementById('mi-add-recipe')?.addEventListener('click', () => {
          const first = store.state.ingredients[0];
          if (!first) return;
          recipe.push({ ingredientId: first.id, qty: 10 });
          renderRecipe();
        });

        document.getElementById('mi-save-btn')?.addEventListener('click', () => {
          const nameEn = document.getElementById('mi-name-en').value.trim();
          if (!nameEn) return showToast('Name is required', 'warning');
          store.saveMenuItem({
            id: existing?.id,
            code: document.getElementById('mi-code').value.trim() || 'ITEM',
            categoryId: document.getElementById('mi-cat').value,
            station: document.getElementById('mi-station').value,
            price: parseFloat(document.getElementById('mi-price').value) || 0,
            image: imageData,
            name: {
              en: nameEn,
              km: document.getElementById('mi-name-km').value.trim() || nameEn,
              zh: document.getElementById('mi-name-zh').value.trim() || nameEn,
            },
            recipe: recipe.filter((r) => r.qty > 0),
          });
          closeModal();
          showToast(t('savedToast'), 'success');
        });
      },
    }
  );
}

// 7. Add Table Modal
export function openAddTableModal() {
  const t = createTranslator(store.state.lang);
  openModal(
    `
      <div class="modal-header">
        <h2>${t('addTable')}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
        <div class="field">
          <label>Table Code</label>
          <input id="nt-code" class="input" placeholder="e.g. T5, G4, V2" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Zone</label>
            <select id="nt-zone" class="select">
              <option>Indoor</option>
              <option>Garden</option>
              <option>VIP</option>
              <option>Rooftop</option>
            </select>
          </div>
          <div class="field">
            <label>${t('seats')}</label>
            <input id="nt-seats" class="input num" type="number" min="1" max="24" value="4" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
        <button class="btn btn-primary" id="nt-save-btn">${t('save')}</button>
      </div>
    `,
    {
      size: 'modal-sm',
      onMount() {
        document.getElementById('nt-save-btn')?.addEventListener('click', () => {
          const code = document.getElementById('nt-code').value.trim();
          const zone = document.getElementById('nt-zone').value;
          const seats = document.getElementById('nt-seats').value;
          if (!store.addTable(code, zone, seats)) {
            return showToast('Enter a unique table code', 'warning');
          }
          closeModal();
          showToast(`Table ${code.toUpperCase()} added`, 'success');
        });
      },
    }
  );
}

// 8. Ingredient Adjust / Add Modals
export function openStockAdjustModal(ing, presetMode = 'in') {
  const t = createTranslator(store.state.lang);
  openModal(
    `
      <div class="modal-header">
        <h2>${presetMode === 'in' ? t('restock') : t('adjust')}: ${escapeHtml(getLocalized(ing.name, store.state.lang))}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
        <div class="text-sm muted">${t('stock')}: <strong class="num">${ing.stock} ${escapeHtml(ing.unit)}</strong></div>
        <div class="field">
          <label>Quantity (${presetMode === 'in' ? '+' : '+/-'} ${escapeHtml(ing.unit)})</label>
          <input id="adj-qty" class="input num" type="number" step="any" value="${presetMode === 'in' ? 500 : -50}" />
        </div>
        <div class="field">
          <label>Reason</label>
          <input id="adj-reason" class="input" placeholder="${presetMode === 'in' ? 'Supplier Delivery' : 'Stock Count / Spoilage'}" />
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
        <button class="btn btn-primary" id="adj-save-btn">${t('confirm')}</button>
      </div>
    `,
    {
      size: 'modal-sm',
      onMount() {
        document.getElementById('adj-save-btn')?.addEventListener('click', () => {
          const val = parseFloat(document.getElementById('adj-qty').value);
          if (!val) return showToast('Enter a non-zero quantity', 'warning');
          const reason = document.getElementById('adj-reason').value.trim();
          store.adjustIngredientStock(ing.id, val, reason);
          closeModal();
          showToast(t('savedToast'), 'success');
        });
      },
    }
  );
}

export function openAddIngredientModal() {
  const t = createTranslator(store.state.lang);
  openModal(
    `
      <div class="modal-header">
        <h2>${t('addIngredient')}</h2>
        <button class="btn btn-ghost btn-icon" data-close-modal>${icon('x')}</button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
        <div class="field">
          <label>${t('ingredient')}</label>
          <input id="ni-name" class="input" placeholder="e.g. Oat Milk" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Unit</label>
            <select id="ni-unit" class="select">
              <option value="g">g</option>
              <option value="ml">ml</option>
              <option value="pcs">pcs</option>
              <option value="kg">kg</option>
              <option value="L">L</option>
            </select>
          </div>
          <div class="field">
            <label>${t('unitCost')} (USD)</label>
            <input id="ni-cost" class="input num" type="number" step="0.001" value="0.005" />
          </div>
          <div class="field">
            <label>${t('stock')}</label>
            <input id="ni-stock" class="input num" type="number" value="1000" />
          </div>
          <div class="field">
            <label>${t('reorderAt')}</label>
            <input id="ni-reorder" class="input num" type="number" value="250" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-close-modal>${t('cancel')}</button>
        <button class="btn btn-primary" id="ni-save-btn">${t('save')}</button>
      </div>
    `,
    {
      size: 'modal-sm',
      onMount() {
        document.getElementById('ni-save-btn')?.addEventListener('click', () => {
          const name = document.getElementById('ni-name').value.trim();
          if (!name) return showToast('Ingredient name required', 'warning');
          store.addIngredient({
            name,
            unit: document.getElementById('ni-unit').value,
            unitCost: document.getElementById('ni-cost').value,
            stock: document.getElementById('ni-stock').value,
            reorderAt: document.getElementById('ni-reorder').value,
          });
          closeModal();
          showToast(t('savedToast'), 'success');
        });
      },
    }
  );
}
