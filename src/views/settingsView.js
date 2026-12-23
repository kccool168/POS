// Store Settings, Supabase Free Cloud Sync, Dual Currency Rate, Tax, and Payment Config
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatTime } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { showToast } from '../components/modals.js';
import { cloudSync, loadCloudConfig, saveCloudConfig, schemaSql } from '../data/supabaseSync.js';

export function renderSettingsView(container) {
  const { state, ui } = store;
  const t = createTranslator(state.lang);
  const s = state.settings;
  const cloudCfg = loadCloudConfig();
  const cloudState = ui.cloud || cloudSync.getInfo();
  const isConnected = cloudState.status === 'connected';
  const isConnecting = cloudState.status === 'connecting';

  const statusBadge =
    cloudState.status === 'connected'
      ? `<span class="badge badge-success"><span class="badge-dot"></span> ${t('cloudLive')}${cloudState.lastSyncAt ? ` · ${formatTime(cloudState.lastSyncAt)}` : ''}</span>`
      : cloudState.status === 'connecting'
      ? `<span class="badge badge-warning"><span class="badge-dot"></span> ${t('cloudConnecting')}</span>`
      : cloudState.status === 'error'
      ? `<span class="badge badge-danger"><span class="badge-dot"></span> ${t('cloudError')}</span>`
      : `<span class="badge badge-neutral"><span class="badge-dot"></span> ${t('cloudLocal')}</span>`;

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('settingsTitle')}</h1>
          <p>${t('settingsSubtitle')}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-save-settings">${icon('check', 16)} ${t('save')}</button>
      </div>

      <!-- Supabase Real-Time Cloud Sync Card -->
      <div class="card card-pad" style="margin-bottom:16px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h3 style="display:inline-flex;align-items:center;gap:7px">${icon('cloud', 18)} ${t('cloudSyncTitle')}</h3>
              ${statusBadge}
            </div>
            <p class="text-sm muted" style="margin-top:4px">${t('cloudSyncDesc')}</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-sql">${icon('copy', 14)} ${t('copySql')}</button>
        </div>

        ${
          cloudState.errorMessage
            ? `<div style="background:var(--danger-soft);color:var(--danger);padding:10px 12px;border-radius:var(--radius-sm);font-size:12.5px;font-weight:600;margin-bottom:12px">
                 ${escapeHtml(cloudState.errorMessage)}
               </div>`
            : ''
        }

        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field">
            <label>${t('supabaseUrl')}</label>
            <input id="cloud-url" class="input" type="url" value="${escapeHtml(cloudCfg.url)}" placeholder="https://xxxxxxxxxxxx.supabase.co" />
          </div>
          <div class="field">
            <label>${t('supabaseKey')}</label>
            <input id="cloud-key" class="input" type="password" value="${escapeHtml(cloudCfg.anonKey)}" placeholder="sb_publishable_... or eyJhbGciOi..." />
          </div>
        </div>

        <div class="field" style="margin-bottom:14px">
          <label>${t('publicMenuUrl')}</label>
          <input id="cloud-public-url" class="input" type="url" value="${escapeHtml(cloudCfg.publicMenuUrl)}" placeholder="https://7teenpos.pages.dev (needed when printing Table QRs from Android APK)" />
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <button type="button" class="btn btn-primary" id="btn-cloud-connect" ${isConnecting ? 'disabled' : ''}>
            ${icon('cloud', 15)} ${t('connectCloud')}
          </button>
          ${
            isConnected
              ? `
                <button type="button" class="btn btn-secondary" id="btn-cloud-push">${icon('upload', 15)} ${t('pushCloud')}</button>
                <button type="button" class="btn btn-secondary" id="btn-cloud-pull">${icon('download', 15)} ${t('pullCloud')}</button>
                <button type="button" class="btn btn-ghost" id="btn-cloud-disconnect">${t('disconnectCloud')}</button>
              `
              : ''
          }
        </div>

        <details style="margin-top:14px;border-top:1px solid var(--border-subtle);padding-top:10px">
          <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--primary-text)">
            3-Step Free Setup Guide (Supabase $0/month — Singapore Server)
          </summary>
          <ol class="text-sm muted" style="margin:8px 0 10px 18px;display:flex;flex-direction:column;gap:5px">
            <li>Create a free account at <strong>supabase.com</strong> → New Project (pick <strong>Singapore</strong> region for fastest Cambodia latency).</li>
            <li>Click <strong>${t('copySql')}</strong> above, open <strong>SQL Editor</strong> in Supabase, paste, and click <strong>Run</strong> (creates all 6 tables, Realtime broadcasts, and the <code>menu-photos</code> bucket).</li>
            <li>Open <strong>Project Settings → API</strong>, copy your <strong>Project URL</strong> &amp; <strong>Publishable / Anon Key</strong> into the fields above, and click <strong>${t('connectCloud')}</strong>.</li>
          </ol>
          <pre style="max-height:190px;overflow:auto;background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:8px;padding:10px;font-size:11px;font-family:var(--font-mono);margin:0">${escapeHtml(schemaSql)}</pre>
        </details>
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
            <span class="text-xs muted">Offline cache stays in browser even when Cloud Live is on.</span>
            <button type="button" class="btn btn-danger-soft btn-sm" id="btn-reset-demo">${icon('refresh', 14)} ${t('resetDemo')}</button>
          </div>
        </div>
      </div>
    </div>
  `;

  // Cloud Sync actions
  container.querySelector('#btn-copy-sql')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(schemaSql);
      showToast(t('sqlCopied'), 'success');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = schemaSql;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(t('sqlCopied'), 'success');
    }
  });

  container.querySelector('#btn-cloud-connect')?.addEventListener('click', async () => {
    const url = document.getElementById('cloud-url').value.trim();
    const anonKey = document.getElementById('cloud-key').value.trim();
    const publicMenuUrl = document.getElementById('cloud-public-url').value.trim();
    saveCloudConfig({ url, anonKey, publicMenuUrl });
    const res = await cloudSync.connect({ url, anonKey, publicMenuUrl }, { autoPushIfEmpty: true });
    if (res.ok) {
      showToast(
        res.seeded ? 'Connected! Initial menu & tables uploaded to Supabase.' : 'Connected to Supabase Cloud Live!',
        'success'
      );
    } else {
      showToast(res.error || 'Connection failed', 'error');
    }
  });

  container.querySelector('#btn-cloud-push')?.addEventListener('click', async () => {
    const res = await cloudSync.pushFullState(store.state);
    showToast(res.ok ? 'Local data pushed to Supabase!' : res.error || 'Push failed', res.ok ? 'success' : 'error');
  });

  container.querySelector('#btn-cloud-pull')?.addEventListener('click', async () => {
    await cloudSync.pullAll();
    showToast('Pulled latest data from Supabase', 'success');
  });

  container.querySelector('#btn-cloud-disconnect')?.addEventListener('click', async () => {
    await cloudSync.disconnect(true);
    showToast('Switched back to Local Mode', 'warning');
  });

  // Save store settings + public QR URL
  container.querySelector('#btn-save-settings')?.addEventListener('click', () => {
    const publicMenuUrl = document.getElementById('cloud-public-url')?.value.trim() || '';
    saveCloudConfig({ publicMenuUrl });
    cloudSync.config = loadCloudConfig();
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
