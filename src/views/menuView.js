// Menu Catalog Manager (with custom photo upload support for user's own images)
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatKhr, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { openMenuItemModal, showToast } from '../components/modals.js';

export function renderMenuView(container) {
  const { state } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;
  const catMap = Object.fromEntries(state.categories.map((c) => [c.id, c]));
  const ingMap = Object.fromEntries(state.ingredients.map((i) => [i.id, i]));

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('menuTitle')}</h1>
          <p>${t('menuSubtitle')}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-menu">${icon('plus', 16)} ${t('addItem')}</button>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>${t('category')}</th>
              <th>${t('station')}</th>
              <th>${t('priceUsd')}</th>
              <th>Recipe Links</th>
              <th>${t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            ${state.menu
              .map((item) => {
                const cat = catMap[item.categoryId] || { icon: 'bowl', tone: 'tone-mains', name: { en: '' } };
                const recipeSummary = (item.recipe || [])
                  .map((r) => `${ingMap[r.ingredientId]?.name?.en?.split(' ')[0] || r.ingredientId} (${r.qty})`)
                  .join(', ');
                return `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:11px">
                        <div class="menu-row-thumb ${item.image ? '' : cat.tone}">
                          ${item.image ? `<img src="${escapeHtml(item.image)}" alt="" />` : icon(cat.icon, 20)}
                        </div>
                        <div>
                          <div class="fw-700">${escapeHtml(getLocalized(item.name, lang))}</div>
                          <div class="text-xs subtle">${escapeHtml(item.code)} ${item.image ? '· Photo' : '· Tap Edit to upload photo'}</div>
                        </div>
                      </div>
                    </td>
                    <td><span class="badge badge-neutral">${escapeHtml(getLocalized(cat.name, lang))}</span></td>
                    <td><span class="badge ${item.station === 'bar' ? 'badge-info' : 'badge-warning'}">${item.station === 'bar' ? t('barStation') : t('kitchenStation')}</span></td>
                    <td>
                      <div class="num fw-700">${formatUsd(item.price)}</div>
                      <div class="text-xs subtle num">${formatKhr(item.price, rate)}</div>
                    </td>
                    <td class="text-xs muted" style="max-width:240px">${escapeHtml(recipeSummary || '—')}</td>
                    <td>
                      <div style="display:flex;gap:6px">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-item="${item.id}">${icon('edit', 13)} ${t('edit')}</button>
                        <button type="button" class="btn btn-danger-soft btn-icon" data-del-item="${item.id}" aria-label="${t('delete')}">${icon('trash', 14)}</button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btn-add-menu')?.addEventListener('click', () => openMenuItemModal(null));
  container.querySelectorAll('[data-edit-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = state.menu.find((m) => m.id === btn.dataset.editItem);
      if (item) openMenuItemModal(item);
    });
  });
  container.querySelectorAll('[data-del-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this menu item?')) {
        store.deleteMenuItem(btn.dataset.delItem);
        showToast('Item deleted', 'warning');
      }
    });
  });
}
