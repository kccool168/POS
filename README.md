# 7TeenPOS — Multilingual F&B POS System

All-in-one restaurant & café Point of Sale web application tailored for the Cambodian F&B market (USD / KHR dual-currency, KHQR / ABA Pay workflow, table QR self-ordering, and trilingual UI).

## Features (V1)

- **Cashier POS Register** — Category tabs, live search, item modifiers (size, sugar, ice, spice, add-ons + notes), Dine-In / Takeaway / Delivery modes, table assignment, discounts, and hold/recall orders.
- **Table Management & Customer QR Self-Order** — Zone-filtered floor plan (`Available`, `Occupied`, `Needs Pay`, `Reserved`), real scannable SVG QR codes per table, and a mobile-first customer self-order menu (`#order/<TABLE>`) that sends tickets directly to the POS and Kitchen Queue.
- **Dual-Currency Checkout (USD / KHR)** — Configurable exchange rate (default `1 USD = 4,100 ៛`), split Cash USD + KHR tender with automatic dual-currency change calculation, Card, and demo **KHQR / ABA Pay** QR cards.
- **Printable 80mm Thermal Receipts** — Auto-opens after checkout with `Customer Receipt` and `Kitchen Ticket` tabs, dual-currency totals, modifier details, and dedicated 80mm `@media print` styling.
- **Kitchen & Bar Display Queue (KDS)** — Live ticket board with Kitchen/Bar station filters, elapsed timers, item check-off, and status flow (`Pending → Preparing → Ready → Served`).
- **Inventory & Recipe Deduction** — Ingredient tracking, low-stock/critical alerts, supplier directory, manual restock/adjustments, and automatic recipe-based deduction when orders are placed.
- **Menu Manager with Photo Upload** — Add/edit menu items, prices, recipes, and upload custom dish/coffee photos.
- **Staff Roles & Shift Cash Summary** — PIN-protected operator switching (`1111` Owner, `2222` Manager, `3333` Cashier, `4444` Kitchen), role-based permissions, and shift cash drawer handover summary.
- **Trilingual Support** — Instant toggle across **English**, **Khmer (`ខ្មែរ`)**, and **Chinese (`中文`)**.
- **Sales Analytics & History** — Dual-currency KPIs, 7-day revenue trend, payment mix chart, top-selling dishes, peak hours, order history (reprint/void), and CSV export.

## Getting Started

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```
