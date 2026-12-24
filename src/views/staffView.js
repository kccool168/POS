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
import {
  fetchCurrentLocation,
  fetchCurrentNetworkInfo,
  normalizeAttendanceGuard,
  verifyAttendanceConditions,
} from '../utils/attendanceGuard.js';

const ALL_TABS = ['pos', 'orders', 'tables', 'kitchen', 'inventory', 'menu', 'analytics', 'staff', 'settings'];

function formatDuration(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

function downloadTimesheetCsv(records) {
  const header = ['Date', 'Staff Name', 'Role', 'Clock In', 'Clock Out', 'Duration (min)', 'Hours', 'Verified (GPS / Wi-Fi)', 'Note'];
  const rows = records.map((r) => {
    const inDate = new Date(r.clockInAt);
    const outDate = r.clockOutAt ? new Date(r.clockOutAt) : null;
    const mins = r.clockOutAt
      ? r.durationMin || Math.max(1, Math.round((r.clockOutAt - r.clockInAt) / 60000))
      : Math.max(0, Math.round((Date.now() - r.clockInAt) / 60000));
    const verifyText = [r.clockInVerify?.summary ? `In: ${r.clockInVerify.summary}` : '', r.clockOutVerify?.summary ? `Out: ${r.clockOutVerify.summary}` : '']
      .filter(Boolean)
      .join(' | ');
    return [
      inDate.toISOString().slice(0, 10),
      r.staffName || '',
      r.role || '',
      inDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      outDate ? outDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'ON DUTY',
      String(mins),
      (mins / 60).toFixed(2),
      verifyText,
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
  const guardCfg = normalizeAttendanceGuard(state.settings.attendanceGuard);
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

            <!-- Attendance Check-In Guard (GPS Shop Geofence + Store Wi-Fi) -->
            <div class="card card-pad" style="margin-bottom:16px">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <h3 style="display:inline-flex;align-items:center;gap:7px">${icon('lock', 17)} Attendance Location &amp; Store Wi-Fi Guard</h3>
                    <span class="badge ${guardCfg.requireGps ? 'badge-success' : 'badge-neutral'}">
                      GPS ${guardCfg.requireGps ? `≤ ${guardCfg.maxDistanceMeters}m ON` : 'OFF'}
                    </span>
                    <span class="badge ${guardCfg.requireWifi ? 'badge-success' : 'badge-neutral'}">
                      Store Wi-Fi ${guardCfg.requireWifi ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p class="text-xs muted" style="margin-top:3px">
                    Require staff to be physically inside your store (GPS geofence) and connected to your Store Wi-Fi before Clock In / Clock Out. Syncs via Cloud Live.
                  </p>
                </div>
                ${
                  isOwner
                    ? `
                      <div style="display:flex;gap:6px;flex-wrap:wrap">
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-guard-test">${icon('refresh', 13)} Test Check Now</button>
                        <button type="button" class="btn btn-primary btn-sm" id="btn-guard-save">${icon('check', 14)} Save Guard Rules</button>
                      </div>
                    `
                    : ''
                }
              </div>

              ${
                isOwner
                  ? `
                    <div class="form-grid-2" style="gap:14px">
                      <!-- Condition 1: GPS Shop Geofence -->
                      <div style="background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px">
                        <div class="switch-row" style="padding:0">
                          <div>
                            <div class="fw-700 text-sm">1. Require GPS at Store</div>
                            <div class="text-xs muted">Block clock-in if staff is outside store radius</div>
                          </div>
                          <label class="switch">
                            <input id="guard-req-gps" type="checkbox" ${guardCfg.requireGps ? 'checked' : ''} />
                            <span class="switch-slider"></span>
                          </label>
                        </div>

                        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                          <button type="button" class="btn btn-secondary btn-sm" id="btn-capture-gps">📍 Use Current Store Location</button>
                          <span id="guard-gps-hint" class="text-xs muted">
                            ${
                              Number.isFinite(guardCfg.storeLat) && Number.isFinite(guardCfg.storeLng)
                                ? `Saved: ${guardCfg.storeLat.toFixed(6)}, ${guardCfg.storeLng.toFixed(6)}`
                                : 'Stand inside store & tap button'
                            }
                          </span>
                        </div>

                        <div class="form-grid-2" style="gap:8px">
                          <div class="field">
                            <label>Store Latitude</label>
                            <input id="guard-lat" class="input num" type="number" step="any" value="${Number.isFinite(guardCfg.storeLat) ? guardCfg.storeLat : ''}" placeholder="11.556400" />
                          </div>
                          <div class="field">
                            <label>Store Longitude</label>
                            <input id="guard-lng" class="input num" type="number" step="any" value="${Number.isFinite(guardCfg.storeLng) ? guardCfg.storeLng : ''}" placeholder="104.928200" />
                          </div>
                        </div>

                        <div class="form-grid-2" style="gap:8px;align-items:end">
                          <div class="field">
                            <label>Max Distance (meters)</label>
                            <input id="guard-radius" class="input num" type="number" min="5" max="5000" step="5" value="${guardCfg.maxDistanceMeters}" />
                          </div>
                          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;padding-bottom:8px">
                            <input id="guard-acc-margin" type="checkbox" ${guardCfg.allowAccuracyMargin ? 'checked' : ''} />
                            Allow indoor GPS drift margin
                          </label>
                        </div>
                      </div>

                      <!-- Condition 2: Store Wi-Fi -->
                      <div style="background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px">
                        <div class="switch-row" style="padding:0">
                          <div>
                            <div class="fw-700 text-sm">2. Require Store Wi-Fi</div>
                            <div class="text-xs muted">Verify SSID/Router on APK &amp; Windows, Store IP on Web</div>
                          </div>
                          <label class="switch">
                            <input id="guard-req-wifi" type="checkbox" ${guardCfg.requireWifi ? 'checked' : ''} />
                            <span class="switch-slider"></span>
                          </label>
                        </div>

                        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                          <button type="button" class="btn btn-secondary btn-sm" id="btn-capture-wifi">📶 Capture Current Store Wi-Fi</button>
                          <span id="guard-wifi-hint" class="text-xs muted">Connect device to Store Wi-Fi first</span>
                        </div>

                        <div class="field">
                          <label>Allowed Wi-Fi Name(s) / SSID (comma separated)</label>
                          <input id="guard-ssids" class="input" value="${escapeHtml(guardCfg.allowedWifiSsids)}" placeholder="e.g. 7Teen_WiFi, 7Teen_5G" />
                        </div>

                        <div class="form-grid-2" style="gap:8px">
                          <div class="field">
                            <label>Store Public IP (Web PWA)</label>
                            <input id="guard-ips" class="input num" value="${escapeHtml(guardCfg.allowedPublicIps)}" placeholder="Auto-filled on capture" />
                          </div>
                          <div class="field">
                            <label>Router BSSID / MAC (Optional)</label>
                            <input id="guard-bssids" class="input num" value="${escapeHtml(guardCfg.allowedWifiBssids)}" placeholder="aa:bb:cc:dd:ee:ff" />
                          </div>
                        </div>
                      </div>
                    </div>
                    <div id="guard-test-output" class="text-xs" style="margin-top:10px"></div>
                  `
                  : `<div class="text-xs muted">Active rules are managed by Owner. Staff must satisfy enabled checks inside the Clock In / Out screen.</div>`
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
                    <th>Verified</th>
                    <th>Note</th>
                    <th style="text-align:right">${t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    filteredAtt.length === 0
                      ? `<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--text-muted)">${t('noAttendanceLogs')}</td></tr>`
                      : filteredAtt
                          .map((rec) => {
                            const p = store.getPermissions(rec.role);
                            const mins = rec.clockOutAt
                              ? rec.durationMin || Math.max(1, Math.round((rec.clockOutAt - rec.clockInAt) / 60000))
                              : Math.max(0, Math.round((Date.now() - rec.clockInAt) / 60000));
                            const verifyBadges = [
                              rec.clockInVerify?.summary ? `<span class="badge badge-success" style="font-size:10.5px">In: ${escapeHtml(rec.clockInVerify.summary)}</span>` : '',
                              rec.clockOutVerify?.summary ? `<span class="badge badge-primary" style="font-size:10.5px">Out: ${escapeHtml(rec.clockOutVerify.summary)}</span>` : '',
                            ]
                              .filter(Boolean)
                              .join(' ');
                            return `
                              <tr>
                                <td class="fw-700">${escapeHtml(rec.staffName)}</td>
                                <td><span class="badge badge-neutral">${escapeHtml(getLocalized(p.label, lang))}</span></td>
                                <td class="num">${formatDateTime(rec.clockInAt)}</td>
                                <td class="num">${rec.clockOutAt ? formatDateTime(rec.clockOutAt) : `<span class="badge badge-success">${t('onDuty')}</span>`}</td>
                                <td class="num fw-700">${formatDuration(mins)}</td>
                                <td>${verifyBadges || '<span class="text-xs muted">PIN</span>'}</td>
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

  // Owner Attendance Location & Store Wi-Fi Guard handlers
  const readGuardFromDom = () => {
    const latRaw = (document.getElementById('guard-lat')?.value || '').trim();
    const lngRaw = (document.getElementById('guard-lng')?.value || '').trim();
    return normalizeAttendanceGuard({
      requireGps: Boolean(document.getElementById('guard-req-gps')?.checked),
      storeLat: latRaw !== '' ? parseFloat(latRaw) : null,
      storeLng: lngRaw !== '' ? parseFloat(lngRaw) : null,
      maxDistanceMeters: Math.max(5, parseInt(document.getElementById('guard-radius')?.value, 10) || 10),
      allowAccuracyMargin: Boolean(document.getElementById('guard-acc-margin')?.checked),
      requireWifi: Boolean(document.getElementById('guard-req-wifi')?.checked),
      allowedWifiSsids: (document.getElementById('guard-ssids')?.value || '').trim(),
      allowedPublicIps: (document.getElementById('guard-ips')?.value || '').trim(),
      allowedWifiBssids: (document.getElementById('guard-bssids')?.value || '').trim().toLowerCase(),
    });
  };

  container.querySelector('#btn-capture-gps')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-capture-gps');
    const hint = document.getElementById('guard-gps-hint');
    if (btn) btn.disabled = true;
    if (hint) hint.textContent = 'Reading GPS coordinates...';
    const res = await fetchCurrentLocation();
    if (btn) btn.disabled = false;
    if (!res.ok) {
      if (hint) hint.textContent = res.error || 'Could not read GPS';
      return showToast(res.error || 'GPS unavailable', 'error');
    }
    const latEl = document.getElementById('guard-lat');
    const lngEl = document.getElementById('guard-lng');
    if (latEl) latEl.value = res.lat.toFixed(6);
    if (lngEl) lngEl.value = res.lng.toFixed(6);
    if (hint) hint.textContent = `Captured: ${res.lat.toFixed(6)}, ${res.lng.toFixed(6)} (±${res.accuracy}m)`;
    showToast(`Store GPS captured (±${res.accuracy}m)! Tap Save Guard Rules.`, 'success');
  });

  container.querySelector('#btn-capture-wifi')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-capture-wifi');
    const hint = document.getElementById('guard-wifi-hint');
    if (btn) btn.disabled = true;
    if (hint) hint.textContent = 'Detecting Wi-Fi & Store IP...';
    const net = await fetchCurrentNetworkInfo();
    if (btn) btn.disabled = false;

    const ssidEl = document.getElementById('guard-ssids');
    const ipEl = document.getElementById('guard-ips');
    const bssidEl = document.getElementById('guard-bssids');
    const parts = [];

    if (net.ssid && ssidEl) {
      const existing = ssidEl.value
        .split(/[,;\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      if (!existing.some((x) => x.toLowerCase() === net.ssid.toLowerCase())) {
        existing.push(net.ssid);
      }
      ssidEl.value = existing.join(', ');
      parts.push(`SSID: ${net.ssid}`);
    }
    if (net.publicIp && ipEl) {
      const existingIps = ipEl.value
        .split(/[,;\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      if (!existingIps.includes(net.publicIp)) {
        existingIps.push(net.publicIp);
      }
      ipEl.value = existingIps.join(', ');
      parts.push(`Store IP: ${net.publicIp}`);
    }
    if (net.bssid && bssidEl && !bssidEl.value.trim()) {
      bssidEl.value = net.bssid;
      parts.push(`Router: ${net.bssid}`);
    }

    if (parts.length === 0) {
      if (hint) hint.textContent = 'Could not auto-detect Wi-Fi. Type SSID manually or check internet.';
      showToast('Could not auto-detect Wi-Fi/IP. Make sure Wi-Fi is connected.', 'warning');
    } else {
      if (hint) hint.textContent = `Detected ${parts.join(' · ')}`;
      showToast(`Captured Store Wi-Fi (${parts.join(', ')})! Tap Save Guard Rules.`, 'success');
    }
  });

  container.querySelector('#btn-guard-test')?.addEventListener('click', async () => {
    const out = document.getElementById('guard-test-output');
    const btn = document.getElementById('btn-guard-test');
    const draft = readGuardFromDom();
    if (!draft.requireGps && !draft.requireWifi) {
      if (out) {
        out.innerHTML = `<div style="padding:8px 10px;border-radius:8px;background:var(--warning-soft);color:var(--warning);font-weight:600">Enable GPS or Store Wi-Fi toggle above first, then tap Test Check Now.</div>`;
      }
      return;
    }
    if (btn) btn.disabled = true;
    if (out) out.innerHTML = `<div class="muted">Running live GPS &amp; Wi-Fi check...</div>`;
    const res = await verifyAttendanceConditions(draft);
    if (btn) btn.disabled = false;
    if (out) {
      out.innerHTML = `
        <div style="padding:9px 12px;border-radius:10px;background:${res.ok ? 'var(--success-soft)' : 'var(--danger-soft)'};border:1px solid ${res.ok ? '#86efac' : '#fca5a5'};color:${res.ok ? 'var(--success)' : 'var(--danger)'};font-weight:600;display:flex;flex-direction:column;gap:4px">
          <div>${res.ok ? '✅ ALL CHECKS PASSED — Staff can Clock In / Out!' : '❌ BLOCKED — Staff cannot Clock In / Out with current location/Wi-Fi:'}</div>
          ${draft.requireGps ? `<div>${res.gps.ok ? '✅' : '❌'} GPS: ${escapeHtml(res.gps.label)}</div>` : ''}
          ${draft.requireWifi ? `<div>${res.wifi.ok ? '✅' : '❌'} Wi-Fi: ${escapeHtml(res.wifi.label)}</div>` : ''}
        </div>
      `;
    }
  });

  container.querySelector('#btn-guard-save')?.addEventListener('click', () => {
    const draft = readGuardFromDom();
    if (draft.requireGps && (!Number.isFinite(draft.storeLat) || !Number.isFinite(draft.storeLng))) {
      return showToast('Capture or enter Store Latitude & Longitude before turning on GPS check.', 'warning');
    }
    if (draft.requireWifi && !draft.allowedWifiSsids && !draft.allowedPublicIps && !draft.allowedWifiBssids) {
      return showToast('Capture or enter your Store Wi-Fi name (SSID) or Public IP before turning on Wi-Fi check.', 'warning');
    }
    store.updateAttendanceGuard(draft);
    showToast('Attendance Location & Store Wi-Fi rules saved & synced!', 'success');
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
