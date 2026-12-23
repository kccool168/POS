// Staff Roles, Permissions Matrix & Shift Cash Handover View
import { store } from '../data/store.js';
import { ROLE_PERMISSIONS } from '../data/seed.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatKhr, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { openStaffSwitchModal } from '../components/modals.js';

export function renderStaffView(container) {
  const { state } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;
  const active = store.getActiveStaff();

  // Today's shift cash calculations
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayPaid = state.orders.filter(
    (o) => o.status !== 'voided' && o.paymentStatus === 'paid' && (o.paidAt || o.createdAt) >= todayStart.getTime()
  );

  let cashUsd = 0;
  let cashKhr = 0;
  let khqrSum = 0;
  let cardSum = 0;
  todayPaid.forEach((o) => {
    if (o.paymentMethod === 'cash') {
      if (o.tenderedKhr > 0 && o.tenderedUsd === 0) {
        cashKhr += Math.round(o.total * rate / 100) * 100;
      } else {
        cashUsd += o.total;
      }
    } else if (o.paymentMethod === 'khqr' || o.paymentMethod === 'aba') {
      khqrSum += o.total;
    } else if (o.paymentMethod === 'card') {
      cardSum += o.total;
    }
  });

  const floatUsd = Number(state.settings.openingFloatUsd) || 0;
  const floatKhr = Number(state.settings.openingFloatKhr) || 0;

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('staffTitle')}</h1>
          <p>${t('staffSubtitle')}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-switch-staff">${icon('lock', 15)} ${t('switchStaff')}</button>
      </div>

      <div class="staff-grid">
        ${state.staff
          .map((s) => {
            const p = ROLE_PERMISSIONS[s.role] || ROLE_PERMISSIONS.cashier;
            const isActive = s.id === active.id;
            const initials = s.name.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
            return `
              <div class="staff-card ${isActive ? 'active' : ''}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
                  <div class="staff-card-avatar" style="background:${p.color}">${initials}</div>
                  ${isActive ? `<span class="badge badge-primary">${t('activeNow')}</span>` : `<span class="badge badge-neutral">PIN: ${s.pin}</span>`}
                </div>
                <div>
                  <div class="fw-700" style="font-size:15px">${escapeHtml(s.name)}</div>
                  <div class="text-sm muted">${escapeHtml(getLocalized(p.label, lang))}</div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:4px">
                  ${p.tabs.map((tb) => `<span class="badge badge-neutral" style="font-size:10.5px">${t('nav_' + tb)}</span>`).join('')}
                </div>
                ${
                  !isActive
                    ? `<button type="button" class="btn btn-secondary btn-sm" data-switch-to="${s.id}" style="margin-top:auto">${icon('lock', 13)} ${t('switchStaff')}</button>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="charts-grid" style="grid-template-columns:1fr 1.2fr">
        <div class="card card-pad">
          <h3 style="margin-bottom:12px">${t('shiftSummary')}</h3>
          <div class="totals-list" style="gap:9px;font-size:13px">
            <div class="totals-row"><span>${t('openingFloat')}</span><span class="num fw-600">${formatUsd(floatUsd)} + ${formatKhr(floatKhr)}</span></div>
            <div class="totals-row"><span>${t('cashSalesUsd')}</span><span class="num fw-600">${formatUsd(cashUsd)}</span></div>
            <div class="totals-row"><span>${t('cashSalesKhr')}</span><span class="num fw-600">${formatKhr(cashKhr)}</span></div>
            <div class="totals-row"><span>${t('khqrSales')}</span><span class="num fw-600">${formatUsd(khqrSum)}</span></div>
            <div class="totals-row"><span>${t('cardSales')}</span><span class="num fw-600">${formatUsd(cardSum)}</span></div>
            <div class="totals-row grand" style="font-size:15.5px">
              <span>${t('expectedDrawer')}</span>
              <span class="num">${formatUsd(floatUsd + cashUsd)} + ${formatKhr(floatKhr + cashKhr)}</span>
            </div>
          </div>
        </div>

        <div class="card card-pad">
          <h3 style="margin-bottom:12px">Role Permissions Matrix</h3>
          <div class="table-wrap" style="border:0">
            <table class="data-table">
              <thead>
                <tr><th>Role</th><th>POS</th><th>Kitchen</th><th>Inventory</th><th>Reports</th><th>Void</th></tr>
              </thead>
              <tbody>
                ${Object.entries(ROLE_PERMISSIONS)
                  .map(
                    ([, p]) => `
                    <tr>
                      <td class="fw-600">${escapeHtml(getLocalized(p.label, lang))}</td>
                      <td>${p.tabs.includes('pos') ? '✓' : '—'}</td>
                      <td>${p.tabs.includes('kitchen') ? '✓' : '—'}</td>
                      <td>${p.canManageInventory ? '✓' : '—'}</td>
                      <td>${p.tabs.includes('analytics') ? '✓' : '—'}</td>
                      <td>${p.canVoid ? '✓' : '—'}</td>
                    </tr>
                  `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-switch-staff')?.addEventListener('click', () => openStaffSwitchModal());
  container.querySelectorAll('[data-switch-to]').forEach((btn) => {
    btn.addEventListener('click', () => openStaffSwitchModal(btn.dataset.switchTo));
  });
}
