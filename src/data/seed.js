// Demo seed data tailored for a Cambodian café & restaurant POS (inspired by MPOS)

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

  const categories = [
    { id: 'coffee', icon: 'coffee', tone: 'tone-coffee', name: { en: 'Coffee', km: 'កាហ្វេ', zh: '咖啡' } },
    { id: 'tea', icon: 'cup', tone: 'tone-tea', name: { en: 'Tea & Soda', km: 'តែ និង សូដា', zh: '茶饮苏打' } },
    { id: 'mains', icon: 'bowl', tone: 'tone-mains', name: { en: 'Main Dishes', km: 'ម្ហូបចម្បង', zh: '主菜' } },
    { id: 'snacks', icon: 'snack', tone: 'tone-snacks', name: { en: 'Appetizers', km: 'អាហារសម្រន់', zh: '小吃' } },
    { id: 'bakery', icon: 'cake', tone: 'tone-bakery', name: { en: 'Bakery & Dessert', km: 'នំ និង បង្អែម', zh: '烘焙甜品' } },
  ];

  const ingredients = [
    { id: 'ing_coffee', name: { en: 'Roasted Coffee Beans', km: 'គ្រាប់កាហ្វេលីង', zh: '烘焙咖啡豆' }, unit: 'g', stock: 2400, reorderAt: 500, unitCost: 0.018, supplierId: 'sup_1' },
    { id: 'ing_milk', name: { en: 'Fresh Milk', km: 'ទឹកដោះគោស្រស់', zh: '鲜牛奶' }, unit: 'ml', stock: 4800, reorderAt: 1500, unitCost: 0.0022, supplierId: 'sup_2' },
    { id: 'ing_condmilk', name: { en: 'Condensed Milk', km: 'ទឹកដោះគោខាប់', zh: '炼乳' }, unit: 'ml', stock: 950, reorderAt: 600, unitCost: 0.0035, supplierId: 'sup_2' },
    { id: 'ing_matcha', name: { en: 'Matcha Powder', km: 'ម្សៅម៉ាត់ឆា', zh: '抹茶粉' }, unit: 'g', stock: 160, reorderAt: 200, unitCost: 0.09, supplierId: 'sup_1' },
    { id: 'ing_passion', name: { en: 'Passion Fruit Puree', km: 'ទឹកផ្លែផាសិន', zh: '百香果酱' }, unit: 'ml', stock: 1100, reorderAt: 350, unitCost: 0.008, supplierId: 'sup_3' },
    { id: 'ing_fish', name: { en: 'Snakehead Fish Fillet', km: 'សាច់ត្រីរ៉ស់', zh: '黑鱼片' }, unit: 'g', stock: 1850, reorderAt: 800, unitCost: 0.011, supplierId: 'sup_3' },
    { id: 'ing_beef', name: { en: 'Beef Tenderloin', km: 'សាច់គោផុយ', zh: '牛里脊' }, unit: 'g', stock: 720, reorderAt: 900, unitCost: 0.014, supplierId: 'sup_3' },
    { id: 'ing_rice', name: { en: 'Jasmine Rice', km: 'អង្ករផ្កាម្លិះ', zh: '茉莉香米' }, unit: 'g', stock: 9200, reorderAt: 2000, unitCost: 0.0014, supplierId: 'sup_3' },
    { id: 'ing_coconut', name: { en: 'Coconut Cream', km: 'ខ្ទិះដូង', zh: '椰浆' }, unit: 'ml', stock: 2200, reorderAt: 600, unitCost: 0.004, supplierId: 'sup_2' },
    { id: 'ing_roll', name: { en: 'Spring Roll Wrapper', km: 'សំបកចៃយ៉', zh: '春卷皮' }, unit: 'pcs', stock: 140, reorderAt: 40, unitCost: 0.08, supplierId: 'sup_2' },
    { id: 'ing_pork', name: { en: 'Minced Pork', km: 'សាច់ជ្រូកចិញ្ច្រាំ', zh: '猪肉末' }, unit: 'g', stock: 1600, reorderAt: 500, unitCost: 0.007, supplierId: 'sup_3' },
    { id: 'ing_noodle', name: { en: 'Khmer Rice Noodles', km: 'នំបញ្ចុក', zh: '柬式米粉' }, unit: 'g', stock: 1900, reorderAt: 600, unitCost: 0.0025, supplierId: 'sup_3' },
    { id: 'ing_flour', name: { en: 'Pastry Flour & Butter', km: 'ម្សៅនំ និង ប៊័រ', zh: '黄油面粉' }, unit: 'g', stock: 1200, reorderAt: 400, unitCost: 0.006, supplierId: 'sup_2' },
    { id: 'ing_mango', name: { en: 'Ripe Mango', km: 'ស្វាយទុំ', zh: '熟芒果' }, unit: 'g', stock: 140, reorderAt: 500, unitCost: 0.005, supplierId: 'sup_3' },
  ];

  const suppliers = [
    { id: 'sup_1', name: 'Mekong Roasters Co.', contact: 'Dara Sok', phone: '+855 12 441 802', leadTime: '1 day', items: 'Coffee beans, Matcha' },
    { id: 'sup_2', name: 'Phnom Penh Dairy & Dry', contact: 'Sreymom Lim', phone: '+855 16 778 210', leadTime: 'Same day', items: 'Milk, Coconut cream, Pastry' },
    { id: 'sup_3', name: 'Orussey Fresh Market', contact: 'Vannak Heng', phone: '+855 11 903 445', leadTime: 'Daily 6AM', items: 'Beef, Fish, Rice, Produce' },
  ];

  const drinkMods = [
    {
      id: 'size',
      label: { en: 'Size', km: 'ទំហំ', zh: '杯型' },
      options: [
        { id: 'reg', label: { en: 'Regular', km: 'ធម្មតា', zh: '中杯' }, delta: 0 },
        { id: 'lrg', label: { en: 'Large', km: 'ធំ', zh: '大杯' }, delta: 0.5 },
      ],
    },
    {
      id: 'sugar',
      label: { en: 'Sugar', km: 'ជាតិស្ករ', zh: '甜度' },
      options: [
        { id: 's100', label: { en: '100%', km: '100%', zh: '全糖' }, delta: 0 },
        { id: 's50', label: { en: '50%', km: '50%', zh: '半糖' }, delta: 0 },
        { id: 's25', label: { en: '25%', km: '25%', zh: '微糖' }, delta: 0 },
        { id: 's0', label: { en: '0%', km: '0%', zh: '无糖' }, delta: 0 },
      ],
    },
    {
      id: 'ice',
      label: { en: 'Ice', km: 'ទឹកកក', zh: '冰量' },
      options: [
        { id: 'normal', label: { en: 'Normal Ice', km: 'ទឹកកកធម្មតា', zh: '正常冰' }, delta: 0 },
        { id: 'less', label: { en: 'Less Ice', km: 'ទឹកកកតិច', zh: '少冰' }, delta: 0 },
        { id: 'hot', label: { en: 'Hot', km: 'ក្តៅ', zh: '热饮' }, delta: 0 },
      ],
    },
  ];

  const foodMods = [
    {
      id: 'spice',
      label: { en: 'Spice Level', km: 'កម្រិតហឹរ', zh: '辣度' },
      options: [
        { id: 'mild', label: { en: 'Mild', km: 'មិនហឹរ', zh: '不辣' }, delta: 0 },
        { id: 'med', label: { en: 'Medium', km: 'ហឹរល្មម', zh: '微辣' }, delta: 0 },
        { id: 'hot', label: { en: 'Spicy', km: 'ហឹរខ្លាំង', zh: '重辣' }, delta: 0 },
      ],
    },
    {
      id: 'addon',
      label: { en: 'Add-on', km: 'បន្ថែម', zh: '加料' },
      options: [
        { id: 'none', label: { en: 'None', km: 'អត់ទេ', zh: '无' }, delta: 0 },
        { id: 'egg', label: { en: '+ Fried Egg', km: '+ ពងទាចៀន', zh: '+ 煎蛋' }, delta: 0.75 },
        { id: 'rice', label: { en: '+ Extra Rice', km: '+ បាយបន្ថែម', zh: '+ 加米饭' }, delta: 0.5 },
      ],
    },
  ];

  const menu = [
    {
      id: 'item_latte',
      code: 'CF-01',
      categoryId: 'coffee',
      station: 'bar',
      price: 2.5,
      image: './images/iced_latte.jpg',
      name: { en: 'Iced Khmer Coffee Latte', km: 'កាហ្វេទឹកដោះគោទឹកកក', zh: '柬式冰炼乳拿铁' },
      modifierGroups: drinkMods,
      recipe: [
        { ingredientId: 'ing_coffee', qty: 18 },
        { ingredientId: 'ing_milk', qty: 120 },
        { ingredientId: 'ing_condmilk', qty: 30 },
      ],
    },
    {
      id: 'item_americano',
      code: 'CF-02',
      categoryId: 'coffee',
      station: 'bar',
      price: 2.0,
      image: '',
      name: { en: 'Iced Americano', km: 'អាមេរិកាណូទឹកកក', zh: '冰美式咖啡' },
      modifierGroups: drinkMods,
      recipe: [{ ingredientId: 'ing_coffee', qty: 18 }],
    },
    {
      id: 'item_palm_coffee',
      code: 'CF-03',
      categoryId: 'coffee',
      station: 'bar',
      price: 2.75,
      image: '',
      name: { en: 'Palm Sugar Espresso', km: 'កាហ្វេស្ករត្នោត', zh: '棕榈糖拿铁' },
      modifierGroups: drinkMods,
      recipe: [
        { ingredientId: 'ing_coffee', qty: 18 },
        { ingredientId: 'ing_milk', qty: 140 },
      ],
    },
    {
      id: 'item_matcha',
      code: 'TE-01',
      categoryId: 'tea',
      station: 'bar',
      price: 3.25,
      image: './images/matcha_latte.jpg',
      name: { en: 'Iced Matcha Latte', km: 'តែបៃតងម៉ាត់ឆាឡាតេ', zh: '冰宇治抹茶拿铁' },
      modifierGroups: drinkMods,
      recipe: [
        { ingredientId: 'ing_matcha', qty: 8 },
        { ingredientId: 'ing_milk', qty: 180 },
      ],
    },
    {
      id: 'item_passion',
      code: 'TE-02',
      categoryId: 'tea',
      station: 'bar',
      price: 2.5,
      image: '',
      name: { en: 'Passion Fruit Soda', km: 'សូដាផ្លែផាសិន', zh: '百香果气泡苏打' },
      modifierGroups: drinkMods.slice(0, 2),
      recipe: [{ ingredientId: 'ing_passion', qty: 45 }],
    },
    {
      id: 'item_lemontea',
      code: 'TE-03',
      categoryId: 'tea',
      station: 'bar',
      price: 1.75,
      image: '',
      name: { en: 'Honey Lemon Iced Tea', km: 'តែក្រូចឆ្មារទឹកឃ្មុំ', zh: '蜂蜜柠檬冰茶' },
      modifierGroups: drinkMods,
      recipe: [],
    },
    {
      id: 'item_amok',
      code: 'MN-01',
      categoryId: 'mains',
      station: 'kitchen',
      price: 6.5,
      image: './images/fish_amok.jpg',
      name: { en: 'Fish Amok (Steamed)', km: 'អាម៉ុកត្រី', zh: '传统阿莫克蒸鱼' },
      modifierGroups: foodMods,
      recipe: [
        { ingredientId: 'ing_fish', qty: 180 },
        { ingredientId: 'ing_coconut', qty: 120 },
        { ingredientId: 'ing_rice', qty: 150 },
      ],
    },
    {
      id: 'item_loklak',
      code: 'MN-02',
      categoryId: 'mains',
      station: 'kitchen',
      price: 6.75,
      image: '',
      name: { en: 'Beef Lok Lak', km: 'ឡុកឡាក់សាច់គោ', zh: '柬式黑椒牛肉饭' },
      modifierGroups: foodMods,
      recipe: [
        { ingredientId: 'ing_beef', qty: 160 },
        { ingredientId: 'ing_rice', qty: 160 },
      ],
    },
    {
      id: 'item_noodles',
      code: 'MN-03',
      categoryId: 'mains',
      station: 'kitchen',
      price: 4.5,
      image: '',
      name: { en: 'Num Banh Chok Curry', km: 'នំបញ្ចុកសម្លរប្រហើរ', zh: '柬式青咖喱米粉' },
      modifierGroups: foodMods.slice(0, 1),
      recipe: [
        { ingredientId: 'ing_noodle', qty: 180 },
        { ingredientId: 'ing_fish', qty: 80 },
      ],
    },
    {
      id: 'item_friedrice',
      code: 'MN-04',
      categoryId: 'mains',
      station: 'kitchen',
      price: 4.75,
      image: '',
      name: { en: 'Kampot Pepper Fried Rice', km: 'បាយឆាម្រេចកំពត', zh: '贡布黑胡椒炒饭' },
      modifierGroups: foodMods,
      recipe: [
        { ingredientId: 'ing_rice', qty: 180 },
        { ingredientId: 'ing_pork', qty: 90 },
      ],
    },
    {
      id: 'item_rolls',
      code: 'SN-01',
      categoryId: 'snacks',
      station: 'kitchen',
      price: 3.5,
      image: '',
      name: { en: 'Crispy Spring Rolls (4 pcs)', km: 'ចៃយ៉បំពង (៤ ដុំ)', zh: '脆皮春卷 (4件)' },
      modifierGroups: [],
      recipe: [
        { ingredientId: 'ing_roll', qty: 4 },
        { ingredientId: 'ing_pork', qty: 80 },
      ],
    },
    {
      id: 'item_wings',
      code: 'SN-02',
      categoryId: 'snacks',
      station: 'kitchen',
      price: 4.25,
      image: '',
      name: { en: 'Lemongrass Chicken Wings', km: 'ស្លាបមាន់បំពងគល់ស្លឹកគ្រៃ', zh: '香茅炸鸡翅' },
      modifierGroups: foodMods.slice(0, 1),
      recipe: [],
    },
    {
      id: 'item_croissant',
      code: 'BK-01',
      categoryId: 'bakery',
      station: 'bar',
      price: 2.5,
      image: '',
      name: { en: 'Butter Croissant', km: 'នំក្រូសង់ប៊័រ', zh: '法式黄油可颂' },
      modifierGroups: [],
      recipe: [{ ingredientId: 'ing_flour', qty: 90 }],
    },
    {
      id: 'item_mango',
      code: 'BK-02',
      categoryId: 'bakery',
      station: 'kitchen',
      price: 3.75,
      image: '',
      name: { en: 'Mango Sticky Rice', km: 'បាយដំណើបស្វាយទុំ', zh: '芒果糯米饭' },
      modifierGroups: [],
      recipe: [
        { ingredientId: 'ing_mango', qty: 120 },
        { ingredientId: 'ing_coconut', qty: 60 },
        { ingredientId: 'ing_rice', qty: 100 },
      ],
    },
  ];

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

  // Two active kitchen orders (1 QR self-order, 1 dine-in preparing)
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
      subtotal: 12.25,
      tax: 0,
      serviceCharge: 0,
      total: 12.25,
      items: [
        { key: 'l1', itemId: 'item_amok', name: { en: 'Fish Amok (Steamed)', km: 'អាម៉ុកត្រី', zh: '传统阿莫克蒸鱼' }, qty: 1, unitPrice: 6.5, station: 'kitchen', mods: ['Medium'], note: '', done: false },
        { key: 'l2', itemId: 'item_matcha', name: { en: 'Iced Matcha Latte', km: 'តែបៃតងម៉ាត់ឆាឡាតេ', zh: '冰宇治抹茶拿铁' }, qty: 1, unitPrice: 3.25, station: 'bar', mods: ['50%', 'Less Ice'], note: '', done: false },
        { key: 'l3', itemId: 'item_latte', name: { en: 'Iced Khmer Coffee Latte', km: 'កាហ្វេទឹកដោះគោទឹកកក', zh: '柬式冰炼乳拿铁' }, qty: 1, unitPrice: 2.5, station: 'bar', mods: ['50%'], note: '', done: false },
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
      subtotal: 15.0,
      tax: 0,
      serviceCharge: 0,
      total: 15.0,
      items: [
        { key: 'l4', itemId: 'item_loklak', name: { en: 'Beef Lok Lak', km: 'ឡុកឡាក់សាច់គោ', zh: '柬式黑椒牛肉饭' }, qty: 1, unitPrice: 6.75, station: 'kitchen', mods: ['+ Fried Egg'], note: '', done: true },
        { key: 'l5', itemId: 'item_rolls', name: { en: 'Crispy Spring Rolls (4 pcs)', km: 'ចៃយ៉បំពង (៤ ដុំ)', zh: '脆皮春卷 (4件)' }, qty: 1, unitPrice: 3.5, station: 'kitchen', mods: [], note: '', done: false },
        { key: 'l6', itemId: 'item_passion', name: { en: 'Passion Fruit Soda', km: 'សូដាផ្លែផាសិន', zh: '百香果气泡苏打' }, qty: 1, unitPrice: 2.5, station: 'bar', mods: ['50%'], note: '', done: true },
        { key: 'l7', itemId: 'item_americano', name: { en: 'Iced Americano', km: 'អាមេរិកាណូទឹកកក', zh: '冰美式咖啡' }, qty: 1, unitPrice: 2.0, station: 'bar', mods: ['0%'], note: '', done: false },
      ],
    },
  ];

  // Historical completed orders across past 7 days so analytics charts feel realistic immediately
  const sampleCombos = [
    { method: 'khqr', items: [['item_latte', 2], ['item_croissant', 1]] },
    { method: 'cash', items: [['item_amok', 1], ['item_passion', 2]] },
    { method: 'aba', items: [['item_loklak', 1], ['item_matcha', 1], ['item_rolls', 1]] },
    { method: 'card', items: [['item_noodles', 2], ['item_lemontea', 2]] },
    { method: 'khqr', items: [['item_friedrice', 1], ['item_latte', 1], ['item_mango', 1]] },
    { method: 'cash', items: [['item_americano', 2], ['item_wings', 1]] },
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
    { id: 'sl_1', ts: now - 3 * hour, ingredientId: 'ing_coffee', delta: 1000, reason: 'PO #204 Restock', by: 'Rathana Lim' },
    { id: 'sl_2', ts: now - 2 * hour, ingredientId: 'ing_fish', delta: 1500, reason: 'Morning Market Delivery', by: 'Rathana Lim' },
    { id: 'sl_3', ts: now - 30 * 60 * 1000, ingredientId: 'ing_beef', delta: -320, reason: 'Order #1038 Recipe Deduction', by: 'System' },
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
