// Reactive localStorage + optional Supabase Real-Time state store for 7TeenPOS
import { createSeedState, ROLE_PERMISSIONS } from './seed.js';
import { playChime } from '../utils/sound.js';
import { cloudSync } from './supabaseSync.js';
import {
  notifyTelegramAttendance,
  notifyTelegramDiscount,
  notifyTelegramLowStock,
  notifyTelegramShiftClosed,
  notifyTelegramVoid,
} from '../utils/telegram.js';
import { createDefaultFeatures, isFeatureEnabled, PLAN_PRESETS } from './entitlements.js';
import { normalizeAttendanceGuard } from '../utils/attendanceGuard.js';
import { createSevenTeenMenu, SEVEN_TEEN_CATEGORIES } from './sevenTeenMenu.js';

const STORAGE_KEY = '7teenpos_state_v1';
export const DISPLAY_LIVE_KEY = '7teenpos_display_live_v1';
let displayChannel = null;
try {
  if (typeof BroadcastChannel !== 'undefined') {
    displayChannel = new BroadcastChannel('7teenpos_display');
  }
} catch {
  displayChannel = null;
}

class PosStore {
  constructor() {
    this.state = this.load();
    this.listeners = new Set();
    this.remoteOrderCallbacks = new Set();
    // Ephemeral UI state (cart, filters, current view)
    this.ui = {
      route: 'pos', // pos | orders | tables | kitchen | inventory | menu | analytics | staff | settings | qrOrder | display
      qrTableCode: 'T1',
      activeCategory: 'all',
      searchQuery: '',
      orderType: 'dineIn',
      selectedTableCode: null,
      cart: [],
      discountPct: 0,
      memberPhone: '',
      loyaltyRedeem: false,
      kitchenStation: 'all',
      inventoryTab: 'ingredients',
      analyticsRange: '7d',
      ordersFilter: 'all',
      ordersSearch: '',
      staffTab: 'team', // team | attendance | roles
      attendanceRange: 'today', // today | 7d | 30d
      mobileCartOpen: false,
      cloud: cloudSync.getInfo(),
    };

    this.bindCloudHandlers();
  }

  hydrateMetaFromSettings(settingsObj) {
    if (!settingsObj || typeof settingsObj !== 'object') return;
    if (Array.isArray(settingsObj.staffRoster) && settingsObj.staffRoster.length > 0) {
      this.state.staff = settingsObj.staffRoster;
      if (!this.state.staff.some((s) => s.id === this.state.activeStaffId)) {
        this.state.activeStaffId = this.state.staff[0].id;
      }
    }
    if (settingsObj.rolePermissions && typeof settingsObj.rolePermissions === 'object') {
      this.state.rolePermissions = settingsObj.rolePermissions;
    }
    if (Array.isArray(settingsObj.attendanceLogs)) {
      this.state.attendance = settingsObj.attendanceLogs;
    }
    if (settingsObj.merchantFeatures && typeof settingsObj.merchantFeatures === 'object') {
      this.state.merchantFeatures = { ...createDefaultFeatures(), ...settingsObj.merchantFeatures };
    }
    if (settingsObj.superAdminPin) {
      this.state.superAdminPin = String(settingsObj.superAdminPin);
    }
    if ('activeShift' in settingsObj) {
      this.state.activeShift = settingsObj.activeShift || null;
    }
    if (Array.isArray(settingsObj.shiftHistory)) {
      this.state.shiftHistory = settingsObj.shiftHistory;
    }
    if (Array.isArray(settingsObj.loyaltyMembers)) {
      this.state.loyaltyMembers = settingsObj.loyaltyMembers;
    }
    if (Array.isArray(settingsObj.menuCategories) && settingsObj.menuCategories.length > 0) {
      this.state.categories = settingsObj.menuCategories;
    }
  }

  bindCloudHandlers() {
    cloudSync.attachHandlers({
      getState: () => this.state,
      onStatusChange: (info) => {
        this.ui.cloud = info;
        this.emit(false);
      },
      onSnapshot: (snap) => {
        if (snap.settings) {
          this.state.settings = { ...this.state.settings, ...snap.settings };
          this.hydrateMetaFromSettings(snap.settings);
        }
        if (snap.menu) this.state.menu = snap.menu;
        if (snap.tables) this.state.tables = snap.tables;
        if (snap.ingredients) this.state.ingredients = snap.ingredients;
        if (snap.orders) {
          this.state.orders = snap.orders;
          this.syncNextOrderSeq();
        }
        if (snap.stockLogs) this.state.stockLogs = snap.stockLogs;
        this.emit();
      },
      onOrderChange: (evt, order, isEcho) => {
        if (evt === 'DELETE') {
          this.state.orders = this.state.orders.filter((o) => o.id !== order.id);
        } else {
          const idx = this.state.orders.findIndex((o) => o.id === order.id);
          const isNew = idx === -1;
          if (isNew) {
            this.state.orders.unshift(order);
          } else {
            this.state.orders[idx] = order;
          }
          this.syncNextOrderSeq();
          if (isNew && !isEcho) {
            if (this.state.settings.soundAlerts) playChime('order');
            this.remoteOrderCallbacks.forEach((cb) => cb(order));
          }
        }
        this.emit();
      },
      onTableChange: (evt, table) => {
        const idx = this.state.tables.findIndex((t) => t.id === table.id);
        if (idx === -1) this.state.tables.push(table);
        else this.state.tables[idx] = table;
        this.emit();
      },
      onIngredientChange: (evt, ing) => {
        const idx = this.state.ingredients.findIndex((i) => i.id === ing.id);
        if (idx === -1) this.state.ingredients.push(ing);
        else this.state.ingredients[idx] = ing;
        this.emit();
      },
      onMenuChange: (evt, item) => {
        if (evt === 'DELETE') {
          this.state.menu = this.state.menu.filter((m) => m.id !== item.id);
        } else {
          const idx = this.state.menu.findIndex((m) => m.id === item.id);
          if (idx === -1) this.state.menu.push(item);
          else this.state.menu[idx] = item;
        }
        this.emit();
      },
      onSettingsChange: (data) => {
        this.state.settings = { ...this.state.settings, ...data };
        this.hydrateMetaFromSettings(data);
        this.emit();
      },
      onStockLogChange: (evt, log) => {
        const idx = this.state.stockLogs.findIndex((l) => l.id === log.id);
        if (idx === -1) this.state.stockLogs.unshift(log);
        else this.state.stockLogs[idx] = log;
        this.emit();
      },
    });
  }

