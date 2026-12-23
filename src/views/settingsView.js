// Store Settings, Native Thermal Printer Setup, Supabase Free Cloud Sync, Currency & Tax
import { store } from '../data/store.js';
import { createTranslator } from '../data/i18n.js';
import { escapeHtml, formatTime } from '../utils/format.js';
import { icon } from '../utils/icons.js';
import { showToast } from '../components/modals.js';
import { cloudSync, loadCloudConfig, saveCloudConfig, schemaSql } from '../data/supabaseSync.js';
import {
  isDesktopElectron,
  isNativeAndroid,
  kickCashDrawer,
  listConnectedUsbPrinters,
  listDesktopPrinters,
  listPairedBluetoothPrinters,
  loadPrinterConfig,
  printViaConfiguredPrinter,
  savePrinterConfig,
} from '../utils/printer.js';
import { APP_VERSION, applyUpdate, checkForUpdates } from '../utils/updater.js';

let cachedBtDevices = [];
let cachedUsbDevices = [];
let cachedWinPrinters = [];
let updateState = {
  checking: false,
  downloading: false,
  progress: 0,
  result: null,
};

export function renderSettingsView(container) {
  const { state, ui } = store;
  const lang = state.lang;
  const t = createTranslator(lang);
  const s = state.settings;
  const cloudCfg = loadCloudConfig();
  const cloudState = ui.cloud || cloudSync.getInfo();
  const isConnected = cloudState.status === 'connected';
  const isConnecting = cloudState.status === 'connecting';
  const pCfg = loadPrinterConfig();
  const nativeAndroid = isNativeAndroid();
  const desktopWin = isDesktopElectron();

  const statusBadge =
    cloudState.status === 'connected'
      ? `<span class="badge badge-success"><span class="badge-dot"></span> ${t('cloudLive')}${cloudState.lastSyncAt ? ` · ${formatTime(cloudState.lastSyncAt)}` : ''}</span>`
      : cloudState.status === 'connecting'
      ? `<span class="badge badge-warning"><span class="badge-dot"></span> ${t('cloudConnecting')}</span>`
      : cloudState.status === 'error'
      ? `<span class="badge badge-danger"><span class="badge-dot"></span> ${t('cloudError')}</span>`
      : `<span class="badge badge-neutral"><span class="badge-dot"></span> ${t('cloudLocal')}</span>`;

  const printerBadge =
    pCfg.mode === 'desktop-silent'
      ? `<span class="badge badge-success">Windows Silent · ${pCfg.paperWidth}mm</span>`
      : pCfg.mode === 'usb'
      ? `<span class="badge badge-success">USB-C / OTG · ${pCfg.paperWidth}mm</span>`
      : pCfg.mode === 'bluetooth'
      ? `<span class="badge badge-primary">Bluetooth · ${pCfg.paperWidth}mm</span>`
      : pCfg.mode === 'tcp'
      ? `<span class="badge badge-info">LAN/Wi-Fi · ${pCfg.paperWidth}mm</span>`
      : `<span class="badge badge-neutral">Browser · ${pCfg.paperWidth}mm</span>`;

  container.innerHTML = `
    <div class="view-scroll">
      <div class="section-header">
        <div>
          <h1>${t('settingsTitle')}</h1>
          <p>${t('settingsSubtitle')}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-save-settings">${icon('check', 16)} ${t('save')}</button>
      </div>

      <!-- Software Update Card (Direct In-App Update) -->
      <div class="card card-pad" style="margin-bottom:16px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h3 style="display:inline-flex;align-items:center;gap:7px">${icon('download', 18)} ${t('updateTitle')}</h3>
              <span class="badge badge-neutral num">v${escapeHtml(updateState.result?.currentVersion || APP_VERSION)}</span>
              ${
                updateState.result?.ok
                  ? updateState.result.hasUpdate
                    ? `<span class="badge badge-warning"><span class="badge-dot"></span> ${t('updateAvailable')}: v${escapeHtml(updateState.result.latestVersion)}</span>`
                    : `<span class="badge badge-success"><span class="badge-dot"></span> ${t('upToDate')}</span>`
                  : ''
              }
            </div>
            <p class="text-sm muted" style="margin-top:4px">${t('updateDesc')}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary" id="btn-check-update" ${updateState.checking || updateState.downloading ? 'disabled' : ''}>
              ${icon('refresh', 15)} ${updateState.checking ? t('checkingUpdate') : t('checkUpdate')}
            </button>
            ${
              updateState.result?.ok && updateState.result.hasUpdate
                ? `<button type="button" class="btn btn-primary" id="btn-install-update" ${updateState.downloading ? 'disabled' : ''}>
                     ${icon('download', 15)} ${
                       updateState.downloading
                         ? `Downloading ${updateState.progress}%...`
                         : nativeAndroid
                         ? `${t('installUpdate')} (v${escapeHtml(updateState.result.latestVersion)})`
                         : desktopWin
                         ? `Download Windows Installer (v${escapeHtml(updateState.result.latestVersion)})`
                         : t('refreshWebApp')
                     }
                   </button>`
                : !nativeAndroid && !desktopWin
                ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-refresh-pwa">${t('refreshWebApp')}</button>`
                : ''
            }
          </div>
        </div>

        ${
          updateState.downloading
            ? `<div style="margin-top:12px">
                 <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:5px">
                   <span class="fw-600">Downloading ${escapeHtml(updateState.result?.apkName || 'APK')}...</span>
                   <span class="num fw-700" id="upd-pct-label">${updateState.progress}%</span>
                 </div>
                 <div style="height:8px;background:var(--bg-muted);border-radius:99px;overflow:hidden">
                   <div id="upd-progress-bar" style="height:100%;width:${updateState.progress}%;background:var(--primary);border-radius:99px;transition:width 0.15s ease"></div>
                 </div>
               </div>`
            : ''
        }

        ${
          updateState.result && !updateState.result.ok
            ? `<div style="background:var(--danger-soft);color:var(--danger);padding:9px 12px;border-radius:var(--radius-sm);font-size:12.5px;font-weight:600;margin-top:10px">
                 ${escapeHtml(updateState.result.error || 'Could not check updates.')}
               </div>`
            : ''
        }

        ${
          updateState.result?.ok && updateState.result.hasUpdate && updateState.result.releaseNotes
            ? `<details style="margin-top:10px;border-top:1px solid var(--border-subtle);padding-top:8px">
                 <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--primary-text)">
                   What's new in v${escapeHtml(updateState.result.latestVersion)}
                 </summary>
                 <pre style="white-space:pre-wrap;font-family:var(--font-body);font-size:12px;color:var(--text-secondary);background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:8px;padding:10px;margin:8px 0 0;max-height:160px;overflow:auto">${escapeHtml(updateState.result.releaseNotes)}</pre>
               </details>`
            : ''
        }
      </div>

      <!-- Native Thermal Printer Setup Card (Windows Silent + Android USB-C / Bluetooth / LAN) -->
      <div class="card card-pad" style="margin-bottom:16px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h3 style="display:inline-flex;align-items:center;gap:7px">${icon('printer', 18)} ${t('printerTitle')}</h3>
              ${printerBadge}
            </div>
            <p class="text-sm muted" style="margin-top:4px">${t('printerDesc')}</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-test-print">${icon('printer', 14)} ${t('testPrint')}</button>
            ${
              nativeAndroid && pCfg.mode !== 'browser' && pCfg.mode !== 'desktop-silent'
                ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-kick-drawer">${icon('cash', 14)} ${t('openDrawer')}</button>`
                : ''
            }
          </div>
        </div>

        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field">
            <label>${t('printerMode')}</label>
            <select id="prt-mode" class="select">
              <option value="desktop-silent" ${pCfg.mode === 'desktop-silent' ? 'selected' : ''}>Windows Silent Print (Desktop .exe — Instant USB, No Popup)</option>
              <option value="usb" ${pCfg.mode === 'usb' ? 'selected' : ''}>USB-C / OTG Direct Cable (Android / Huawei MatePad)</option>
              <option value="bluetooth" ${pCfg.mode === 'bluetooth' ? 'selected' : ''}>Bluetooth ESC/POS (Android / Huawei MatePad)</option>
              <option value="tcp" ${pCfg.mode === 'tcp' ? 'selected' : ''}>LAN / Wi-Fi ESC/POS (IP:9100 — Android / MatePad)</option>
              <option value="browser" ${pCfg.mode === 'browser' ? 'selected' : ''}>Web Browser Print Dialog (Chrome / Edge)</option>
            </select>
          </div>
          <div class="field">
            <label>${t('paperWidth')}</label>
            <select id="prt-width" class="select">
              <option value="80" ${Number(pCfg.paperWidth) === 80 ? 'selected' : ''}>80mm Thermal (576 dots — Standard)</option>
              <option value="58" ${Number(pCfg.paperWidth) === 58 ? 'selected' : ''}>58mm Thermal (384 dots — Compact)</option>
            </select>
          </div>
        </div>

        ${
          !desktopWin && pCfg.mode === 'desktop-silent'
            ? `<div style="background:var(--warning-soft);color:var(--warning);padding:9px 12px;border-radius:var(--radius-sm);font-size:12px;font-weight:600;margin-bottom:12px">
                 Silent zero-popup Windows printing activates inside the <strong>7TeenPOS Windows Desktop (.exe)</strong> app.
               </div>`
            : !nativeAndroid && (pCfg.mode === 'usb' || pCfg.mode === 'bluetooth' || pCfg.mode === 'tcp')
            ? `<div style="background:var(--warning-soft);color:var(--warning);padding:9px 12px;border-radius:var(--radius-sm);font-size:12px;font-weight:600;margin-bottom:12px">
                 Direct Android USB-C / Bluetooth / LAN socket printing activates inside the <strong>7TeenPOS Android / Huawei MatePad APK</strong>.
               </div>`
            : ''
        }

        ${
          pCfg.mode === 'desktop-silent'
            ? `
              <div style="background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);padding:12px;margin-bottom:12px">
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
                  <span class="text-sm fw-700">Windows Thermal Printer (Silent — Zero Dialog)</span>
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-scan-win">${icon('refresh', 13)} Scan Windows Printers</button>
                </div>
                <div class="field">
                  <label>Installed Printer</label>
                  <select id="prt-win-select" class="select">
                    <option value="">${pCfg.desktopPrinterName ? escapeHtml(pCfg.desktopPrinterName) : 'Use Windows Default Printer'}</option>
                    ${cachedWinPrinters
                      .map(
                        (d) => `<option value="${escapeHtml(d.name)}" ${d.name === pCfg.desktopPrinterName ? 'selected' : ''}>${d.isDefault ? '★ ' : ''}${escapeHtml(d.displayName || d.name)}</option>`
                      )
                      .join('')}
                  </select>
                </div>
                <div class="text-xs muted" style="margin-top:6px">Plug your Taobao/Xprinter USB cable into your Windows PC, install its driver once, pick it above, and tap <strong>Test Print</strong>.</div>
              </div>
            `
            : pCfg.mode === 'usb'
            ? `
              <div style="background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);padding:12px;margin-bottom:12px">
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
                  <span class="text-sm fw-700">Connected USB-C / OTG Printer (Auto-Detect Ready)</span>
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-scan-usb">${icon('refresh', 13)} Scan USB Printers</button>
                </div>
                <div class="field">
                  <label>USB Device</label>
                  <select id="prt-usb-select" class="select">
                    <option value="">Auto-detect connected USB-C printer (Recommended)</option>
                    ${cachedUsbDevices
                      .map(
                        (d) => `<option value="${escapeHtml(d.deviceName)}" data-usb-name="${escapeHtml(d.name)}" ${d.deviceName === pCfg.usbDeviceName ? 'selected' : ''}>${d.isPrinter ? '🖨 ' : ''}${escapeHtml(d.name)} (${escapeHtml(d.deviceName)})</option>`
                      )
                      .join('')}
                  </select>
                </div>
                <div class="text-xs muted" style="margin-top:6px">Plug your USB-C cable into the MatePad, power ON the printer, and tap <strong>Test Print</strong> (tap <strong>OK</strong> on the Android USB permission popup the first time).</div>
              </div>
            `
            : pCfg.mode === 'bluetooth'
            ? `
              <div style="background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);padding:12px;margin-bottom:12px">
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
                  <span class="text-sm fw-700">${t('btSelectPrinter')}</span>
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-scan-bt">${icon('refresh', 13)} ${t('scanBt')}</button>
                </div>
                <div class="form-grid-2">
                  <div class="field">
                    <label>Paired Device</label>
                    <select id="prt-bt-select" class="select">
                      <option value="">${pCfg.btAddress ? `${escapeHtml(pCfg.btName || 'Saved Printer')} (${escapeHtml(pCfg.btAddress)})` : '-- Pair printer in tablet Bluetooth settings, then tap Scan --'}</option>
                      ${cachedBtDevices
                        .map(
                          (d) => `<option value="${escapeHtml(d.address)}" data-bt-name="${escapeHtml(d.name)}" ${d.address === pCfg.btAddress ? 'selected' : ''}>${d.isPrinter ? '🖨 ' : ''}${escapeHtml(d.name)} (${escapeHtml(d.address)})</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label>Bluetooth MAC Address</label>
                    <input id="prt-bt-addr" class="input num" value="${escapeHtml(pCfg.btAddress)}" placeholder="AA:BB:CC:DD:EE:FF" />
                  </div>
                </div>
              </div>
            `
            : pCfg.mode === 'tcp'
            ? `
              <div class="form-grid-2" style="background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);padding:12px;margin-bottom:12px">
                <div class="field">
                  <label>Printer IP Address (LAN / Wi-Fi)</label>
                  <input id="prt-tcp-host" class="input num" value="${escapeHtml(pCfg.tcpHost)}" placeholder="192.168.1.100" />
                </div>
                <div class="field">
                  <label>TCP Port</label>
                  <input id="prt-tcp-port" class="input num" type="number" value="${Number(pCfg.tcpPort) || 9100}" placeholder="9100" />
                </div>
              </div>
            `
            : ''
        }

        <div class="form-grid-2">
          <div>
            <div class="switch-row">
              <div>
                <div class="fw-600">${t('autoPrintReceipt')}</div>
                <div class="text-xs muted">Print customer receipt immediately after checkout</div>
              </div>
              <label class="switch">
                <input id="prt-auto-receipt" type="checkbox" ${pCfg.autoPrintReceipt ? 'checked' : ''} />
                <span class="switch-slider"></span>
              </label>
            </div>
            <div class="switch-row">
              <div>
                <div class="fw-600">${t('autoPrintKitchen')}</div>
                <div class="text-xs muted">Print kitchen ticket automatically on Send Kitchen</div>
              </div>
              <label class="switch">
                <input id="prt-auto-kitchen" type="checkbox" ${pCfg.autoPrintKitchen ? 'checked' : ''} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>

          <div>
            <div class="switch-row">
              <div>
                <div class="fw-600">${t('autoCut')}</div>
                <div class="text-xs muted">Trigger ESC/POS auto-cutter after each receipt</div>
              </div>
              <label class="switch">
                <input id="prt-auto-cut" type="checkbox" ${pCfg.autoCut ? 'checked' : ''} />
                <span class="switch-slider"></span>
              </label>
            </div>
            <div class="switch-row">
              <div>
                <div class="fw-600">${t('openDrawerCash')}</div>
                <div class="text-xs muted">Pulse RJ11 cash drawer port on Cash checkout</div>
              </div>
              <label class="switch">
                <input id="prt-open-drawer" type="checkbox" ${pCfg.openDrawerOnCash ? 'checked' : ''} />
                <span class="switch-slider"></span>
              </label>
            </div>
            ${
              pCfg.mode === 'bluetooth'
                ? `
                  <div class="switch-row">
                    <div>
                      <div class="fw-600">Taobao / Budget Bluetooth Safe Buffer</div>
                      <div class="text-xs muted">Send smaller chunks (256B) so budget printers never cut off</div>
                    </div>
                    <label class="switch">
                      <input id="prt-bt-safe" type="checkbox" ${pCfg.btSafeMode ? 'checked' : ''} />
                      <span class="switch-slider"></span>
                    </label>
                  </div>
                `
                : ''
            }
          </div>
        </div>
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
          <input id="cloud-public-url" class="input" type="url" value="${escapeHtml(cloudCfg.publicMenuUrl)}" placeholder="https://kccool168.github.io/POS" />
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

  // Software Update actions
  container.querySelector('#btn-check-update')?.addEventListener('click', async () => {
    updateState.checking = true;
    renderSettingsView(container);
    const res = await checkForUpdates();
    updateState.checking = false;
    updateState.result = res;
    if (!res.ok) {
      showToast(res.error || 'Update check failed', 'error');
    } else if (res.hasUpdate) {
      showToast(`${t('updateAvailable')}: v${res.latestVersion}!`, 'success');
    } else {
      showToast(`${t('upToDate')} (v${res.currentVersion})`, 'success');
    }
    renderSettingsView(container);
  });

  container.querySelector('#btn-install-update')?.addEventListener('click', async () => {
    if (!updateState.result?.ok) return;
    updateState.downloading = true;
    updateState.progress = 2;
    renderSettingsView(container);
    const res = await applyUpdate(updateState.result, (evt) => {
      const pct = Number(evt?.progress) || 0;
      updateState.progress = pct;
      const bar = document.getElementById('upd-progress-bar');
      const lbl = document.getElementById('upd-pct-label');
      const btn = document.getElementById('btn-install-update');
      if (bar) bar.style.width = `${pct}%`;
      if (lbl) lbl.textContent = `${pct}%`;
      if (btn) btn.textContent = `Downloading ${pct}%...`;
    });
    updateState.downloading = false;
    if (!res.ok) {
      showToast(res.error || 'Update failed', res.needsPermission ? 'warning' : 'error');
    } else if (res.mode === 'android') {
      showToast('Installer opened — tap Update to finish!', 'success');
    }
    renderSettingsView(container);
  });

  container.querySelector('#btn-refresh-pwa')?.addEventListener('click', async () => {
    showToast('Refreshing latest web version...', 'success');
    await applyUpdate({ platform: 'web' });
  });

  // Helper to persist current printer inputs
  const persistPrinterFromDom = () => {
    const mode = document.getElementById('prt-mode')?.value || pCfg.mode;
    const paperWidth = Number(document.getElementById('prt-width')?.value) || 80;
    const winSel = document.getElementById('prt-win-select');
    const desktopPrinterName = winSel ? winSel.value : (pCfg.desktopPrinterName || '');
    const usbSel = document.getElementById('prt-usb-select');
    const usbDeviceName = usbSel ? usbSel.value : (pCfg.usbDeviceName || '');
    const usbName = usbSel?.selectedOptions?.[0]?.dataset?.usbName || pCfg.usbName || '';
    const btSel = document.getElementById('prt-bt-select');
    const btAddrInput = document.getElementById('prt-bt-addr');
    const btAddress = (btAddrInput?.value ?? pCfg.btAddress ?? '').trim();
    const selOpt = btSel?.selectedOptions?.[0];
    const btName = selOpt?.dataset?.btName || pCfg.btName || '';
    const tcpHost = (document.getElementById('prt-tcp-host')?.value ?? pCfg.tcpHost ?? '').trim();
    const tcpPort = Number(document.getElementById('prt-tcp-port')?.value) || pCfg.tcpPort || 9100;
    return savePrinterConfig({
      mode,
      paperWidth,
      desktopPrinterName,
      usbDeviceName,
      usbName,
      btAddress,
      btName,
      tcpHost,
      tcpPort,
      autoPrintReceipt: Boolean(document.getElementById('prt-auto-receipt')?.checked),
      autoPrintKitchen: Boolean(document.getElementById('prt-auto-kitchen')?.checked),
      autoCut: Boolean(document.getElementById('prt-auto-cut')?.checked),
      openDrawerOnCash: Boolean(document.getElementById('prt-open-drawer')?.checked),
      btSafeMode: document.getElementById('prt-bt-safe')
        ? Boolean(document.getElementById('prt-bt-safe').checked)
        : pCfg.btSafeMode,
    });
  };

  container.querySelector('#prt-mode')?.addEventListener('change', () => {
    persistPrinterFromDom();
    renderSettingsView(container);
  });

  container.querySelector('#prt-width')?.addEventListener('change', () => {
    persistPrinterFromDom();
    renderSettingsView(container);
  });

  container.querySelector('#prt-win-select')?.addEventListener('change', () => {
    persistPrinterFromDom();
  });

  container.querySelector('#btn-scan-win')?.addEventListener('click', async () => {
    const res = await listDesktopPrinters();
    if (!res.ok) {
      showToast(res.error || 'Windows printer scan unavailable', 'warning');
      return;
    }
    cachedWinPrinters = res.devices;
    if (cachedWinPrinters.length === 0) {
      showToast('No Windows printers found. Install your printer driver in Windows Settings first.', 'warning');
    } else {
      showToast(`Found ${cachedWinPrinters.length} Windows printer(s)!`, 'success');
    }
    renderSettingsView(container);
  });

  container.querySelector('#prt-usb-select')?.addEventListener('change', () => {
    persistPrinterFromDom();
  });

  container.querySelector('#btn-scan-usb')?.addEventListener('click', async () => {
    const res = await listConnectedUsbPrinters();
    if (!res.ok) {
      showToast(res.error || 'USB scan unavailable', 'warning');
      return;
    }
    cachedUsbDevices = res.devices;
    if (cachedUsbDevices.length === 0) {
      showToast('No USB printer found. Make sure printer is ON and connected via USB-C OTG cable.', 'warning');
    } else {
      showToast(`Detected ${cachedUsbDevices.length} USB printer(s)!`, 'success');
    }
    renderSettingsView(container);
  });

  container.querySelector('#prt-bt-select')?.addEventListener('change', (e) => {
    const addr = e.target.value;
    const addrEl = document.getElementById('prt-bt-addr');
    if (addr && addrEl) addrEl.value = addr;
    persistPrinterFromDom();
  });

  container.querySelector('#btn-scan-bt')?.addEventListener('click', async () => {
    const res = await listPairedBluetoothPrinters();
    if (!res.ok) {
      showToast(res.error || 'Bluetooth scan unavailable', 'warning');
      return;
    }
    cachedBtDevices = res.devices;
    if (cachedBtDevices.length === 0) {
      showToast('No paired Bluetooth devices found. Pair your printer in tablet Bluetooth settings first.', 'warning');
    } else {
      showToast(`Found ${cachedBtDevices.length} paired Bluetooth device(s)`, 'success');
    }
    renderSettingsView(container);
  });

  container.querySelector('#btn-test-print')?.addEventListener('click', async () => {
    persistPrinterFromDom();
    const btn = document.getElementById('btn-test-print');
    if (btn) btn.disabled = true;
    const res = await printViaConfiguredPrinter({
      mode: 'test',
      settings: store.state.settings,
      lang,
      t,
    });
    if (btn) btn.disabled = false;
    if (!res.ok) showToast(res.error || 'Test print failed', 'error');
    else showToast(res.transport === 'browser' ? 'Opened browser test print dialog' : `Test receipt sent via ${res.transport.toUpperCase()}!`, 'success');
  });

  container.querySelector('#btn-kick-drawer')?.addEventListener('click', async () => {
    persistPrinterFromDom();
    const res = await kickCashDrawer();
    showToast(res.ok ? 'Cash drawer pulse sent!' : res.error || 'Cash drawer failed', res.ok ? 'success' : 'warning');
  });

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

  // Save all settings (Printer + Cloud URL + Store profile)
  container.querySelector('#btn-save-settings')?.addEventListener('click', () => {
    persistPrinterFromDom();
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
