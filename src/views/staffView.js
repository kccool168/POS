// Owner Staff Management, PIN Attendance / Timesheet & Editable Role Permissions Matrix
import { store } from '../data/store.js';
import { ROLE_PERMISSIONS } from '../data/seed.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatDateTime, formatKhr, formatTime, formatUsd, getLocalized } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import {
  openClockInOutModal,
  openCloseShiftModal,
  openOpenShiftModal,
  openStaffEditorModal,
  openStaffSwitchModal,
  openZReportModal,
  showToast,
} from '../components/modals.js';

const ALL_TABS = ['pos', 'orders', 'tables', 'kitchen', 'inventory', 'menu', 'analytics', 'staff', 'settings'];

function formatDuration(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

function downloadTimesheetCsv(records) {
  const header = ['Date', 'Staff Name', 'Role', 'Clock In', 'Clock Out', 'Duration (min)', 'Hours', 'Note'];
  const rows = records.map((r) => {
    const inDate = new Date(r.clockInAt);
    const outDate = r.clockOutAt ? new Date(r.clockOutAt) : null;
    const mins = r.clockOutAt
      ? r.durationMin || Math.max(1, Math.round((r.clockOutAt - r.clockInAt) / 60000))
      : Math.max(0, Math.round((Date.now() - r.clockInAt) / 60000));
    return [
      inDate.toISOString().slice(0, 10),
      r.staffName || '',
      r.role || '',
      inDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      outDate ? outDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'ON DUTY',
      String(mins),
      (mins / 60).toFixed(2),
      r.note || '',
    ]
      .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
      .join(',');
  });
  const csv = [header.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `7TeenPOS-Attendance-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function renderStaffView(container) {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const rate = Number(state.settings.exchangeRate) || 4100;
  const active = store.getActiveStaff();
  const isOwner = store.isOwner();
  const activeTab = ui.staffTab || 'team';
  const attRange = ui.attendanceRange || 'today';

  const attendance = Array.isArray(state.attendance) ? state.attendance : [];
  const onDutyList = attendance.filter((a) => !a.clockOutAt);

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
        cashKhr += Math.round((o.total * rate) / 100) * 100;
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

  // Attendance filtering for selected range
  const cutoffTs =
    attRange === 'today'
      ? todayStart.getTime()
      : attRange === '7d'
      ? Date.now() - 7 * 86400 * 1000
      : Date.now() - 30 * 86400 * 1000;
  const filteredAtt = attendance.filter((a) => (a.clockInAt || 0) >= cutoffTs);

  // Per-staff payroll hours summary
  const summaryMap = new Map();
  state.staff.forEach((st) => {
    summaryMap.set(st.id, { staffId: st.id, name: st.name, role: st.role, shifts: 0, totalMin: 0, onDuty: false });
  });
  filteredAtt.forEach((rec) => {
    const cur = summaryMap.get(rec.staffId) || {
      staffId: rec.staffId,
      name: rec.staffName || 'Staff',
      role: rec.role || 'cashier',
      shifts: 0,
      totalMin: 0,
      onDuty: false,
    };
    cur.shifts += 1;
    const mins = rec.clockOutAt
      ? rec.durationMin || Math.max(1, Math.round((rec.clockOutAt - rec.clockInAt) / 60000))
      : Math.max(0, Math.round((Date.now() - rec.clockInAt) / 60000));
    cur.totalMin += mins;
    if (!rec.clockOutAt) cur.onDuty = true;
    summaryMap.set(rec.staffId, cur);
  });
  const staffSummary = Array.from(summaryMap.values());

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('staffTitle')}</h1>
          <p>${t('staffSubtitle')}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-success" id="btn-clock-inout">${icon('clock', 15)} ${t('clockInOut')}</button>
          <button type="button" class="btn btn-secondary" id="btn-switch-staff">${icon('lock', 15)} ${t('switchStaff')}</button>
          ${
            isOwner
              ? `<button type="button" class="btn btn-primary" id="btn-add-staff">${icon('plus', 15)} ${t('addStaff')}</button>`
              : ''
          }
        </div>
      </div>

      <div class="pill-tabs" style="margin-bottom:16px">
        <button type="button" class="pill-tab ${activeTab === 'team' ? 'active' : ''}" data-staff-tab="team">
          ${t('staffTabTeam')} (${state.staff.length})
        </button>
        <button type="button" class="pill-tab ${activeTab === 'attendance' ? 'active' : ''}" data-staff-tab="attendance">
          ${t('staffTabAttendance')} ${onDutyList.length ? `· ${onDutyList.length} ${t('onDuty')}` : ''}
        </button>
        <button type="button" class="pill-tab ${activeTab === 'roles' ? 'active' : ''}" data-staff-tab="roles">
          ${t('staffTabRoles')}
        </button>
      </div>

      ${
        activeTab === 'team'
          ? `
            <div class="staff-grid">
              ${state.staff
                .map((s) => {
                  const p = store.getPermissions(s.role);
                  const isActive = s.id === active.id;
                  const openShift = store.getOpenAttendance(s.id);
                  const initials = s.name
                    .split(' ')
                    .map((x) => x[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  return `
                    <div class="staff-card ${isActive ? 'active' : ''}">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                        <div class="staff-card-avatar" style="background:${p.color}">${initials}</div>
                        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                          ${
                            isActive
                              ? `<span class="badge badge-primary">${t('activeNow')}</span>`
                              : `<span class="badge badge-neutral">PIN: ••••</span>`
                          }
                          ${
                            openShift
                              ? `<span class="badge badge-success"><span class="badge-dot"></span> ${t('onDuty')} · ${formatTime(openShift.clockInAt)}</span>`
                              : `<span class="badge badge-neutral" style="opacity:0.75">${t('offDuty')}</span>`
                          }
                        </div>
                      </div>
                      <div>
                        <div class="fw-700" style="font-size:15px">${escapeHtml(s.name)}</div>
                        <div class="text-sm muted">${escapeHtml(getLocalized(p.label, lang))}${s.phone ? ` · ${escapeHtml(s.phone)}` : ''}</div>
                      </div>
                      <div style="display:flex;flex-wrap:wrap;gap:4px">
                        ${p.tabs.filter((tb) => store.hasFeature(tb)).map((tb) => `<span class="badge badge-neutral" style="font-size:10.5px">${t('nav_' + tb)}</span>`).join('')}
                      </div>
                      <div style="display:flex;gap:6px;margin-top:auto;padding-top:4px">
                        ${
                          !isActive
                            ? `<button type="button" class="btn btn-secondary btn-sm" style="flex:1" data-switch-to="${s.id}">${icon('lock', 13)} ${t('switchStaff')}</button>`
                            : ''
                        }
                        ${
                          isOwner
                            ? `<button type="button" class="btn btn-ghost btn-sm" data-edit-staff="${s.id}" style="${isActive ? 'flex:1' : ''}">${icon('edit', 13)} ${t('edit')}</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            ${
              store.hasFeature('shiftZReport')
                ? (() => {
                    const activeShift = state.activeShift;
                    const sm = store.getShiftLiveMetrics(activeShift);
                    const history = state.shiftHistory || [];
                    return `
                      <div class="charts-grid" style="grid-template-columns:1fr 1.25fr">
                        <div class="card card-pad">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap">
                            <div>
                              <h3>${t('shiftSummary')}</h3>
                              <div class="text-xs muted" style="margin-top:2px">
                                ${
                                  activeShift
                                    ? `<span style="color:var(--success);font-weight:700">● Shift Open</span> since ${formatTime(activeShift.openedAt)} by ${escapeHtml(activeShift.openedBy)}`
                                    : 'No active shift opened yet (showing today totals)'
                                }
                              </div>
                            </div>
                            <div style="display:flex;gap:6px">
                              ${
                                !activeShift
                                  ? `<button type="button" class="btn btn-primary btn-sm" id="btn-open-shift">${icon('check', 14)} ${t('openShift')}</button>`
                                  : ''
                              }
                              <button type="button" class="btn ${activeShift ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btn-close-shift">
                                ${icon('printer', 14)} ${t('closeShift')}
                              </button>
                            </div>
                          </div>
                          <div class="totals-list" style="gap:8px;font-size:13px">
                            <div class="totals-row"><span>${t('openingFloat')}</span><span class="num fw-600">${formatUsd(sm.openingFloatUsd)} + ${formatKhr(sm.openingFloatKhr)}</span></div>
                            <div class="totals-row"><span>${t('cashSalesUsd')}</span><span class="num fw-600">${formatUsd(sm.cashSalesUsd)}</span></div>
                            <div class="totals-row"><span>${t('cashSalesKhr')}</span><span class="num fw-600">${formatKhr(sm.cashSalesKhr)}</span></div>
                            <div class="totals-row"><span>${t('khqrSales')}</span><span class="num fw-600">${formatUsd(sm.khqrSalesUsd)}</span></div>
                            <div class="totals-row"><span>${t('cardSales')}</span><span class="num fw-600">${formatUsd(sm.cardSalesUsd)}</span></div>
                            <div class="totals-row grand" style="font-size:15.5px">
                              <span>${t('expectedDrawer')}</span>
                              <span class="num">${formatUsd(sm.expectedUsd)} + ${formatKhr(sm.expectedKhr)}</span>
                            </div>
                          </div>
                        </div>

                        <div class="card card-pad">
                          <h3 style="margin-bottom:12px">${t('zReportHistory')} (${history.length})</h3>
                          ${
                            history.length === 0
                              ? `<div class="text-sm muted" style="padding:18px 0">Close a shift to generate and print your first 80mm Z-Report.</div>`
                              : `<div class="table-wrap" style="border:0">
                                   <table class="data-table">
                                     <thead>
                                       <tr>
                                         <th>Closed</th>
                                         <th>Staff</th>
                                         <th style="text-align:right">Sales</th>
                                         <th style="text-align:right">Variance</th>
                                         <th style="text-align:right">Z-Report</th>
                                       </tr>
                                     </thead>
                                     <tbody>
                                       ${history
                                         .slice(0, 8)
                                         .map((sh) => {
                                           const isShort = sh.diffUsd < -0.01 || sh.diffKhr < -100;
                                           const balanced = Math.abs(sh.diffUsd) < 0.01 && Math.abs(sh.diffKhr) < 100;
                                           return `
                                             <tr>
                                               <td class="text-xs num">${formatDateTime(sh.closedAt)}</td>
                                               <td class="text-xs fw-600">${escapeHtml(sh.closedBy)}</td>
                                               <td class="num fw-700" style="text-align:right">${formatUsd(sh.totalSalesUsd)}</td>
                                               <td style="text-align:right">
                                                 <span class="badge ${balanced ? 'badge-success' : isShort ? 'badge-danger' : 'badge-warning'} num">
                                                   ${balanced ? 'OK' : `${sh.diffUsd >= 0 ? '+' : ''}${formatUsd(sh.diffUsd)}`}
                                                 </span>
                                               </td>
                                               <td style="text-align:right">
                                                 <button type="button" class="btn btn-secondary btn-sm" data-view-zreport="${sh.id}">${icon('printer', 13)} Print</button>
                                               </td>
                                             </tr>
                                           `;
                                         })
                                         .join('')}
                                     </tbody>
                                   </table>
                                 </div>`
                          }
                        </div>
                      </div>
                    `;
                  })()
                : ''
            }
          `
          : activeTab === 'attendance'
          ? `
            <!-- Live On-Duty Banner -->
            <div class="card card-pad" style="margin-bottom:16px">
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">
                <div>
                  <h3 style="display:inline-flex;align-items:center;gap:7px">${icon('clock', 18)} ${t('currentlyOnDuty')} (${onDutyList.length})</h3>
                  <p class="text-xs muted" style="margin-top:3px">Staff enter their personal PIN to Clock In at shift start and Clock Out when leaving.</p>
                </div>
                <button type="button" class="btn btn-success" id="btn-clock-inout-2">${icon('clock', 15)} ${t('clockInOut')}</button>
              </div>
              ${
                onDutyList.length === 0
                  ? `<div class="text-sm muted" style="padding:10px 0">${t('noStaffOnDuty')}</div>`
                  : `<div style="display:flex;flex-wrap:wrap;gap:10px">
                      ${onDutyList
                        .map((rec) => {
                          const elapsedMin = Math.max(0, Math.round((Date.now() - rec.clockInAt) / 60000));
                          return `
                            <div style="display:flex;align-items:center;gap:10px;background:var(--success-soft);border:1px solid #b7e4c7;border-radius:12px;padding:8px 12px">
                              <div>
                                <div class="fw-700" style="color:var(--success)">${escapeHtml(rec.staffName)}</div>
                                <div class="text-xs muted num">In ${formatTime(rec.clockInAt)} · ${formatDuration(elapsedMin)}</div>
                              </div>
                              ${
                                isOwner
                                  ? `<button type="button" class="btn btn-secondary btn-sm" data-force-out="${rec.id}">${t('forceClockOut')}</button>`
                                  : ''
                              }
                            </div>
                          `;
                        })
                        .join('')}
                    </div>`
              }
            </div>

            <!-- Hours Summary + Filter Bar -->
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">
              <div class="pill-tabs" style="padding-bottom:0">
                ${[
                  ['today', t('today')],
                  ['7d', t('last7Days')],
                  ['30d', t('last30Days')],
                ]
                  .map(
                    ([id, lbl]) => `<button type="button" class="pill-tab ${attRange === id ? 'active' : ''}" data-att-range="${id}">${lbl}</button>`
                  )
                  .join('')}
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-export-att-csv" ${filteredAtt.length === 0 ? 'disabled' : ''}>
                ${icon('download', 14)} ${t('exportTimesheet')}
              </button>
            </div>

            <div class="kpi-grid" style="margin-bottom:16px">
              ${staffSummary
                .map((row) => {
                  const p = store.getPermissions(row.role);
                  return `
                    <div class="kpi-card">
                      <div class="kpi-label" style="display:flex;justify-content:space-between;gap:6px">
                        <span>${escapeHtml(row.name)}</span>
                        ${row.onDuty ? `<span style="color:var(--success);font-weight:800">● ON</span>` : ''}
                      </div>
                      <div class="kpi-value num">${formatDuration(row.totalMin)}</div>
                      <div class="kpi-sub">${escapeHtml(getLocalized(p.label, lang))} · ${row.shifts} shift(s) · ${(row.totalMin / 60).toFixed(1)}h</div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <!-- Attendance History Table -->
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>${t('nav_staff')}</th>
                    <th>${t('staffRoleLabel')}</th>
                    <th>${t('clockInCol')}</th>
                    <th>${t('clockOutCol')}</th>
                    <th>${t('durationCol')}</th>
                    <th>Note</th>
                    <th style="text-align:right">${t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    filteredAtt.length === 0
                      ? `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted)">${t('noAttendanceLogs')}</td></tr>`
                      : filteredAtt
                          .map((rec) => {
                            const p = store.getPermissions(rec.role);
                            const mins = rec.clockOutAt
                              ? rec.durationMin || Math.max(1, Math.round((rec.clockOutAt - rec.clockInAt) / 60000))
                              : Math.max(0, Math.round((Date.now() - rec.clockInAt) / 60000));
                            return `
                              <tr>
                                <td class="fw-700">${escapeHtml(rec.staffName)}</td>
                                <td><span class="badge badge-neutral">${escapeHtml(getLocalized(p.label, lang))}</span></td>
                                <td class="num">${formatDateTime(rec.clockInAt)}</td>
                                <td class="num">${rec.clockOutAt ? formatDateTime(rec.clockOutAt) : `<span class="badge badge-success">${t('onDuty')}</span>`}</td>
                                <td class="num fw-700">${formatDuration(mins)}</td>
                                <td class="text-xs muted">${escapeHtml(rec.note || '—')}</td>
                                <td style="text-align:right">
                                  ${
                                    !rec.clockOutAt && isOwner
                                      ? `<button type="button" class="btn btn-secondary btn-sm" data-force-out="${rec.id}">${t('forceClockOut')}</button>`
                                      : '—'
                                  }
                                </td>
                              </tr>
                            `;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          `
          : `
            <!-- Editable Role Permissions Matrix -->
            <div class="card card-pad">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
                <div>
                  <h3>${t('roleMatrixTitle')}</h3>
                  <p class="text-xs muted" style="margin-top:3px">
                    ${
                      isOwner
                        ? 'As Owner, check or uncheck any menu or action below. Unchecked menus are completely hidden from that role\'s sidebar and sync via Cloud Live.'
                        : 'Switch to an Owner account to modify role permissions.'
                    }
                  </p>
                </div>
                ${
                  isOwner
                    ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-reset-roles">${icon('refresh', 13)} Reset Defaults</button>`
                    : ''
                }
              </div>

              ${(() => {
                const enabledTabs = ALL_TABS.filter((tb) => store.hasFeature(tb));
                return `
                  <div class="table-wrap" style="margin-bottom:16px">
                    <table class="data-table">
                      <thead>
                        <tr>
                          <th>${t('staffRoleLabel')}</th>
                          ${enabledTabs.map((tb) => `<th style="text-align:center">${t('nav_' + tb)}</th>`).join('')}
                        </tr>
                      </thead>
                      <tbody>
                        ${Object.keys(ROLE_PERMISSIONS)
                          .map((roleId) => {
                            const p = store.getPermissions(roleId);
                            const locked = roleId === 'owner' || !isOwner;
                            return `
                              <tr>
                                <td class="fw-700">
                                  <span style="display:inline-flex;align-items:center;gap:7px">
                                    <span style="width:10px;height:10px;border-radius:50%;background:${p.color}"></span>
                                    ${escapeHtml(getLocalized(p.label, lang))}
                                  </span>
                                </td>
                                ${enabledTabs.map(
                                  (tb) => `
                                    <td style="text-align:center">
                                      <input type="checkbox" data-role-perm="${roleId}" data-perm-key="tab:${tb}" ${p.tabs.includes(tb) ? 'checked' : ''} ${locked ? 'disabled' : ''} style="width:17px;height:17px;accent-color:var(--primary);cursor:${locked ? 'not-allowed' : 'pointer'}" />
                                    </td>
                                  `
                                ).join('')}
                              </tr>
                            `;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                `;
              })()}

              <h4 style="margin-bottom:10px">Action Permissions</h4>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>${t('staffRoleLabel')}</th>
                      <th style="text-align:center">${t('voidOrder')}</th>
                      <th style="text-align:center">${t('discount')}</th>
                      <th style="text-align:center">Manage Inventory</th>
                      <th style="text-align:center">Manage Menu</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${Object.keys(ROLE_PERMISSIONS)
                      .map((roleId) => {
                        const p = store.getPermissions(roleId);
                        const locked = roleId === 'owner' || !isOwner;
                        return `
                          <tr>
                            <td class="fw-700">${escapeHtml(getLocalized(p.label, lang))}</td>
                            ${['canVoid', 'canDiscount', 'canManageInventory', 'canManageMenu']
                              .map(
                                (key) => `
                                  <td style="text-align:center">
                                    <input type="checkbox" data-role-perm="${roleId}" data-perm-key="${key}" ${p[key] ? 'checked' : ''} ${locked ? 'disabled' : ''} style="width:17px;height:17px;accent-color:var(--primary);cursor:${locked ? 'not-allowed' : 'pointer'}" />
                                  </td>
                                `
                              )
                              .join('')}
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `
      }
    </div>
  `;

  // Bind events
  container.querySelector('#btn-clock-inout')?.addEventListener('click', () => openClockInOutModal());
  container.querySelector('#btn-clock-inout-2')?.addEventListener('click', () => openClockInOutModal());
  container.querySelector('#btn-switch-staff')?.addEventListener('click', () => openStaffSwitchModal());
  container.querySelector('#btn-add-staff')?.addEventListener('click', () => openStaffEditorModal(null));
  container.querySelector('#btn-open-shift')?.addEventListener('click', () => openOpenShiftModal());
  container.querySelector('#btn-close-shift')?.addEventListener('click', () => openCloseShiftModal());
  container.querySelectorAll('[data-view-zreport]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sh = (state.shiftHistory || []).find((x) => x.id === btn.dataset.viewZreport);
      if (sh) openZReportModal(sh);
    });
  });

  container.querySelectorAll('[data-staff-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.staffTab = btn.dataset.staffTab;
      renderStaffView(container);
    });
  });

  container.querySelectorAll('[data-att-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.attendanceRange = btn.dataset.attRange;
      renderStaffView(container);
    });
  });

  container.querySelectorAll('[data-switch-to]').forEach((btn) => {
    btn.addEventListener('click', () => openStaffSwitchModal(btn.dataset.switchTo));
  });

  container.querySelectorAll('[data-edit-staff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = state.staff.find((s) => s.id === btn.dataset.editStaff);
      if (target) openStaffEditorModal(target);
    });
  });

  container.querySelectorAll('[data-force-out]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (store.ownerForceClockOut(btn.dataset.forceOut)) {
        showToast('Shift closed by Owner', 'success');
      }
    });
  });

  container.querySelector('#btn-export-att-csv')?.addEventListener('click', () => {
    downloadTimesheetCsv(filteredAtt);
    showToast('Timesheet CSV downloaded', 'success');
  });

  container.querySelectorAll('[data-role-perm]').forEach((chk) => {
    chk.addEventListener('change', () => {
      store.updateRolePermission(chk.dataset.rolePerm, chk.dataset.permKey, chk.checked);
      showToast('Role permissions updated', 'success');
    });
  });

  container.querySelector('#btn-reset-roles')?.addEventListener('click', () => {
    store.resetRolePermissions();
    showToast('Default role permissions restored', 'success');
  });
}
