// Inventory Management, Low-Stock Alerts, Suppliers & Recipe Deduction Log
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatDateTime, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { openAddIngredientModal, openStockAdjustModal } from '../components/modals.js';

export function renderInventoryView(container) {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const tab = ui.inventoryTab || 'ingredients';

  const lowCount = store.getLowStockCount();
  const totalValue = state.ingredients.reduce((s, i) => s + i.stock * i.unitCost, 0);
  const ingMap = Object.fromEntries(state.ingredients.map((i) => [i.id, i]));
  const supMap = Object.fromEntries(state.suppliers.map((s) => [s.id, s]));

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('inventoryTitle')}</h1>
          <p>${t('inventorySubtitle')}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-ing">${icon('plus', 16)} ${t('addIngredient')}</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">${t('totalSkus')}</span>
          <span class="kpi-value num">${state.ingredients.length}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${t('lowStockAlerts')}</span>
          <span class="kpi-value num" style="color:${lowCount > 0 ? 'var(--danger)' : 'var(--success)'}">${lowCount}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Stock Value</span>
          <span class="kpi-value num">${formatUsd(totalValue)}</span>
        </div>
      </div>

      <div class="pill-tabs" style="margin-bottom:14px">
        <button type="button" class="pill-tab ${tab === 'ingredients' ? 'active' : ''}" data-inv-tab="ingredients">${t('ingredientsTab')}</button>
        <button type="button" class="pill-tab ${tab === 'suppliers' ? 'active' : ''}" data-inv-tab="suppliers">${t('suppliersTab')}</button>
        <button type="button" class="pill-tab ${tab === 'logs' ? 'active' : ''}" data-inv-tab="logs">${t('logsTab')}</button>
      </div>

      ${
        tab === 'ingredients'
          ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>${t('ingredient')}</th>
                    <th>${t('stock')}</th>
                    <th>${t('reorderAt')}</th>
                    <th>${t('unitCost')}</th>
                    <th>${t('status')}</th>
                    <th>${t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.ingredients
                    .slice()
                    .sort((a, b) => (a.stock / Math.max(1, a.reorderAt)) - (b.stock / Math.max(1, b.reorderAt)))
                    .map((ing) => {
                      const ratio = ing.reorderAt > 0 ? ing.stock / (ing.reorderAt * 2) : 1;
                      const pct = Math.min(100, Math.max(4, Math.round(ratio * 100)));
                      const critical = ing.stock < ing.reorderAt * 0.5;
                      const low = ing.stock <= ing.reorderAt;
                      const badgeCls = critical ? 'badge-danger' : low ? 'badge-warning' : 'badge-success';
                      const meterColor = critical ? 'var(--danger)' : low ? 'var(--warning)' : 'var(--success)';
                      const statusText = critical ? t('critical') : low ? t('lowStock') : t('healthy');
                      return `
                        <tr>
                          <td>
                            <div class="fw-600">${escapeHtml(getLocalized(ing.name, lang))}</div>
                            <div class="text-xs subtle">${escapeHtml(supMap[ing.supplierId]?.name || '')}</div>
                          </td>
                          <td>
                            <div class="num fw-700">${ing.stock.toLocaleString()} ${escapeHtml(ing.unit)}</div>
                            <div class="stock-meter"><div style="width:${pct}%;background:${meterColor}"></div></div>
                          </td>
                          <td class="num muted">${ing.reorderAt.toLocaleString()} ${escapeHtml(ing.unit)}</td>
                          <td class="num muted">$${Number(ing.unitCost).toFixed(4)}</td>
                          <td><span class="badge ${badgeCls}"><span class="badge-dot"></span> ${statusText}</span></td>
                          <td>
                            <div style="display:flex;gap:6px">
                              <button type="button" class="btn btn-primary btn-sm" data-restock="${ing.id}">${icon('plus', 13)} ${t('restock')}</button>
                              <button type="button" class="btn btn-secondary btn-sm" data-adjust="${ing.id}">${t('adjust')}</button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          : tab === 'suppliers'
          ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>Supplier</th><th>Contact</th><th>Phone</th><th>Lead Time</th><th>Items</th></tr>
                </thead>
                <tbody>
                  ${state.suppliers
                    .map(
                      (s) => `
                      <tr>
                        <td class="fw-700">${escapeHtml(s.name)}</td>
                        <td>${escapeHtml(s.contact)}</td>
                        <td class="num">${escapeHtml(s.phone)}</td>
                        <td><span class="badge badge-neutral">${escapeHtml(s.leadTime)}</span></td>
                        <td class="muted">${escapeHtml(s.items)}</td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>Time</th><th>${t('ingredient')}</th><th>Change</th><th>Reason</th><th>By</th></tr>
                </thead>
                <tbody>
                  ${state.stockLogs
                    .slice(0, 50)
                    .map((log) => {
                      const ing = ingMap[log.ingredientId];
                      return `
                        <tr>
                          <td class="text-xs muted num">${formatDateTime(log.ts)}</td>
                          <td class="fw-600">${escapeHtml(ing ? getLocalized(ing.name, lang) : log.ingredientId)}</td>
                          <td class="num fw-700" style="color:${log.delta >= 0 ? 'var(--success)' : 'var(--danger)'}">${log.delta >= 0 ? '+' : ''}${log.delta} ${escapeHtml(ing?.unit || '')}</td>
                          <td>${escapeHtml(log.reason)}</td>
                          <td class="muted">${escapeHtml(log.by)}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
      }
    </div>
  `;

  container.querySelector('#btn-add-ing')?.addEventListener('click', openAddIngredientModal);
  container.querySelectorAll('[data-inv-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.inventoryTab = btn.dataset.invTab;
      store.emit();
    });
  });
  container.querySelectorAll('[data-restock]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ing = state.ingredients.find((x) => x.id === btn.dataset.restock);
      if (ing) openStockAdjustModal(ing, 'in');
    });
  });
  container.querySelectorAll('[data-adjust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ing = state.ingredients.find((x) => x.id === btn.dataset.adjust);
      if (ing) openStockAdjustModal(ing, 'adjust');
    });
  });
}
