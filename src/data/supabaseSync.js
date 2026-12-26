// Real-Time Supabase Cloud Sync Engine for 7TeenPOS V2
import { createClient } from '@supabase/supabase-js';
import schemaSql from '../../supabase/schema.sql?raw';

const CLOUD_CONFIG_KEY = '7teenpos_cloud_config_v1';

export { schemaSql };

function safeBase64Decode(str) {
  try {
    const pad = str.replace(/-/g, '+').replace(/_/g, '/');
    return decodeURIComponent(escape(atob(pad)));
  } catch {
    return null;
  }
}

export function safeBase64Encode(str) {
  try {
    return btoa(unescape(encodeURIComponent(str)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  } catch {
    return '';
  }
}

/**
 * Extracts optional ?cloud=<base64> from URL so a customer scanning a Table QR
 * code automatically connects to the shop's Supabase backend even without .env.
 */
function readUrlCloudParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('cloud');
    if (!raw) return null;
    const decoded = safeBase64Decode(raw);
    if (!decoded) return null;
    const parsed = JSON.parse(decoded);
    if (parsed?.u && parsed?.k) {
      return { url: String(parsed.u).trim(), anonKey: String(parsed.k).trim(), fromQrLink: true };
    }
  } catch {
    // Ignore malformed param
  }
  return null;
}

export function loadCloudConfig() {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const envPublicUrl = (import.meta.env.VITE_PUBLIC_MENU_URL || '').trim();

  let saved = {};
  try {
    const raw = localStorage.getItem(CLOUD_CONFIG_KEY);
    if (raw) saved = JSON.parse(raw) || {};
  } catch {
    saved = {};
  }

  const qrParam = readUrlCloudParam();

  // Priority: QR link param (for customer phones) -> saved runtime config -> build-time .env
  const url = (qrParam?.url || saved.url || envUrl || '').replace(/\/+$/, '');
  const anonKey = qrParam?.anonKey || saved.anonKey || envKey || '';
  const defaultLiveUrl = 'https://kccool168.github.io/POS';
  const publicMenuUrl = (saved.publicMenuUrl || envPublicUrl || defaultLiveUrl).replace(/\/+$/, '');
  const enabled = Boolean(
    qrParam ? true : saved.enabled !== undefined ? saved.enabled : Boolean(envUrl && envKey)
  );
  const usingEnv = Boolean(!saved.url && !qrParam && envUrl && envKey);

  return { url, anonKey, publicMenuUrl, enabled, usingEnv, fromQrLink: Boolean(qrParam) };
}

