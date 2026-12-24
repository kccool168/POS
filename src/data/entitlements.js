// Dynamic Merchant Module & Feature Entitlements (Super-Admin Controlled)
// Allows the POS platform Super Admin to enable/disable specific tabs and features per merchant.

export const MERCHANT_MODULES = [
  // Core Navigation Screens
  { id: 'pos', type: 'tab', core: true, label: 'Cashier POS Register', desc: 'Core point-of-sale counter screen' },
  { id: 'orders', type: 'tab', core: false, label: 'Orders History & Reprint', desc: 'Past orders search, receipt reprint & audited void' },
  { id: 'tables', type: 'tab', core: false, label: 'Tables & Customer QR Menu', desc: 'Dine-in floor plan & scannable table QR self-ordering' },
  { id: 'kitchen', type: 'tab', core: false, label: 'Kitchen & Bar Display (KDS)', desc: 'Live ticket queue for kitchen & barista stations' },
  { id: 'inventory', type: 'tab', core: false, label: 'Inventory & Recipes', desc: 'Raw ingredient stock tracking & automatic recipe deduction' },
  { id: 'menu', type: 'tab', core: false, label: 'Menu & Toppings Manager', desc: 'Edit items, photos, recipes & paid add-ons/modifiers' },
  { id: 'analytics', type: 'tab', core: false, label: 'Sales Reports & Charts', desc: 'Revenue trends, payment mix & CSV export' },
  { id: 'staff', type: 'tab', core: false, label: 'Staff, Attendance & Shifts', desc: 'PIN roles, clock-in/out timesheet & shift handover' },
  { id: 'settings', type: 'tab', core: true, label: 'System Settings', desc: 'Printer, store profile, cloud sync & updates' },
  // Premium Feature Flags
  { id: 'abaKhqr', type: 'feature', core: false, label: 'Zero-Fee ABA / KHQR', desc: 'Dynamic auto-amount ABA & Bakong EMVCo QR checkout' },
  { id: 'loyalty', type: 'feature', core: false, label: 'Customer Loyalty Stamps', desc: 'Phone-based Buy N Get 1 Free stamp rewards' },
  { id: 'shiftZReport', type: 'feature', core: false, label: 'Shift Open/Close & 80mm Z-Report', desc: 'Cash drawer audit (over/short) & printable Z-Report' },
  { id: 'profitCogs', type: 'feature', core: false, label: 'Profit & Recipe COGS Margin', desc: 'Real gross profit & ingredient cost margin analytics' },
  { id: 'cupLabels', type: 'feature', core: false, label: 'Drink Cup Sticker Labels', desc: 'Printable per-cup labels with modifiers & order number' },
  { id: 'customerDisplay', type: 'feature', core: false, label: 'Customer-Facing Screen (#display)', desc: 'Live counter pickup queue & customer KHQR screen' },
  { id: 'telegramAlerts', type: 'feature', core: false, label: 'Telegram Owner Alerts', desc: 'Instant Telegram pings for voids, shifts & daily sales' },
];

export const PLAN_PRESETS = {
  starter: {
    name: 'Starter Plan',
    badge: 'Basic Counter',
    features: {
      pos: true,
      orders: true,
      tables: false,
      kitchen: false,
      inventory: false,
      menu: true,
      analytics: true,
      staff: false,
      settings: true,
      abaKhqr: true,
      loyalty: false,
      shiftZReport: false,
      profitCogs: false,
      cupLabels: false,
      customerDisplay: false,
      telegramAlerts: false,
    },
  },
  cafe_pro: {
    name: 'Café Pro Plan',
    badge: 'Most Popular',
    features: {
      pos: true,
      orders: true,
      tables: true,
      kitchen: true,
      inventory: true,
      menu: true,
      analytics: true,
      staff: true,
      settings: true,
      abaKhqr: true,
      loyalty: true,
      shiftZReport: true,
      profitCogs: true,
      cupLabels: true,
      customerDisplay: false,
      telegramAlerts: true,
    },
  },
  enterprise: {
    name: 'Enterprise Full Suite',
    badge: 'All Modules',
    features: Object.fromEntries(MERCHANT_MODULES.map((m) => [m.id, true])),
  },
};

export function createDefaultFeatures() {
  return { ...PLAN_PRESETS.enterprise.features };
}

export function isFeatureEnabled(featuresMap, featureId) {
  const mod = MERCHANT_MODULES.find((m) => m.id === featureId);
  if (mod?.core) return true;
  if (!featuresMap || typeof featuresMap !== 'object') return true;
  return featuresMap[featureId] !== false;
}