  syncNextOrderSeq() {
    const maxNo = this.state.orders.reduce((max, o) => {
      const n = parseInt(o.orderNo, 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 1000);
    if (maxNo + 1 > this.state.nextOrderSeq) {
      this.state.nextOrderSeq = maxNo + 1;
    }
  }

  async initCloudSync() {
    const res = await cloudSync.initFromSavedConfig();
    this.ui.cloud = cloudSync.getInfo();
    this.emit(false);
    return res;
  }

  onRemoteOrder(cb) {
    this.remoteOrderCallbacks.add(cb);
    return () => this.remoteOrderCallbacks.delete(cb);
  }

  ensureExtendedFields(obj) {
    if (!Array.isArray(obj.attendance)) obj.attendance = [];
    if (!obj.rolePermissions || typeof obj.rolePermissions !== 'object') obj.rolePermissions = {};
    if (!obj.merchantFeatures || typeof obj.merchantFeatures !== 'object') {
      obj.merchantFeatures = createDefaultFeatures();
    }
    if (!obj.superAdminPin) obj.superAdminPin = '777777';
    if (!('activeShift' in obj)) obj.activeShift = null;
    if (!Array.isArray(obj.shiftHistory)) obj.shiftHistory = [];
    if (!Array.isArray(obj.loyaltyMembers)) obj.loyaltyMembers = [];
    if (!obj.settings.loyaltyTarget) obj.settings.loyaltyTarget = 10;
    obj.settings.attendanceGuard = normalizeAttendanceGuard(obj.settings.attendanceGuard);
    return obj;
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.menu) && Array.isArray(parsed.orders)) {
          return this.ensureExtendedFields(parsed);
        }
      }
    } catch {
      // Fallback to seed
    }
    return this.ensureExtendedFields(createSeedState());
  }

  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors cleanly
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(shouldPersist = true) {
    if (shouldPersist) this.persist();
    this.listeners.forEach((fn) => fn(this.state, this.ui));
  }

  resetDemo() {
    this.state = this.ensureExtendedFields(createSeedState());
    this.ui.cart = [];
    this.ui.discountPct = 0;
    this.ui.memberPhone = '';
    this.ui.loyaltyRedeem = false;
    this.ui.selectedTableCode = null;
    this.ui.route = 'pos';
    this.emit();
  }

  // Helpers
  getActiveStaff() {
    return this.state.staff.find((s) => s.id === this.state.activeStaffId) || this.state.staff[0];
  }

  isOwner() {
    return this.getActiveStaff()?.role === 'owner';
  }

  hasFeature(featureId) {
    return isFeatureEnabled(this.state.merchantFeatures, featureId);
  }

  getPermissions(role) {
    const r = role || this.getActiveStaff()?.role || 'cashier';
    const base = ROLE_PERMISSIONS[r] || ROLE_PERMISSIONS.cashier;
    // Owner always keeps full unrestricted access (within Super-Admin merchant entitlements)
    if (r === 'owner') return base;
    const custom = this.state.rolePermissions?.[r];
    if (!custom) return base;
    return {
      ...base,
      ...custom,
      tabs: Array.isArray(custom.tabs) && custom.tabs.length > 0 ? custom.tabs : base.tabs,
    };
  }

  canAccessTab(tab) {
    return this.hasFeature(tab) && this.getPermissions().tabs.includes(tab);
  }

  getCartTotals(customCart = null, customDiscountPct = null, customLoyaltyRedeem = null) {
    const cart = customCart ?? this.ui.cart;
    const discountPct = customDiscountPct ?? this.ui.discountPct;
    const redeem = customLoyaltyRedeem ?? (this.ui.loyaltyRedeem && Boolean(this.ui.memberPhone));
    const subtotal = cart.reduce((s, line) => s + line.unitPrice * line.qty, 0);
    const pctDiscount = subtotal * ((Number(discountPct) || 0) / 100);
    // Loyalty Free Drink reward deducts 1 cheapest item from cart
    const loyaltyDiscountUsd =
      redeem && cart.length > 0 ? Math.min(...cart.map((l) => Number(l.unitPrice) || 0)) : 0;
    const discountUsd = Math.min(subtotal, pctDiscount + loyaltyDiscountUsd);
    const afterDiscount = Math.max(0, subtotal - discountUsd);
    const serviceCharge = afterDiscount * ((Number(this.state.settings.serviceRate) || 0) / 100);
    const tax = (afterDiscount + serviceCharge) * ((Number(this.state.settings.vatRate) || 0) / 100);
    const total = afterDiscount + serviceCharge + tax;
    return { subtotal, discountUsd, loyaltyDiscountUsd, serviceCharge, tax, total };
  }

  getItemAvailability(item) {
    if (!item.recipe || item.recipe.length === 0) return 'ok';
    let low = false;
    for (const r of item.recipe) {
      const ing = this.state.ingredients.find((x) => x.id === r.ingredientId);
      if (!ing) continue;
      if (ing.stock < r.qty) return 'out';
      if (ing.stock <= ing.reorderAt) low = true;
    }
    return low ? 'low' : 'ok';
  }

  getLowStockCount() {
    return this.state.ingredients.filter((i) => i.stock <= i.reorderAt).length;
  }

  getActiveKitchenCount() {
    return this.state.orders.filter(
      (o) => o.status !== 'voided' && ['pending', 'preparing', 'ready'].includes(o.kitchenStatus)
    ).length;
  }

  // Language & Navigation
  setLang(lang) {
    this.state.lang = lang;
    document.documentElement.lang = lang;
    this.emit();
  }

  setRoute(route, extra = {}) {
    Object.assign(this.ui, extra);
    this.ui.route = route;
    this.ui.mobileCartOpen = false;
    if (route === 'qrOrder' && extra.qrTableCode) {
      window.location.hash = `#order/${encodeURIComponent(extra.qrTableCode)}`;
    } else if (route === 'display') {
      window.location.hash = '#display';
    } else if (window.location.hash.startsWith('#order/') || window.location.hash === '#display') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    this.emit(false);
  }

  switchStaff(staffId) {
    const target = this.state.staff.find((s) => s.id === staffId);
    if (!target) return false;
    this.state.activeStaffId = target.id;
    const perms = this.getPermissions(target.role);
    if (!perms.tabs.includes(this.ui.route) && this.ui.route !== 'qrOrder' && this.ui.route !== 'display') {
      this.ui.route = perms.tabs[0] || 'pos';
    }
    this.emit();
    return true;
  }

  // Live broadcast of active cart / checkout QR to Customer-Facing Display (#display)
  broadcastCustomerDisplay(extra = {}) {
    const totals = this.getCartTotals();
    const payload = {
      ts: Date.now(),
      storeName: this.state.settings.storeName,
      exchangeRate: this.state.settings.exchangeRate,
      orderNo: String(this.state.nextOrderSeq),
      orderType: this.ui.orderType,
      tableCode: this.ui.selectedTableCode,
      cart: this.ui.cart,
      discountPct: this.ui.discountPct,
      totals,
      checkoutActive: false,
      checkoutMethod: null,
      ...extra,
    };
    try {
      localStorage.setItem(DISPLAY_LIVE_KEY, JSON.stringify(payload));
      displayChannel?.postMessage(payload);
    } catch {
      // ignore storage/channel errors
    }
  }

  // Cart Actions
  addToCart(item, mods = [], extraDelta = 0, note = '') {
    const modKey = `${item.id}|${mods.join(',')}|${note}`;
    const existing = this.ui.cart.find((l) => l.key === modKey);
    if (existing) {
      existing.qty += 1;
    } else {
      this.ui.cart.push({
        key: modKey,
        itemId: item.id,
        name: item.name,
        qty: 1,
        unitPrice: item.price + extraDelta,
        station: item.station || 'kitchen',
        mods,
        note,
        done: false,
      });
    }
    this.broadcastCustomerDisplay();
    this.emit(false);
  }

  updateCartLine(oldKey, item, mods = [], extraDelta = 0, note = '') {
    const idx = this.ui.cart.findIndex((l) => l.key === oldKey);
    if (idx === -1) return;
    const oldLine = this.ui.cart[idx];
    const newKey = `${item.id}|${mods.join(',')}|${note}`;
    const updatedLine = {
      ...oldLine,
      key: newKey,
      unitPrice: item.price + extraDelta,
      mods,
      note,
    };
    if (newKey !== oldKey) {
      const mergeIdx = this.ui.cart.findIndex((l, i) => i !== idx && l.key === newKey);
      if (mergeIdx !== -1) {
        this.ui.cart[mergeIdx].qty += oldLine.qty;
        this.ui.cart.splice(idx, 1);
      } else {
        this.ui.cart[idx] = updatedLine;
      }
    } else {
      this.ui.cart[idx] = updatedLine;
    }
    this.broadcastCustomerDisplay();
    this.emit(false);
  }

  updateCartQty(key, delta) {
    const idx = this.ui.cart.findIndex((l) => l.key === key);
    if (idx === -1) return;
    this.ui.cart[idx].qty += delta;
    if (this.ui.cart[idx].qty <= 0) {
      this.ui.cart.splice(idx, 1);
    }
    this.broadcastCustomerDisplay();
    this.emit(false);
  }

  clearCart() {
    this.ui.cart = [];
    this.ui.discountPct = 0;
    this.ui.memberPhone = '';
    this.ui.loyaltyRedeem = false;
    this.broadcastCustomerDisplay();
    this.emit(false);
  }

  holdCurrentCart() {
    if (this.ui.cart.length === 0) return null;
    const held = {
      id: `hold_${Date.now()}`,
      label: this.ui.selectedTableCode || `Order #${this.state.heldOrders.length + 1}`,
      orderType: this.ui.orderType,
      tableCode: this.ui.selectedTableCode,
      discountPct: this.ui.discountPct,
      cart: structuredClone(this.ui.cart),
      ts: Date.now(),
    };
    this.state.heldOrders.unshift(held);
    this.ui.cart = [];
    this.ui.discountPct = 0;
    this.ui.memberPhone = '';
    this.ui.loyaltyRedeem = false;
    this.ui.selectedTableCode = null;
    this.broadcastCustomerDisplay();
    this.emit();
    return held;
  }

  recallHeldOrder(holdId) {
    const idx = this.state.heldOrders.findIndex((h) => h.id === holdId);
    if (idx === -1) return;
    const held = this.state.heldOrders.splice(idx, 1)[0];
    this.ui.cart = held.cart;
    this.ui.orderType = held.orderType;
    this.ui.selectedTableCode = held.tableCode;
    this.ui.discountPct = held.discountPct || 0;
    this.broadcastCustomerDisplay();
    this.emit();
  }

  // Automatic recipe-based inventory deduction
  deductRecipesForItems(items, orderNo) {
    if (!this.state.settings.autoDeduct) return;
    const changes = new Map();
    for (const line of items) {
      const menuItem = this.state.menu.find((m) => m.id === line.itemId);
      if (!menuItem || !menuItem.recipe) continue;
      for (const r of menuItem.recipe) {
        const prev = changes.get(r.ingredientId) || 0;
        changes.set(r.ingredientId, prev + r.qty * line.qty);
      }
    }
    const updatedIngs = [];
    const newLogs = [];
    const newlyLow = [];
    changes.forEach((used, ingredientId) => {
      const ing = this.state.ingredients.find((x) => x.id === ingredientId);
      if (!ing) return;
      const wasAbove = ing.stock > ing.reorderAt;
      ing.stock = Math.max(0, Number((ing.stock - used).toFixed(2)));
      if (wasAbove && ing.stock <= ing.reorderAt) {
        newlyLow.push(ing);
      }
      updatedIngs.push(ing);
      const log = {
        id: `sl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ts: Date.now(),
        ingredientId,
        delta: -used,
        reason: `Order #${orderNo} Recipe Deduction`,
        by: 'System',
      };
      this.state.stockLogs.unshift(log);
      newLogs.push(log);
    });
    if (updatedIngs.length) cloudSync.syncIngredients(updatedIngs);
    if (newLogs.length) cloudSync.syncStockLogs(newLogs);
    if (newlyLow.length) notifyTelegramLowStock(newlyLow, this.state.settings);
  }

  createOrder({
    items,
    orderType,
    tableCode,
    source = 'pos',
    discountPct = 0,
    memberPhone = '',
    loyaltyRedeem = false,
    payment = null,
  }) {
    this.syncNextOrderSeq();
    const orderNo = String(this.state.nextOrderSeq++);
    const totals = this.getCartTotals(items, discountPct, loyaltyRedeem);
    const activeStaff = this.getActiveStaff();
    const cleanPhone = String(memberPhone || '').replace(/[^\d+]/g, '');

    const order = {
      id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orderNo,
      source,
      orderType,
      tableCode: orderType === 'dineIn' ? tableCode : null,
      cashierName: source === 'qr' ? 'QR Self-Order' : activeStaff.name,
      memberPhone: cleanPhone || null,
      loyaltyRedeemed: Boolean(loyaltyRedeem && totals.loyaltyDiscountUsd > 0),
      status: payment ? 'completed' : 'open',
      kitchenStatus: 'pending',
      paymentStatus: payment ? 'paid' : 'unpaid',
      paymentMethod: payment?.method || null,
      tenderedUsd: payment?.tenderedUsd || 0,
      tenderedKhr: payment?.tenderedKhr || 0,
      changeUsd: payment?.changeUsd || 0,
      createdAt: Date.now(),
      paidAt: payment ? Date.now() : null,
      discountPct: Number(discountPct) || 0,
      discountUsd: totals.discountUsd,
      subtotal: totals.subtotal,
      tax: totals.tax,
      serviceCharge: totals.serviceCharge,
      total: totals.total,
      items: structuredClone(items),
    };

    this.state.orders.unshift(order);
    this.deductRecipesForItems(items, orderNo);
    cloudSync.syncOrder(order);

    // Award or redeem loyalty stamps if a customer phone is attached
    if (cleanPhone && this.hasFeature('loyalty')) {
      const target = Math.max(2, Number(this.state.settings.loyaltyTarget) || 10);
      const earnedQty = items.reduce((s, it) => s + (Number(it.qty) || 1), 0);
      let member = this.findLoyaltyMember(cleanPhone);
      if (!member) {
        member = {
          phone: cleanPhone,
          name: '',
          stamps: 0,
          totalEarned: 0,
          totalRedeemed: 0,
          lastVisitAt: Date.now(),
        };
        this.state.loyaltyMembers.unshift(member);
      }
      if (order.loyaltyRedeemed && member.stamps >= target) {
        member.stamps = Math.max(0, member.stamps - target) + Math.max(0, earnedQty - 1);
        member.totalRedeemed = (member.totalRedeemed || 0) + 1;
        member.totalEarned = (member.totalEarned || 0) + Math.max(0, earnedQty - 1);
      } else {
        member.stamps = (member.stamps || 0) + earnedQty;
        member.totalEarned = (member.totalEarned || 0) + earnedQty;
      }
      member.lastVisitAt = Date.now();
      this.syncStaffMetaToCloud();
    }

    if (Number(discountPct) > 0) {
      notifyTelegramDiscount(order, Number(discountPct), activeStaff.name, this.state.settings);
    }

    if (order.tableCode) {
      const table = this.state.tables.find((t) => t.code === order.tableCode);
      if (table) {
        if (payment) {
          if (table.activeOrderId === null) {
            table.status = 'available';
          }
        } else {
          table.status = 'occupied';
          table.activeOrderId = order.id;
        }
        cloudSync.syncTable(table);
      }
    }

    if (this.state.settings.soundAlerts) {
      playChime(payment ? 'paid' : 'order');
    }

    this.emit();
    return order;
  }

  completeOrderPayment(orderId, payment) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return null;
    order.status = 'completed';
    order.paymentStatus = 'paid';
    order.paymentMethod = payment.method;
    order.tenderedUsd = payment.tenderedUsd || 0;
    order.tenderedKhr = payment.tenderedKhr || 0;
    order.changeUsd = payment.changeUsd || 0;
    order.paidAt = Date.now();
    cloudSync.syncOrder(order);

    if (order.tableCode) {
      const t = this.state.tables.find((x) => x.code === order.tableCode);
      if (t && t.activeOrderId === order.id) {
        t.status = 'available';
        t.activeOrderId = null;
        cloudSync.syncTable(t);
      }
    }
    if (this.state.settings.soundAlerts) playChime('paid');
    this.emit();
    return order;
  }

  voidOrder(orderId, reason = '') {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;
    const staffName = this.getActiveStaff()?.name || 'Staff';
    order.status = 'voided';
    order.kitchenStatus = 'served';
    order.voidReason = String(reason || '').trim() || 'Voided by staff';
    order.voidedBy = staffName;
    order.voidedAt = Date.now();
    cloudSync.syncOrder(order);
    notifyTelegramVoid(order, staffName, order.voidReason, this.state.settings);
    if (order.tableCode) {
      const t = this.state.tables.find((x) => x.code === order.tableCode);
      if (t && t.activeOrderId === order.id) {
        t.status = 'available';
        t.activeOrderId = null;
        cloudSync.syncTable(t);
      }
    }
    this.emit();
  }

  // Kitchen Display actions
  setKitchenStatus(orderId, status) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;
    order.kitchenStatus = status;
    cloudSync.syncOrder(order);
    this.emit();
  }

  toggleKitchenItemDone(orderId, itemKey) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;
    const item = order.items.find((i) => i.key === itemKey);
    if (!item) return;
    item.done = !item.done;
    cloudSync.syncOrder(order);
    this.emit();
  }

  // Table actions
  addTable(code, zone, seats) {
    if (!code || this.state.tables.some((t) => t.code === code.toUpperCase())) return false;
    const table = {
      id: `t_${Date.now()}`,
      code: code.toUpperCase(),
      zone: zone || 'Indoor',
      seats: Number(seats) || 4,
      status: 'available',
      activeOrderId: null,
    };
    this.state.tables.push(table);
    cloudSync.syncTable(table);
    this.emit();
    return true;
  }

  updateTableStatus(tableId, status) {
    const t = this.state.tables.find((x) => x.id === tableId);
    if (!t) return;
    t.status = status;
    if (status === 'available') {
      t.activeOrderId = null;
    }
    cloudSync.syncTable(t);
    this.emit();
  }

  // Inventory actions
  adjustIngredientStock(ingredientId, delta, reason) {
    const ing = this.state.ingredients.find((x) => x.id === ingredientId);
    if (!ing) return;
    ing.stock = Math.max(0, Number((ing.stock + Number(delta)).toFixed(2)));
    const log = {
      id: `sl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      ts: Date.now(),
      ingredientId,
      delta: Number(delta),
      reason: reason || (delta >= 0 ? 'Manual Stock In' : 'Manual Adjustment'),
      by: this.getActiveStaff().name,
    };
    this.state.stockLogs.unshift(log);
    cloudSync.syncIngredients([ing]);
    cloudSync.syncStockLogs([log]);
    this.emit();
  }

  addIngredient(data) {
    const ing = {
      id: `ing_${Date.now()}`,
      name: { en: data.name, km: data.name, zh: data.name },
      unit: data.unit || 'g',
      stock: Number(data.stock) || 0,
      reorderAt: Number(data.reorderAt) || 100,
      unitCost: Number(data.unitCost) || 0,
      supplierId: data.supplierId || this.state.suppliers[0]?.id || '',
    };
    this.state.ingredients.push(ing);
    cloudSync.syncIngredients([ing]);
    this.emit();
  }

  // Menu CRUD (with custom photo upload support)
  saveMenuItem(itemData) {
    let savedItem;
    let sortIdx = this.state.menu.length;
    if (itemData.id) {
      const idx = this.state.menu.findIndex((m) => m.id === itemData.id);
      if (idx !== -1) {
        savedItem = { ...this.state.menu[idx], ...itemData };
        this.state.menu[idx] = savedItem;
        sortIdx = idx;
      }
    }
    if (!savedItem) {
      savedItem = {
        ...itemData,
        id: `item_${Date.now()}`,
        modifierGroups: [],
      };
      this.state.menu.push(savedItem);
    }
    cloudSync.syncMenuItem(savedItem, sortIdx);
    this.emit();
  }

  deleteMenuItem(itemId) {
    this.state.menu = this.state.menu.filter((m) => m.id !== itemId);
    cloudSync.deleteMenuItem(itemId);
    this.emit();
  }

  syncStaffMetaToCloud() {
    this.state.settings = {
      ...this.state.settings,
      staffRoster: this.state.staff,
      rolePermissions: this.state.rolePermissions || {},
      attendanceLogs: (this.state.attendance || []).slice(0, 500),
      merchantFeatures: this.state.merchantFeatures || createDefaultFeatures(),
      superAdminPin: this.state.superAdminPin || '777777',
      activeShift: this.state.activeShift || null,
      shiftHistory: (this.state.shiftHistory || []).slice(0, 60),
      loyaltyMembers: (this.state.loyaltyMembers || []).slice(0, 500),
      menuCategories: this.state.categories || SEVEN_TEEN_CATEGORIES,
    };
    cloudSync.syncSettings(this.state.settings);
  }

  async loadSevenTeenOfficialMenu() {
    const nextCategories = SEVEN_TEEN_CATEGORIES.map((c) => ({ ...c, name: { ...c.name } }));
    const nextMenu = createSevenTeenMenu();
    this.state.categories = nextCategories;
    this.state.menu = nextMenu;
    this.ui.selectedCategory = 'all';
    this.ui.searchQuery = '';
    this.syncStaffMetaToCloud();
    this.emit();
    let cloud = null;
    if (cloudSync.isConnected()) {
      cloud = await cloudSync.replaceFullMenu(nextMenu);
    }
    return { ok: true, count: nextMenu.length, cloud };
  }

  async clearProductionData() {
    this.state.orders = [];
    this.state.heldOrders = [];
    this.state.stockLogs = [];
    this.state.activeShift = null;
    this.state.shiftHistory = [];
    this.state.attendance = [];
    this.state.loyaltyMembers = [];
    this.state.nextOrderSeq = 1001;
    this.state.tables = (this.state.tables || []).map((tb) => ({
      ...tb,
      status: 'available',
      activeOrderId: null,
    }));
    this.ui.cart = [];
    this.ui.discountPct = 0;
    this.ui.memberPhone = '';
    this.ui.loyaltyRedeem = false;
    this.ui.selectedTableCode = null;
    this.syncStaffMetaToCloud();
    this.emit();
    this.broadcastCustomerDisplay({ checkoutActive: false, checkoutMethod: null });
    let cloud = null;
    if (cloudSync.isConnected()) {
      cloud = await cloudSync.clearTransactionalData(this.state.tables);
    }
    return { ok: true, cloud };
  }

  // Owner Staff Management CRUD
  saveStaffMember({ id = null, name, role, pin, phone = '' }) {
    const cleanName = String(name || '').trim();
    const cleanPin = String(pin || '').replace(/\D/g, '').slice(0, 6);
    const validRoles = ['owner', 'manager', 'cashier', 'kitchen'];
    const cleanRole = validRoles.includes(role) ? role : 'cashier';

    if (!cleanName) return { ok: false, error: 'Staff name is required.' };
    if (cleanPin.length < 4) return { ok: false, error: 'PIN must be 4 to 6 digits.' };

    const duplicate = this.state.staff.find((s) => s.pin === cleanPin && s.id !== id);
    if (duplicate) {
      return { ok: false, error: `PIN already used by ${duplicate.name}. Choose a unique PIN.` };
    }

    if (id) {
      const idx = this.state.staff.findIndex((s) => s.id === id);
      if (idx === -1) return { ok: false, error: 'Staff member not found.' };
      const existing = this.state.staff[idx];
      if (existing.role === 'owner' && cleanRole !== 'owner') {
        const ownerCount = this.state.staff.filter((s) => s.role === 'owner').length;
        if (ownerCount <= 1) {
          return { ok: false, error: 'At least one Owner account must remain.' };
        }
      }
      this.state.staff[idx] = {
        ...existing,
        name: cleanName,
        role: cleanRole,
        pin: cleanPin,
        phone: String(phone || '').trim(),
      };
    } else {
      this.state.staff.push({
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: cleanName,
        role: cleanRole,
        pin: cleanPin,
        phone: String(phone || '').trim(),
      });
    }

    this.syncStaffMetaToCloud();
    this.emit();
    return { ok: true };
  }

  deleteStaffMember(staffId) {
    const target = this.state.staff.find((s) => s.id === staffId);
    if (!target) return { ok: false, error: 'Staff member not found.' };
    if (target.id === this.state.activeStaffId) {
      return { ok: false, error: 'Cannot delete the currently logged-in account.' };
    }
    if (target.role === 'owner') {
      const ownerCount = this.state.staff.filter((s) => s.role === 'owner').length;
      if (ownerCount <= 1) {
        return { ok: false, error: 'At least one Owner account must remain.' };
      }
    }
    this.state.staff = this.state.staff.filter((s) => s.id !== staffId);
    this.syncStaffMetaToCloud();
    this.emit();
    return { ok: true };
  }

  // Owner Editable Role Permissions
  updateRolePermission(role, key, value) {
    if (role === 'owner' || !ROLE_PERMISSIONS[role]) return;
    const current = this.getPermissions(role);
    const nextRole = {
      tabs: [...current.tabs],
      canVoid: Boolean(current.canVoid),
      canDiscount: Boolean(current.canDiscount),
      canManageInventory: Boolean(current.canManageInventory),
      canManageMenu: Boolean(current.canManageMenu),
    };

    if (key.startsWith('tab:')) {
      const tabId = key.slice(4);
      const has = nextRole.tabs.includes(tabId);
      if (value && !has) nextRole.tabs.push(tabId);
      if (!value && has && nextRole.tabs.length > 1) {
        nextRole.tabs = nextRole.tabs.filter((t) => t !== tabId);
      }
    } else if (key in nextRole) {
      nextRole[key] = Boolean(value);
    }

    this.state.rolePermissions = {
      ...(this.state.rolePermissions || {}),
      [role]: nextRole,
    };
    this.syncStaffMetaToCloud();
    this.emit();
  }

  resetRolePermissions() {
    this.state.rolePermissions = {};
    this.syncStaffMetaToCloud();
    this.emit();
  }

  updateAttendanceGuard(partial) {
    const next = normalizeAttendanceGuard({
      ...(this.state.settings.attendanceGuard || {}),
      ...(partial || {}),
    });
    this.updateSettings({ attendanceGuard: next });
    return next;
  }

  // PIN-Verified Staff Attendance (Clock In / Clock Out)
  getOpenAttendance(staffId) {
    return (this.state.attendance || []).find((a) => a.staffId === staffId && !a.clockOutAt) || null;
  }

  clockInOutByPin(pin, note = '', verification = null) {
    const cleanPin = String(pin || '').trim();
    const staff = this.state.staff.find((s) => s.pin === cleanPin);
    if (!staff) return { ok: false, error: 'Invalid staff PIN.' };

    if (!Array.isArray(this.state.attendance)) this.state.attendance = [];
    const openRec = this.getOpenAttendance(staff.id);
    const now = Date.now();
    const cleanNote = String(note || '').trim();

    if (!openRec) {
      const record = {
        id: `att_${now}_${Math.random().toString(36).slice(2, 5)}`,
        staffId: staff.id,
        staffName: staff.name,
        role: staff.role,
        clockInAt: now,
        clockOutAt: null,
        durationMin: 0,
        note: cleanNote,
        clockInVerify: verification || null,
        clockOutVerify: null,
      };
      this.state.attendance.unshift(record);
      this.state.attendance = this.state.attendance.slice(0, 500);
      if (this.state.settings.soundAlerts) playChime('order');
      notifyTelegramAttendance('in', staff, record, this.state.settings);
      this.syncStaffMetaToCloud();
      this.emit();
      return { ok: true, action: 'in', staff, record };
    } else {
      openRec.clockOutAt = now;
      openRec.durationMin = Math.max(1, Math.round((now - openRec.clockInAt) / 60000));
      if (verification) openRec.clockOutVerify = verification;
      if (cleanNote) {
        openRec.note = openRec.note ? `${openRec.note} · ${cleanNote}` : cleanNote;
      }
      if (this.state.settings.soundAlerts) playChime('paid');
      notifyTelegramAttendance('out', staff, openRec, this.state.settings);
      this.syncStaffMetaToCloud();
      this.emit();
      return { ok: true, action: 'out', staff, record: openRec };
    }
  }

  ownerForceClockOut(recordId) {
    const rec = (this.state.attendance || []).find((a) => a.id === recordId && !a.clockOutAt);
    if (!rec) return false;
    const now = Date.now();
    rec.clockOutAt = now;
    rec.durationMin = Math.max(1, Math.round((now - rec.clockInAt) / 60000));
    rec.note = rec.note ? `${rec.note} · Closed by Owner` : 'Closed by Owner';
    const staff = this.state.staff.find((s) => s.id === rec.staffId) || {
      name: rec.staffName,
      role: rec.role,
    };
    notifyTelegramAttendance('out', staff, rec, this.state.settings);
    this.syncStaffMetaToCloud();
    this.emit();
    return true;
  }

  // ---------- Open / Close Shift & Z-Report Cash Drawer Audit ----------
  openShift({ openingFloatUsd = 0, openingFloatKhr = 0 } = {}) {
    const staff = this.getActiveStaff();
    const shift = {
      id: `sh_${Date.now()}`,
      openedAt: Date.now(),
      openedBy: staff?.name || 'Staff',
      openingFloatUsd: Math.max(0, Number(openingFloatUsd) || 0),
      openingFloatKhr: Math.max(0, Number(openingFloatKhr) || 0),
    };
    this.state.activeShift = shift;
    this.state.settings.openingFloatUsd = shift.openingFloatUsd;
    this.state.settings.openingFloatKhr = shift.openingFloatKhr;
    this.syncStaffMetaToCloud();
    this.emit();
    return shift;
  }

  getShiftLiveMetrics(customShift = null) {
    const rate = Number(this.state.settings.exchangeRate) || 4100;
    const shift = customShift || this.state.activeShift;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const sinceTs = shift?.openedAt || todayStart.getTime();
    const untilTs = shift?.closedAt || Date.now();

    const periodOrders = this.state.orders.filter(
      (o) => (o.paidAt || o.createdAt) >= sinceTs && (o.paidAt || o.createdAt) <= untilTs
    );
    const paid = periodOrders.filter((o) => o.status !== 'voided' && o.paymentStatus === 'paid');
    const voided = periodOrders.filter((o) => o.status === 'voided');

    let cashSalesUsd = 0;
    let cashSalesKhr = 0;
    let khqrSalesUsd = 0;
    let cardSalesUsd = 0;
    let discountTotalUsd = 0;

    paid.forEach((o) => {
      discountTotalUsd += Number(o.discountUsd || 0);
      if (o.paymentMethod === 'cash') {
        if (o.tenderedKhr > 0 && o.tenderedUsd === 0) {
          cashSalesKhr += Math.round((o.total * rate) / 100) * 100;
        } else {
          cashSalesUsd += o.total;
        }
      } else if (o.paymentMethod === 'khqr' || o.paymentMethod === 'aba') {
        khqrSalesUsd += o.total;
      } else if (o.paymentMethod === 'card') {
        cardSalesUsd += o.total;
      }
    });

    const totalSalesUsd = paid.reduce((s, o) => s + Number(o.total || 0), 0);
    const openingFloatUsd = Number(shift?.openingFloatUsd ?? this.state.settings.openingFloatUsd ?? 0);
    const openingFloatKhr = Number(shift?.openingFloatKhr ?? this.state.settings.openingFloatKhr ?? 0);
    const expectedUsd = Number((openingFloatUsd + cashSalesUsd).toFixed(2));
    const expectedKhr = Math.round(openingFloatKhr + cashSalesKhr);

    return {
      sinceTs,
      orderCount: paid.length,
      voidCount: voided.length,
      totalSalesUsd,
      cashSalesUsd,
      cashSalesKhr,
      khqrSalesUsd,
      cardSalesUsd,
      discountTotalUsd,
      openingFloatUsd,
      openingFloatKhr,
      expectedUsd,
      expectedKhr,
    };
  }

  closeShift({ countedUsd = 0, countedKhr = 0, note = '' } = {}) {
    const staff = this.getActiveStaff();
    const active = this.state.activeShift;
    const m = this.getShiftLiveMetrics(active);
    const cUsd = Math.max(0, Number(countedUsd) || 0);
    const cKhr = Math.max(0, Math.round(Number(countedKhr) || 0));
    const closedShift = {
      id: active?.id || `sh_${Date.now()}`,
      openedAt: active?.openedAt || m.sinceTs,
      openedBy: active?.openedBy || staff?.name || 'Staff',
      closedAt: Date.now(),
      closedBy: staff?.name || 'Staff',
      openingFloatUsd: m.openingFloatUsd,
      openingFloatKhr: m.openingFloatKhr,
      orderCount: m.orderCount,
      voidCount: m.voidCount,
      totalSalesUsd: m.totalSalesUsd,
      cashSalesUsd: m.cashSalesUsd,
      cashSalesKhr: m.cashSalesKhr,
      khqrSalesUsd: m.khqrSalesUsd,
      cardSalesUsd: m.cardSalesUsd,
      discountTotalUsd: m.discountTotalUsd,
      expectedUsd: m.expectedUsd,
      expectedKhr: m.expectedKhr,
      countedUsd: cUsd,
      countedKhr: cKhr,
      diffUsd: Number((cUsd - m.expectedUsd).toFixed(2)),
      diffKhr: Math.round(cKhr - m.expectedKhr),
      note: String(note || '').trim(),
    };

    if (!Array.isArray(this.state.shiftHistory)) this.state.shiftHistory = [];
    this.state.shiftHistory.unshift(closedShift);
    this.state.shiftHistory = this.state.shiftHistory.slice(0, 60);
    this.state.activeShift = null;
    notifyTelegramShiftClosed(closedShift, this.state.settings);
    this.syncStaffMetaToCloud();
    this.emit();
    return closedShift;
  }

  // ---------- Customer Loyalty Stamps (Phone Number Lookup) ----------
  findLoyaltyMember(phone) {
    const clean = String(phone || '').replace(/[^\d+]/g, '');
    if (!clean) return null;
    return (this.state.loyaltyMembers || []).find((m) => m.phone === clean) || null;
  }

  attachLoyaltyMember(phone, name = '') {
    const clean = String(phone || '').replace(/[^\d+]/g, '');
    if (clean.length < 6) return { ok: false, error: 'Enter a valid phone number (6+ digits).' };
    let member = this.findLoyaltyMember(clean);
    if (!member) {
      member = {
        phone: clean,
        name: String(name || '').trim(),
        stamps: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        lastVisitAt: Date.now(),
      };
      this.state.loyaltyMembers.unshift(member);
      this.syncStaffMetaToCloud();
    } else if (name && !member.name) {
      member.name = String(name).trim();
      this.syncStaffMetaToCloud();
    }
    this.ui.memberPhone = clean;
    this.ui.loyaltyRedeem = false;
    this.broadcastCustomerDisplay();
    this.emit();
    return { ok: true, member };
  }

  detachLoyaltyMember() {
    this.ui.memberPhone = '';
    this.ui.loyaltyRedeem = false;
    this.broadcastCustomerDisplay();
    this.emit(false);
  }

  toggleLoyaltyRedeem() {
    const member = this.findLoyaltyMember(this.ui.memberPhone);
    const target = Math.max(2, Number(this.state.settings.loyaltyTarget) || 10);
    if (!member || (member.stamps || 0) < target) {
      this.ui.loyaltyRedeem = false;
      this.emit(false);
      return false;
    }
    this.ui.loyaltyRedeem = !this.ui.loyaltyRedeem;
    this.broadcastCustomerDisplay();
    this.emit(false);
    return this.ui.loyaltyRedeem;
  }

  // ---------- Recipe COGS & Gross Profit Calculation ----------
  computeItemCogs(menuItem) {
    if (!menuItem || !Array.isArray(menuItem.recipe) || menuItem.recipe.length === 0) return 0;
    return menuItem.recipe.reduce((sum, r) => {
      const ing = this.state.ingredients.find((x) => x.id === r.ingredientId);
      if (!ing) return sum;
      return sum + (Number(ing.unitCost) || 0) * (Number(r.qty) || 0);
    }, 0);
  }

  // ---------- Super-Admin Dynamic Merchant Feature Entitlements ----------
  verifySuperAdminPin(pin) {
    return String(pin || '').trim() === String(this.state.superAdminPin || '777777');
  }

  setSuperAdminPin(newPin) {
    const clean = String(newPin || '').replace(/\D/g, '').slice(0, 8);
    if (clean.length < 4) return { ok: false, error: 'Master PIN must be 4–8 digits.' };
    this.state.superAdminPin = clean;
    this.syncStaffMetaToCloud();
    this.emit();
    return { ok: true };
  }

  setMerchantFeature(featureId, enabled) {
    if (featureId === 'pos' || featureId === 'settings') return;
    this.state.merchantFeatures = {
      ...(this.state.merchantFeatures || createDefaultFeatures()),
      [featureId]: Boolean(enabled),
    };
    if (!enabled && this.ui.route === featureId) {
      this.ui.route = 'pos';
    }
    this.syncStaffMetaToCloud();
    this.emit();
  }

  applyPlanPreset(planId) {
    const preset = PLAN_PRESETS[planId];
    if (!preset) return;
    this.state.merchantFeatures = { ...preset.features };
    if (!this.hasFeature(this.ui.route)) {
      this.ui.route = 'pos';
    }
    this.syncStaffMetaToCloud();
    this.emit();
  }

  updateSettings(partial) {
    this.state.settings = {
      ...this.state.settings,
      ...partial,
      staffRoster: this.state.staff,
      rolePermissions: this.state.rolePermissions || {},
      attendanceLogs: (this.state.attendance || []).slice(0, 500),
      merchantFeatures: this.state.merchantFeatures || createDefaultFeatures(),
      superAdminPin: this.state.superAdminPin || '777777',
      activeShift: this.state.activeShift || null,
      shiftHistory: (this.state.shiftHistory || []).slice(0, 60),
      loyaltyMembers: (this.state.loyaltyMembers || []).slice(0, 500),
    };
    cloudSync.syncSettings(this.state.settings);
    this.emit();
  }
}

export const store = new PosStore();
