// Store Settings, Dual Currency Rate, Tax, and Payment Config View
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { showToast } from '../components/modals.js';

export function renderSettingsView(container) {
  const { state } = store;
  const t = createTranslator(state.lang);
  const s = state.settings;

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('settingsTitle')}</h1>
          <p>${t('settingsSubtitle')}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-save-settings">${icon('check', 16)} ${t('save')}</button>
      </div>

      <div class="settings-grid">
        <div class="card card-pad" style="display:flex;flex-direction:column;gap:12px">
          <h3>Store &amp; Receipt Profile</h3>
          <div class="field">
            <label>${t('storeName')}</label>
            <input id="set-name" class="input" value="${escapeHtml(s.storeName)}" />
          </div>
          <div class="field">
            <label>${t('storeAddress')}</label>
            <input id="set-addr" class="input" value="${escapeHtml(s.storeAddress)}" />
          </div>
          <div class="field">
            <label>${t('storePhone')}</label>
            <input id="set-phone" class="input" value="${escapeHtml(s.storePhone)}" />
          </div>
          <div class="field">
            <label>${t('receiptFooter')}</label>
            <textarea id="set-footer" class="textarea">${escapeHtml(s.receiptFooter)}</textarea>
          </div>
        </div>

        <div class="card card-pad" style="display:flex;flex-direction:column;gap:12px">
          <h3>Dual Currency &amp; Tax</h3>
          <div class="field">
            <label>${t('exchangeRate')}</label>
            <input id="set-rate" class="input num" type="number" step="50" value="${s.exchangeRate}" />
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label>${t('vatRate')}</label>
              <input id="set-vat" class="input num" type="number" step="0.5" min="0" value="${s.vatRate}" />
            </div>
            <div class="field">
              <label>${t('serviceRate')}</label>
              <input id="set-svc" class="input num" type="number" step="0.5" min="0" value="${s.serviceRate}" />
            </div>
          </div>

          <h3 style="margin-top:8px">Payment Gateways (Ready for API Keys)</h3>
          <div class="field">
            <label>${t('bakongId')}</label>
            <input id="set-bakong" class="input" value="${escapeHtml(s.bakongId)}" />
          </div>
          <div class="field">
            <label>${t('abaMerchant')}</label>
            <input id="set-aba" class="input" value="${escapeHtml(s.abaMerchant)}" />
          </div>
        </div>

        <div class="card card-pad" style="display:flex;flex-direction:column;gap:6px">
          <h3 style="margin-bottom:6px">Automation &amp; Data</h3>
          <div class="switch-row">
            <div>
              <div class="fw-600">${t('soundAlerts')}</div>
              <div class="text-xs muted">Play chime when POS or QR orders arrive</div>
            </div>
            <label class="switch">
              <input id="set-sound" type="checkbox" ${s.soundAlerts ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>
          <div class="switch-row">
            <div>
              <div class="fw-600">${t('autoDeduct')}</div>
              <div class="text-xs muted">Reduce ingredient stock whenever orders are placed</div>
            </div>
            <label class="switch">
              <input id="set-deduct" type="checkbox" ${s.autoDeduct ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>

          <div style="margin-top:auto;padding-top:18px;display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:1px solid var(--border-subtle)">
            <span class="text-xs muted">All data persists locally in your browser.</span>
            <button type="button" class="btn btn-danger-soft btn-sm" id="btn-reset-demo">${icon('refresh', 14)} ${t('resetDemo')}</button>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-save-settings')?.addEventListener('click', () => {
    store.updateSettings({
      storeName: document.getElementById('set-name').value.trim() || '7TeenPOS',
      storeAddress: document.getElementById('set-addr').value.trim(),
      storePhone: document.getElementById('set-phone').value.trim(),
      receiptFooter: document.getElementById('set-footer').value,
      exchangeRate: Math.max(100, parseInt(document.getElementById('set-rate').value, 10) || 4100),
      vatRate: Math.max(0, parseFloat(document.getElementById('set-vat').value) || 0),
      serviceRate: Math.max(0, parseFloat(document.getElementById('set-svc').value) || 0),
      bakongId: document.getElementById('set-bakong').value.trim(),
      abaMerchant: document.getElementById('set-aba').value.trim(),
      soundAlerts: document.getElementById('set-sound').checked,
      autoDeduct: document.getElementById('set-deduct').checked,
    });
    showToast(t('savedToast'), 'success');
  });

  container.querySelector('#btn-reset-demo')?.addEventListener('click', () => {
    if (confirm(t('resetConfirm'))) {
      store.resetDemo();
      showToast('Demo data restored', 'success');
    }
  });
}
