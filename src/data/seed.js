// Default seed data tailored for 7Teen Café (Phnom Penh, Cambodia)
import { createSevenTeenMenu, SEVEN_TEEN_CATEGORIES } from './sevenTeenMenu.js';

export const ROLE_PERMISSIONS = {
  owner: {
    label: { en: 'Owner / Admin', km: 'ម្ចាស់ហាង', zh: '店主' },
    color: '#1371B8',
    tabs: ['pos', 'orders', 'tables', 'kitchen', 'inventory', 'menu', 'analytics', 'staff', 'settings'],
    canVoid: true,
    canDiscount: true,
    canManageInventory: true,
    canManageMenu: true,
  },
  manager: {
    label: { en: 'Manager', km: 'អ្នកគ្រប់គ្រង', zh: '店长' },
    color: '#1d4ed8',
    tabs: ['pos', 'orders', 'tables', 'kitchen', 'inventory', 'menu', 'analytics', 'staff'],
    canVoid: true,
    canDiscount: true,
    canManageInventory: true,
    canManageMenu: true,
  },
  cashier: {
    label: { en: 'Cashier', km: 'អ្នកគិតលុយ', zh: '收银员' },
    color: '#b45309',
    tabs: ['pos', 'orders', 'tables', 'kitchen'],
    canVoid: false,
    canDiscount: true,
    canManageInventory: false,
    canManageMenu: false,
  },
  kitchen: {
    label: { en: 'Kitchen', km: 'ចុងភៅ', zh: '后厨' },
    color: '#be123c',
    tabs: ['kitchen'],
    canVoid: false,
    canDiscount: false,
    canManageInventory: false,
    canManageMenu: false,
  },
};

