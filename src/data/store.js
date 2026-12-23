// Reactive localStorage-backed state store for 7TeenPOS
import { createSeedState, ROLE_PERMISSIONS } from './seed.js';
import { playChime } from '../utils/sound.js';

const STORAGE_KEY = '7teenpos_state_v1';

class PosStore {
  constructor() {
    this.state = this.load();
    this.listeners = new Set();
    // Ephemeral UI state (cart, filters, current view)
    this.ui = {
      route: 'pos', // pos | tables | kitchen | inventory | menu | analytics | staff | settings | qrOrder
      qrTableCode: 'T1',
      activeCategory: 'all',
      searchQuery: '',
      orderType: 'dineIn',
      selectedTableCode: null,
      cart: [],
      discountPct: 0,
      kitchenStation: 'all',
      inventoryTab: 'ingredients',
      analyticsRange: '7d',
      mobileCartOpen: false,
    };
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.menu) && Array.isArray(parsed.orders)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to seed
    }
    return createSeedState();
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

  emit() {
    this.persist();
    this.listeners.forEach((fn) => fn(this.state, this.ui));
  }

  resetDemo() {
    this.state = createSeedState();
    this.ui.cart = [];
    this.ui.discountPct = 0;
    this.ui.selectedTableCode = null;
    this.ui.route = 'pos';
    this.emit();
  }

  // Helpers
  getActiveStaff() {
    return this.state.staff.find((s) => s.id === this.state.activeStaffId) || this.state.staff[0];
  }

  getPermissions(role) {
    return ROLE_PERMISSIONS[role || this.getActiveStaff()?.role] || ROLE_PERMISSIONS.cashier;
  }

  canAccessTab(tab) {
    return this.getPermissions().tabs.includes(tab);
  }

  getCartTotals(customCart = null, customDiscountPct = null) {
    const cart = customCart ?? this.ui.cart;
    const discountPct = customDiscountPct ?? this.ui.discountPct;
    const subtotal = cart.reduce((s, line) => s + line.unitPrice * line.qty, 0);
    const discountUsd = subtotal * ((Number(discountPct) || 0) / 100);
    const afterDiscount = Math.max(0, subtotal - discountUsd);
    const serviceCharge = afterDiscount * ((Number(this.state.settings.serviceRate) || 0) / 100);
    const tax = (afterDiscount + serviceCharge) * ((Number(this.state.settings.vatRate) || 0) / 100);
    const total = afterDiscount + serviceCharge + tax;
    return { subtotal, discountUsd, serviceCharge, tax, total };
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
    } else if (window.location.hash.startsWith('#order/')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    this.emit();
  }

  switchStaff(staffId) {
    const target = this.state.staff.find((s) => s.id === staffId);
    if (!target) return false;
    this.state.activeStaffId = target.id;
    const perms = this.getPermissions(target.role);
    if (!perms.tabs.includes(this.ui.route) && this.ui.route !== 'qrOrder') {
      this.ui.route = perms.tabs[0] || 'pos';
    }
    this.emit();
    return true;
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
    this.emit();
  }

  updateCartQty(key, delta) {
    const idx = this.ui.cart.findIndex((l) => l.key === key);
    if (idx === -1) return;
    this.ui.cart[idx].qty += delta;
    if (this.ui.cart[idx].qty <= 0) {
      this.ui.cart.splice(idx, 1);
    }
    this.emit();
  }

  clearCart() {
    this.ui.cart = [];
    this.ui.discountPct = 0;
    this.emit();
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
    this.ui.selectedTableCode = null;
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
    changes.forEach((used, ingredientId) => {
      const ing = this.state.ingredients.find((x) => x.id === ingredientId);
      if (!ing) return;
      ing.stock = Math.max(0, Number((ing.stock - used).toFixed(2)));
      this.state.stockLogs.unshift({
        id: `sl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ts: Date.now(),
        ingredientId,
        delta: -used,
        reason: `Order #${orderNo} Recipe Deduction`,
        by: 'System',
      });
    });
  }

  createOrder({ items, orderType, tableCode, source = 'pos', discountPct = 0, payment = null }) {
    const orderNo = String(this.state.nextOrderSeq++);
    const totals = this.getCartTotals(items, discountPct);
    const activeStaff = this.getActiveStaff();
    const order = {
      id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      orderNo,
      source,
      orderType,
      tableCode: orderType === 'dineIn' ? tableCode : null,
      cashierName: source === 'qr' ? 'QR Self-Order' : activeStaff.name,
      status: payment ? 'completed' : 'open',
      kitchenStatus: 'pending',
      paymentStatus: payment ? 'paid' : 'unpaid',
      paymentMethod: payment?.method || null,
      tenderedUsd: payment?.tenderedUsd || 0,
      tenderedKhr: payment?.tenderedKhr || 0,
      changeUsd: payment?.changeUsd || 0,
      createdAt: Date.now(),
      paidAt: payment ? Date.now() : null,
      discountUsd: totals.discountUsd,
      subtotal: totals.subtotal,
      tax: totals.tax,
      serviceCharge: totals.serviceCharge,
      total: totals.total,
      items: structuredClone(items),
    };

    this.state.orders.unshift(order);
    this.deductRecipesForItems(items, orderNo);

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
    if (order.tableCode) {
      const t = this.state.tables.find((x) => x.code === order.tableCode);
      if (t && t.activeOrderId === order.id) {
        t.status = 'available';
        t.activeOrderId = null;
      }
    }
    if (this.state.settings.soundAlerts) playChime('paid');
    this.emit();
    return order;
  }

  voidOrder(orderId) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;
    order.status = 'voided';
    order.kitchenStatus = 'served';
    if (order.tableCode) {
      const t = this.state.tables.find((x) => x.code === order.tableCode);
      if (t && t.activeOrderId === order.id) {
        t.status = 'available';
        t.activeOrderId = null;
      }
    }
    this.emit();
  }

  // Kitchen Display actions
  setKitchenStatus(orderId, status) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;
    order.kitchenStatus = status;
    this.emit();
  }

  toggleKitchenItemDone(orderId, itemKey) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;
    const item = order.items.find((i) => i.key === itemKey);
    if (!item) return;
    item.done = !item.done;
    this.emit();
  }

  // Table actions
  addTable(code, zone, seats) {
    if (!code || this.state.tables.some((t) => t.code === code)) return false;
    this.state.tables.push({
      id: `t_${Date.now()}`,
      code: code.toUpperCase(),
      zone: zone || 'Indoor',
      seats: Number(seats) || 4,
      status: 'available',
      activeOrderId: null,
    });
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
    this.emit();
  }

  // Inventory actions
  adjustIngredientStock(ingredientId, delta, reason) {
    const ing = this.state.ingredients.find((x) => x.id === ingredientId);
    if (!ing) return;
    ing.stock = Math.max(0, Number((ing.stock + Number(delta)).toFixed(2)));
    this.state.stockLogs.unshift({
      id: `sl_${Date.now()}`,
      ts: Date.now(),
      ingredientId,
      delta: Number(delta),
      reason: reason || (delta >= 0 ? 'Manual Stock In' : 'Manual Adjustment'),
      by: this.getActiveStaff().name,
    });
    this.emit();
  }

  addIngredient(data) {
    this.state.ingredients.push({
      id: `ing_${Date.now()}`,
      name: { en: data.name, km: data.name, zh: data.name },
      unit: data.unit || 'g',
      stock: Number(data.stock) || 0,
      reorderAt: Number(data.reorderAt) || 100,
      unitCost: Number(data.unitCost) || 0,
      supplierId: data.supplierId || this.state.suppliers[0]?.id || '',
    });
    this.emit();
  }

  // Menu CRUD (with custom photo upload support)
  saveMenuItem(itemData) {
    if (itemData.id) {
      const idx = this.state.menu.findIndex((m) => m.id === itemData.id);
      if (idx !== -1) {
        this.state.menu[idx] = { ...this.state.menu[idx], ...itemData };
      }
    } else {
      this.state.menu.push({
        ...itemData,
        id: `item_${Date.now()}`,
        modifierGroups: [],
      });
    }
    this.emit();
  }

  deleteMenuItem(itemId) {
    this.state.menu = this.state.menu.filter((m) => m.id !== itemId);
    this.emit();
  }

  updateSettings(partial) {
    this.state.settings = { ...this.state.settings, ...partial };
    this.emit();
  }
}

export const store = new PosStore();