export function saveCloudConfig(partial) {
  const current = loadCloudConfig();
  const next = {
    url: (partial.url ?? current.url ?? '').trim().replace(/\/+$/, ''),
    anonKey: (partial.anonKey ?? current.anonKey ?? '').trim(),
    publicMenuUrl: (partial.publicMenuUrl ?? current.publicMenuUrl ?? '').trim().replace(/\/+$/, ''),
    enabled: partial.enabled ?? current.enabled,
  };
  try {
    localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}

// ---------- Row <-> App Model Mappers ----------

function menuToRow(m, idx = 0) {
  return {
    id: m.id,
    code: m.code || '',
    category_id: m.categoryId || 'coffee',
    station: m.station || 'bar',
    price: Number(m.price) || 0,
    image: m.image || '',
    name: m.name || {},
    modifier_groups: m.modifierGroups || [],
    recipe: m.recipe || [],
    sort_order: idx,
    updated_at: new Date().toISOString(),
  };
}

function rowToMenu(r) {
  return {
    id: r.id,
    code: r.code || '',
    categoryId: r.category_id || 'coffee',
    station: r.station || 'bar',
    price: Number(r.price) || 0,
    image: r.image || '',
    name: r.name || { en: r.id },
    modifierGroups: Array.isArray(r.modifier_groups) ? r.modifier_groups : [],
    recipe: Array.isArray(r.recipe) ? r.recipe : [],
  };
}

function tableToRow(tb) {
  return {
    id: tb.id,
    code: tb.code,
    zone: tb.zone || 'Indoor',
    seats: Number(tb.seats) || 4,
    status: tb.status || 'available',
    active_order_id: tb.activeOrderId || null,
    updated_at: new Date().toISOString(),
  };
}

function rowToTable(r) {
  return {
    id: r.id,
    code: r.code,
    zone: r.zone || 'Indoor',
    seats: Number(r.seats) || 4,
    status: r.status || 'available',
    activeOrderId: r.active_order_id || null,
  };
}

function ingredientToRow(i) {
  return {
    id: i.id,
    name: i.name || {},
    unit: i.unit || 'g',
    stock: Number(i.stock) || 0,
    reorder_at: Number(i.reorderAt) || 0,
    unit_cost: Number(i.unitCost) || 0,
    supplier_id: i.supplierId || '',
    updated_at: new Date().toISOString(),
  };
}

function rowToIngredient(r) {
  return {
    id: r.id,
    name: r.name || { en: r.id },
    unit: r.unit || 'g',
    stock: Number(r.stock) || 0,
    reorderAt: Number(r.reorder_at) || 0,
    unitCost: Number(r.unit_cost) || 0,
    supplierId: r.supplier_id || '',
  };
}

function orderToRow(o) {
  return {
    id: o.id,
    order_no: String(o.orderNo || ''),
    source: o.source || 'pos',
    order_type: o.orderType || 'dineIn',
    table_code: o.tableCode || null,
    cashier_name: o.cashierName || '',
    status: o.status || 'open',
    kitchen_status: o.kitchenStatus || 'pending',
    payment_status: o.paymentStatus || 'unpaid',
    payment_method: o.paymentMethod || null,
    tendered_usd: Number(o.tenderedUsd) || 0,
    tendered_khr: Number(o.tenderedKhr) || 0,
    change_usd: Number(o.changeUsd) || 0,
    created_at: Number(o.createdAt) || Date.now(),
    paid_at: o.paidAt ? Number(o.paidAt) : null,
    discount_usd: Number(o.discountUsd) || 0,
    subtotal: Number(o.subtotal) || 0,
    tax: Number(o.tax) || 0,
    service_charge: Number(o.serviceCharge) || 0,
    total: Number(o.total) || 0,
    items: Array.isArray(o.items) ? o.items : [],
    updated_at: new Date().toISOString(),
  };
}

function rowToOrder(r) {
  return {
    id: r.id,
    orderNo: String(r.order_no || ''),
    source: r.source || 'pos',
    orderType: r.order_type || 'dineIn',
    tableCode: r.table_code || null,
    cashierName: r.cashier_name || '',
    status: r.status || 'open',
    kitchenStatus: r.kitchen_status || 'pending',
    paymentStatus: r.payment_status || 'unpaid',
    paymentMethod: r.payment_method || null,
    tenderedUsd: Number(r.tendered_usd) || 0,
    tenderedKhr: Number(r.tendered_khr) || 0,
    changeUsd: Number(r.change_usd) || 0,
    createdAt: Number(r.created_at) || Date.now(),
    paidAt: r.paid_at ? Number(r.paid_at) : null,
    discountUsd: Number(r.discount_usd) || 0,
    subtotal: Number(r.subtotal) || 0,
    tax: Number(r.tax) || 0,
    serviceCharge: Number(r.service_charge) || 0,
    total: Number(r.total) || 0,
    items: Array.isArray(r.items) ? r.items : [],
  };
}

function stockLogToRow(l) {
  return {
    id: l.id,
    ts: Number(l.ts) || Date.now(),
    ingredient_id: l.ingredientId,
    delta: Number(l.delta) || 0,
    reason: l.reason || '',
    by_name: l.by || 'System',
  };
}

function rowToStockLog(r) {
  return {
    id: r.id,
    ts: Number(r.ts) || Date.now(),
    ingredientId: r.ingredient_id,
    delta: Number(r.delta) || 0,
    reason: r.reason || '',
    by: r.by_name || 'System',
  };
}

// ---------- Sync Controller ----------

class SupabaseSyncEngine {
  constructor() {
    this.client = null;
    this.channel = null;
    this.status = 'local'; // local | connecting | connected | error
    this.errorMessage = '';
    this.lastSyncAt = null;
    this.config = loadCloudConfig();
    this.handlers = null;
    this.localWriteIds = new Set();
  }

  isConnected() {
    return Boolean(this.client && this.status === 'connected');
  }

  getInfo() {
    return {
      status: this.status,
      errorMessage: this.errorMessage,
      lastSyncAt: this.lastSyncAt,
      config: this.config,
    };
  }

  setStatus(status, errorMessage = '') {
    this.status = status;
    this.errorMessage = errorMessage;
    if (status === 'connected') this.lastSyncAt = Date.now();
    this.handlers?.onStatusChange?.(this.getInfo());
  }

  attachHandlers(handlers) {
    this.handlers = handlers;
  }

  async initFromSavedConfig() {
    this.config = loadCloudConfig();
    if (this.config.enabled && this.config.url && this.config.anonKey) {
      return this.connect(this.config, { autoPushIfEmpty: true });
    }
    this.setStatus('local', '');
    return { ok: true, mode: 'local' };
  }

  async disconnect(clearFlag = true) {
    if (this.channel && this.client) {
      try {
        await this.client.removeChannel(this.channel);
      } catch {
        // Ignore cleanup errors
      }
    }
    this.channel = null;
    this.client = null;
    if (clearFlag) {
      this.config = saveCloudConfig({ enabled: false });
    }
    this.setStatus('local', '');
  }

  async connect(cfg, { autoPushIfEmpty = true } = {}) {
    let url = (cfg.url || '').trim().replace(/\/+$/, '');
    const dashMatch = url.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
    if (dashMatch) {
      url = `https://${dashMatch[1]}.supabase.co`;
    } else {
      url = url.replace(/\/(rest|auth|storage|realtime)\/v1.*$/i, '');
    }
    const anonKey = (cfg.anonKey || '').trim();
    if (!url || !anonKey) {
      this.setStatus('error', 'Enter both Supabase Project URL and Anon Key.');
      return { ok: false, error: this.errorMessage };
    }
    if (!/^https?:\/\//i.test(url)) {
      this.setStatus('error', 'Supabase URL must start with https://');
      return { ok: false, error: this.errorMessage };
    }

    await this.disconnect(false);
    this.setStatus('connecting', '');

    try {
      const client = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        realtime: { params: { eventsPerSecond: 10 } },
      });

      // Probe schema tables
      const probe = await client.from('pos_tables').select('id').limit(1);
      if (probe.error) {
        const msg =
          probe.error.code === '42P01' || probe.error.code === 'PGRST205'
            ? 'Database tables not found. Copy & run the Setup SQL in Supabase SQL Editor first.'
            : probe.error.message || 'Could not connect to Supabase.';
        this.setStatus('error', msg);
        return { ok: false, error: msg };
      }

      this.client = client;
      if (!cfg.fromQrLink) {
        this.config = saveCloudConfig({
          url,
          anonKey,
          publicMenuUrl: cfg.publicMenuUrl ?? this.config.publicMenuUrl,
          enabled: true,
        });
      } else {
        this.config = { ...this.config, url, anonKey, enabled: true, fromQrLink: true };
      }

      // Auto-seed cloud if empty, otherwise pull latest data
      const hasCloudData = Array.isArray(probe.data) && probe.data.length > 0;
      if (!hasCloudData && autoPushIfEmpty && this.handlers?.getState) {
        await this.pushFullState(this.handlers.getState());
      } else {
        await this.pullAll();
      }

      this.subscribeRealtime();
      this.setStatus('connected', '');
      return { ok: true, seeded: !hasCloudData && autoPushIfEmpty };
    } catch (err) {
      const msg = err?.message || 'Network error connecting to Supabase.';
      this.setStatus('error', msg);
      return { ok: false, error: msg };
    }
  }

  async pullAll() {
    if (!this.client) return false;
    const [settingsRes, menuRes, tablesRes, ingRes, ordersRes, logsRes] = await Promise.all([
      this.client.from('pos_settings').select('*').eq('id', 'default').maybeSingle(),
      this.client.from('pos_menu').select('*').order('sort_order', { ascending: true }),
      this.client.from('pos_tables').select('*').order('code', { ascending: true }),
      this.client.from('pos_ingredients').select('*'),
      this.client.from('pos_orders').select('*').order('created_at', { ascending: false }).limit(200),
      this.client.from('pos_stock_logs').select('*').order('ts', { ascending: false }).limit(120),
    ]);

    const snapshot = {};
    if (settingsRes.data?.data && Object.keys(settingsRes.data.data).length > 0) {
      snapshot.settings = settingsRes.data.data;
    }
    if (Array.isArray(menuRes.data) && menuRes.data.length > 0) {
      snapshot.menu = menuRes.data.map(rowToMenu);
    }
    if (Array.isArray(tablesRes.data) && tablesRes.data.length > 0) {
      snapshot.tables = tablesRes.data.map(rowToTable);
    }
    if (Array.isArray(ingRes.data) && ingRes.data.length > 0) {
      snapshot.ingredients = ingRes.data.map(rowToIngredient);
    }
    if (Array.isArray(ordersRes.data)) {
      snapshot.orders = ordersRes.data.map(rowToOrder);
    }
    if (Array.isArray(logsRes.data)) {
      snapshot.stockLogs = logsRes.data.map(rowToStockLog);
    }

    this.lastSyncAt = Date.now();
    this.handlers?.onSnapshot?.(snapshot);
    return true;
  }

  async pushFullState(state) {
    if (!this.client) return { ok: false, error: 'Not connected' };
    try {
      const ops = [
        this.client.from('pos_settings').upsert({
          id: 'default',
          data: state.settings,
          updated_at: new Date().toISOString(),
        }),
      ];
      if (state.menu?.length) {
        ops.push(this.client.from('pos_menu').upsert(state.menu.map((m, i) => menuToRow(m, i))));
      }
      if (state.tables?.length) {
        ops.push(this.client.from('pos_tables').upsert(state.tables.map(tableToRow)));
      }
      if (state.ingredients?.length) {
        ops.push(this.client.from('pos_ingredients').upsert(state.ingredients.map(ingredientToRow)));
      }
      if (state.orders?.length) {
        ops.push(this.client.from('pos_orders').upsert(state.orders.slice(0, 100).map(orderToRow)));
      }
      if (state.stockLogs?.length) {
        ops.push(this.client.from('pos_stock_logs').upsert(state.stockLogs.slice(0, 80).map(stockLogToRow)));
      }

      const results = await Promise.all(ops);
      const failed = results.find((r) => r.error);
      if (failed) {
        throw new Error(failed.error.message);
      }
      this.lastSyncAt = Date.now();
      this.handlers?.onStatusChange?.(this.getInfo());
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Push failed' };
    }
  }

  subscribeRealtime() {
    if (!this.client) return;
    if (this.channel) {
      this.client.removeChannel(this.channel);
    }
    const tables = ['pos_orders', 'pos_tables', 'pos_menu', 'pos_ingredients', 'pos_settings', 'pos_stock_logs'];
    let ch = this.client.channel('7teenpos-live');
    tables.forEach((table) => {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        this.handleRealtimeEvent(table, payload);
      });
    });
    this.channel = ch.subscribe((subStatus) => {
      if (subStatus === 'SUBSCRIBED') {
        this.setStatus('connected', '');
      } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT') {
        this.setStatus('error', 'Realtime channel disconnected — retrying or check network.');
      }
    });
  }

  handleRealtimeEvent(table, payload) {
    const evt = payload.eventType; // INSERT | UPDATE | DELETE
    const row = payload.new;
    const oldRow = payload.old;
    this.lastSyncAt = Date.now();

    if (table === 'pos_orders') {
      if (evt === 'DELETE' && oldRow?.id) {
        this.handlers?.onOrderChange?.('DELETE', { id: oldRow.id });
      } else if (row) {
        const order = rowToOrder(row);
        const isEcho = this.localWriteIds.has(order.id);
        this.handlers?.onOrderChange?.(evt, order, isEcho);
      }
    } else if (table === 'pos_tables' && row) {
      this.handlers?.onTableChange?.(evt, rowToTable(row));
    } else if (table === 'pos_ingredients' && row) {
      this.handlers?.onIngredientChange?.(evt, rowToIngredient(row));
    } else if (table === 'pos_menu') {
      if (evt === 'DELETE' && oldRow?.id) {
        this.handlers?.onMenuChange?.('DELETE', { id: oldRow.id });
      } else if (row) {
        this.handlers?.onMenuChange?.(evt, rowToMenu(row));
      }
    } else if (table === 'pos_settings' && row?.data) {
      this.handlers?.onSettingsChange?.(row.data);
    } else if (table === 'pos_stock_logs' && row) {
      this.handlers?.onStockLogChange?.(evt, rowToStockLog(row));
    }
  }

  markLocalWrite(id) {
    if (!id) return;
    this.localWriteIds.add(id);
    setTimeout(() => this.localWriteIds.delete(id), 4000);
  }

  // ---------- Non-blocking Outbound Sync Helpers ----------

  async syncOrder(order) {
    if (!this.client) return;
    this.markLocalWrite(order.id);
    const { error } = await this.client.from('pos_orders').upsert(orderToRow(order));
    if (error) console.warn('[7TeenPOS Sync] order error:', error.message);
  }

  async syncTable(table) {
    if (!this.client) return;
    const { error } = await this.client.from('pos_tables').upsert(tableToRow(table));
    if (error) console.warn('[7TeenPOS Sync] table error:', error.message);
  }

  async syncIngredients(ingredients) {
    if (!this.client || !ingredients.length) return;
    const { error } = await this.client.from('pos_ingredients').upsert(ingredients.map(ingredientToRow));
    if (error) console.warn('[7TeenPOS Sync] ingredients error:', error.message);
  }

  async syncStockLogs(logs) {
    if (!this.client || !logs.length) return;
    const { error } = await this.client.from('pos_stock_logs').upsert(logs.map(stockLogToRow));
    if (error) console.warn('[7TeenPOS Sync] stockLogs error:', error.message);
  }

  async syncMenuItem(item, sortOrder = 0) {
    if (!this.client) return;
    const { error } = await this.client.from('pos_menu').upsert(menuToRow(item, sortOrder));
    if (error) console.warn('[7TeenPOS Sync] menu error:', error.message);
  }

  async deleteMenuItem(itemId) {
    if (!this.client) return;
    const { error } = await this.client.from('pos_menu').delete().eq('id', itemId);
    if (error) console.warn('[7TeenPOS Sync] delete menu error:', error.message);
  }

  async replaceFullMenu(menuItems = []) {
    if (!this.client) return { ok: false, error: 'Not connected to Cloud' };
    try {
      const keepIds = new Set(menuItems.map((m) => m.id));
      const existing = await this.client.from('pos_menu').select('id');
      if (existing.error) throw new Error(existing.error.message);
      const staleIds = (existing.data || []).map((r) => r.id).filter((id) => !keepIds.has(id));
      if (staleIds.length > 0) {
        const del = await this.client.from('pos_menu').delete().in('id', staleIds);
        if (del.error) throw new Error(del.error.message);
      }
      if (menuItems.length > 0) {
        const up = await this.client
          .from('pos_menu')
          .upsert(menuItems.map((m, idx) => menuToRow(m, idx)));
        if (up.error) throw new Error(up.error.message);
      }
      this.lastSyncAt = Date.now();
      this.handlers?.onStatusChange?.(this.getInfo());
      return { ok: true, count: menuItems.length, removed: staleIds.length };
    } catch (err) {
      return { ok: false, error: err?.message || 'Menu sync failed' };
    }
  }

  async clearTransactionalData(cleanTables = []) {
    if (!this.client) return { ok: false, error: 'Not connected to Cloud' };
    try {
      const ops = [
        this.client.from('pos_orders').delete().neq('id', '__never__'),
        this.client.from('pos_stock_logs').delete().neq('id', '__never__'),
      ];
      if (cleanTables.length > 0) {
        ops.push(this.client.from('pos_tables').upsert(cleanTables.map(tableToRow)));
      }
      const results = await Promise.all(ops);
      const failed = results.find((r) => r.error);
      if (failed) throw new Error(failed.error.message);
      this.lastSyncAt = Date.now();
      this.handlers?.onStatusChange?.(this.getInfo());
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Cloud report clear failed' };
    }
  }

  async syncSettings(settings) {
    if (!this.client) return;
    const { error } = await this.client.from('pos_settings').upsert({
      id: 'default',
      data: settings,
      updated_at: new Date().toISOString(),
    });
    if (error) console.warn('[7TeenPOS Sync] settings error:', error.message);
  }

  /**
   * Uploads a compressed JPEG data URL to Supabase Storage ('menu-photos' bucket).
   * Returns the public CDN URL on success, or null so caller can fall back to base64.
   */
  async uploadMenuPhotoDataUrl(dataUrl, itemId = 'item') {
    if (!this.client || !this.isConnected()) return null;
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const safeId = String(itemId).replace(/[^a-zA-Z0-9_-]/g, '');
      const path = `${safeId}_${Date.now()}.jpg`;
      const up = await this.client.storage
        .from('menu-photos')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
      if (up.error) return null;
      const pub = this.client.storage.from('menu-photos').getPublicUrl(path);
      return pub?.data?.publicUrl || null;
    } catch {
      return null;
    }
  }
}

export const cloudSync = new SupabaseSyncEngine();