export function createSeedState() {
  const now = Date.now();
  const hour = 3600 * 1000;
  const day = 24 * hour;

  const settings = {
    storeName: '7Teen Café',
    storeAddress: 'St 360, BKK1, Phnom Penh',
    storePhone: '+855 11 223 319',
    exchangeRate: 4100,
    vatRate: 0,
    serviceRate: 0,
    receiptFooter: 'Wi-Fi: 7TeenGuest / 88888888\nThank you! Come again soon.',
    bakongId: '7teen@aba',
    abaMerchant: '7TEEN-BKK1-001',
    khqrRawPayload: '',
    khqrImage: '',
    abaRawPayload: '',
    abaQrImage: '',
    soundAlerts: true,
    autoDeduct: true,
    openingFloatUsd: 100,
    openingFloatKhr: 200000,
  };

  const categories = SEVEN_TEEN_CATEGORIES.map((c) => ({ ...c, name: { ...c.name } }));

  const ingredients = [
    { id: 'ing_coffee', name: { en: 'Roasted Coffee Beans', km: 'គ្រាប់កាហ្វេលីង', zh: '烘焙咖啡豆' }, unit: 'g', stock: 2400, reorderAt: 500, unitCost: 0.018, supplierId: 'sup_1' },
    { id: 'ing_milk', name: { en: 'Fresh Milk', km: 'ទឹកដោះគោស្រស់', zh: '鲜牛奶' }, unit: 'ml', stock: 4800, reorderAt: 1500, unitCost: 0.0022, supplierId: 'sup_2' },
    { id: 'ing_condmilk', name: { en: 'Condensed Milk', km: 'ទឹកដោះគោខាប់', zh: '炼乳' }, unit: 'ml', stock: 950, reorderAt: 600, unitCost: 0.0035, supplierId: 'sup_2' },
    { id: 'ing_matcha', name: { en: 'Matcha Powder', km: 'ម្សៅម៉ាត់ឆា', zh: '抹茶粉' }, unit: 'g', stock: 160, reorderAt: 200, unitCost: 0.09, supplierId: 'sup_1' },
    { id: 'ing_passion', name: { en: 'Passion Fruit Puree', km: 'ទឹកផ្លែផាសិន', zh: '百香果酱' }, unit: 'ml', stock: 1100, reorderAt: 350, unitCost: 0.008, supplierId: 'sup_3' },
    { id: 'ing_coconut', name: { en: 'Coconut Water & Cream', km: 'ទឹកដូង និង ខ្ទិះដូង', zh: '椰子水与椰浆' }, unit: 'ml', stock: 2200, reorderAt: 600, unitCost: 0.004, supplierId: 'sup_2' },
    { id: 'ing_tea_red', name: { en: 'Red Tea Leaves', km: 'ស្លឹកតែក្រហម', zh: '红茶叶' }, unit: 'g', stock: 1200, reorderAt: 300, unitCost: 0.012, supplierId: 'sup_1' },
    { id: 'ing_tea_green', name: { en: 'Green Tea Leaves', km: 'ស្លឹកតែបៃតង', zh: '绿茶叶' }, unit: 'g', stock: 1100, reorderAt: 300, unitCost: 0.012, supplierId: 'sup_1' },
    { id: 'ing_strawberry', name: { en: 'Strawberry Puree', km: 'ទឹកស្ត្របឺរី', zh: '草莓果酱' }, unit: 'ml', stock: 950, reorderAt: 300, unitCost: 0.009, supplierId: 'sup_3' },
    { id: 'ing_yuzu', name: { en: 'Yuzu Honey Syrup', km: 'ទឹកឃ្មុំយូហ្ស៊ូ', zh: '柚子蜂蜜酱' }, unit: 'ml', stock: 800, reorderAt: 250, unitCost: 0.011, supplierId: 'sup_3' },
  ];

  const suppliers = [
    { id: 'sup_1', name: 'Mekong Roasters Co.', contact: 'Dara Sok', phone: '+855 12 441 802', leadTime: '1 day', items: 'Coffee beans, Matcha, Tea' },
    { id: 'sup_2', name: 'Phnom Penh Dairy & Dry', contact: 'Sreymom Lim', phone: '+855 16 778 210', leadTime: 'Same day', items: 'Fresh milk, Condensed milk, Coconut' },
    { id: 'sup_3', name: 'Orussey Fruit & Syrup', contact: 'Vannak Heng', phone: '+855 11 903 445', leadTime: 'Daily 6AM', items: 'Passion, Strawberry, Lemon, Yuzu' },
  ];

  const menu = createSevenTeenMenu();

  const tables = [
    { id: 't1', code: 'T1', zone: 'Indoor', seats: 2, status: 'available', activeOrderId: null },
    { id: 't2', code: 'T2', zone: 'Indoor', seats: 4, status: 'occupied', activeOrderId: 'ord_live_1' },
    { id: 't3', code: 'T3', zone: 'Indoor', seats: 4, status: 'available', activeOrderId: null },
    { id: 't4', code: 'T4', zone: 'Indoor', seats: 6, status: 'billing', activeOrderId: 'ord_live_2' },
    { id: 't5', code: 'G1', zone: 'Garden', seats: 4, status: 'available', activeOrderId: null },
    { id: 't6', code: 'G2', zone: 'Garden', seats: 4, status: 'reserved', activeOrderId: null },
    { id: 't7', code: 'G3', zone: 'Garden', seats: 2, status: 'available', activeOrderId: null },
    { id: 't8', code: 'V1', zone: 'VIP', seats: 8, status: 'available', activeOrderId: null },
  ];

  const staff = [
    { id: 'st_owner', name: 'Sokha Chen', role: 'owner', pin: '1111', shiftStart: now - 4 * hour },
    { id: 'st_mgr', name: 'Rathana Lim', role: 'manager', pin: '2222', shiftStart: now - 4 * hour },
    { id: 'st_cash', name: 'Sreyneath Keo', role: 'cashier', pin: '3333', shiftStart: now - 3 * hour },
    { id: 'st_kit', name: 'Bora Pich', role: 'kitchen', pin: '4444', shiftStart: now - 4 * hour },
  ];

  // Two active bar orders using real 7Teen Café drinks
  const liveOrders = [
    {
      id: 'ord_live_1',
      orderNo: '1041',
      source: 'qr',
      orderType: 'dineIn',
      tableCode: 'T2',
      cashierName: 'QR Self-Order',
      status: 'open',
      kitchenStatus: 'pending',
      paymentStatus: 'unpaid',
      createdAt: now - 4 * 60 * 1000,
      discountUsd: 0,
      subtotal: 4.75,
      tax: 0,
      serviceCharge: 0,
      total: 4.75,
      items: [
        { key: 'l1', itemId: 'st_7teen_cafe', name: { en: '7Teen Cafe', km: 'កាហ្វេ 7Teen', zh: '7Teen 招牌咖啡' }, qty: 1, unitPrice: 1.5, station: 'bar', mods: ['50%', 'Less Ice'], note: '', done: false },
        { key: 'l2', itemId: 'st_matcha_latte', name: { en: 'Matcha Latte', km: 'ម៉ាត់ឆាឡាតេ', zh: '抹茶拿铁' }, qty: 1, unitPrice: 1.75, station: 'bar', mods: ['50%', 'Less Ice'], note: '', done: false },
        { key: 'l3', itemId: 'st_honey_lemon_tea', name: { en: 'Honey Lemon Tea', km: 'តែក្រូចឆ្មារទឹកឃ្មុំ', zh: '蜂蜜柠檬茶' }, qty: 1, unitPrice: 1.5, station: 'bar', mods: ['70%'], note: '', done: false },
      ],
    },
    {
      id: 'ord_live_2',
      orderNo: '1042',
      source: 'pos',
      orderType: 'dineIn',
      tableCode: 'T4',
      cashierName: 'Sreyneath Keo',
      status: 'open',
      kitchenStatus: 'preparing',
      paymentStatus: 'unpaid',
      createdAt: now - 11 * 60 * 1000,
      discountUsd: 0,
      subtotal: 6.25,
      tax: 0,
      serviceCharge: 0,
      total: 6.25,
      items: [
        { key: 'l4', itemId: 'st_strawberry_cloud_latte', name: { en: 'Strawberry Cloud Latte', km: 'ស្ត្របឺរីក្លោដឡាតេ', zh: '草莓云朵拿铁' }, qty: 1, unitPrice: 1.75, station: 'bar', mods: ['50%'], note: '', done: true },
        { key: 'l5', itemId: 'st_ice_latte', name: { en: 'Ice Latte', km: 'ឡាតេទឹកកក', zh: '冰拿铁' }, qty: 2, unitPrice: 1.5, station: 'bar', mods: ['50%'], note: '', done: false },
        { key: 'l6', itemId: 'st_cafe_oren', name: { en: 'Cafe Oren', km: 'កាហ្វេទឹកក្រូច', zh: '冰橙美式' }, qty: 1, unitPrice: 1.5, station: 'bar', mods: ['0%'], note: '', done: false },
      ],
    },
  ];

  // Historical completed orders across past 7 days using real 7Teen Café drinks
  const sampleCombos = [
    { method: 'khqr', items: [['st_7teen_cafe', 2], ['st_matcha_latte', 1]] },
    { method: 'cash', items: [['st_ice_latte', 2], ['st_red_milk_tea', 1]] },
    { method: 'aba', items: [['st_strawberry_cloud_latte', 1], ['st_pure_coconut_matcha', 1], ['st_ice_americano', 1]] },
    { method: 'card', items: [['st_honey_lemon_tea', 2], ['st_passion_tea', 2]] },
    { method: 'khqr', items: [['st_egg_coffee_cream', 1], ['st_salted_coffee_cream', 1], ['st_soda_yuzu', 1]] },
    { method: 'cash', items: [['st_green_milk_tea', 2], ['st_strawberry_soda_pop', 1]] },
  ];

  const menuMap = Object.fromEntries(menu.map((m) => [m.id, m]));
  const historical = [];
  let seq = 1001;
  for (let d = 6; d >= 0; d--) {
    const count = d === 0 ? 5 : 4 + (d % 3);
    for (let i = 0; i < count; i++) {
      const combo = sampleCombos[(d * 3 + i) % sampleCombos.length];
      const items = combo.items.map(([id, qty], idx) => {
        const m = menuMap[id];
        return {
          key: `h_${d}_${i}_${idx}`,
          itemId: m.id,
          name: m.name,
          qty,
          unitPrice: m.price,
          station: m.station,
          mods: [],
          note: '',
          done: true,
        };
      });
      const subtotal = items.reduce((s, it) => s + it.unitPrice * it.qty, 0);
      const tsBase = new Date(now - d * day);
      tsBase.setHours(9 + ((i * 2 + d) % 10), (i * 17) % 60, 0, 0);
      const createdAt = Math.min(now - 15 * 60 * 1000, tsBase.getTime());
      const paidUsd = combo.method === 'cash' && i % 2 === 0 ? Math.ceil(subtotal) : subtotal;
      const paidKhr = combo.method === 'cash' && i % 2 === 1 ? Math.ceil((subtotal * 4100) / 1000) * 1000 : 0;
      historical.push({
        id: `ord_h_${seq}`,
        orderNo: String(seq),
        source: i % 3 === 0 ? 'qr' : 'pos',
        orderType: i % 4 === 0 ? 'takeaway' : 'dineIn',
        tableCode: i % 4 === 0 ? null : tables[i % tables.length].code,
        cashierName: 'Sreyneath Keo',
        status: 'completed',
        kitchenStatus: 'served',
        paymentStatus: 'paid',
        paymentMethod: combo.method,
        tenderedUsd: combo.method === 'cash' && paidKhr === 0 ? paidUsd : 0,
        tenderedKhr: combo.method === 'cash' ? paidKhr : 0,
        changeUsd: 0,
        createdAt,
        paidAt: createdAt + 5 * 60 * 1000,
        discountUsd: 0,
        subtotal,
        tax: 0,
        serviceCharge: 0,
        total: subtotal,
        items,
      });
      seq++;
    }
  }

  const stockLogs = [
    { id: 'sl_1', ts: now - 3 * hour, ingredientId: 'ing_coffee', delta: 1000, reason: 'PO #204 Coffee Beans Restock', by: 'Rathana Lim' },
    { id: 'sl_2', ts: now - 2 * hour, ingredientId: 'ing_milk', delta: 2400, reason: 'Morning Dairy Delivery', by: 'Rathana Lim' },
    { id: 'sl_3', ts: now - 30 * 60 * 1000, ingredientId: 'ing_matcha', delta: -24, reason: 'Order #1038 Recipe Deduction', by: 'System' },
  ];

  return {
    lang: 'en',
    activeStaffId: 'st_owner',
    settings,
    categories,
    menu,
    ingredients,
    suppliers,
    tables,
    staff,
    orders: [...liveOrders, ...historical],
    heldOrders: [],
    stockLogs,
    nextOrderSeq: 1043,
  };
}
