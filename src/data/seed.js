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
    { id: 't2', code: 'T2', zone: 'Indoor', seats: 4, status: 'available', activeOrderId: null },
    { id: 't3', code: 'T3', zone: 'Indoor', seats: 4, status: 'available', activeOrderId: null },
    { id: 't4', code: 'T4', zone: 'Indoor', seats: 6, status: 'available', activeOrderId: null },
    { id: 't5', code: 'G1', zone: 'Garden', seats: 4, status: 'available', activeOrderId: null },
    { id: 't6', code: 'G2', zone: 'Garden', seats: 4, status: 'available', activeOrderId: null },
    { id: 't7', code: 'G3', zone: 'Garden', seats: 2, status: 'available', activeOrderId: null },
    { id: 't8', code: 'V1', zone: 'VIP', seats: 8, status: 'available', activeOrderId: null },
  ];

  const staff = [
    { id: 'st_owner', name: 'Sokha Chen', role: 'owner', pin: '1111', shiftStart: now },
    { id: 'st_mgr', name: 'Rathana Lim', role: 'manager', pin: '2222', shiftStart: now },
    { id: 'st_cash', name: 'Sreyneath Keo', role: 'cashier', pin: '3333', shiftStart: now },
    { id: 'st_kit', name: 'Bora Pich', role: 'kitchen', pin: '4444', shiftStart: now },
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
    orders: [],
    heldOrders: [],
    stockLogs: [],
    nextOrderSeq: 1001,
  };
}
