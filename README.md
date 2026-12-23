# 7TeenPOS — Multilingual F&B POS System

All-in-one restaurant & café Point of Sale built for **PC Web Application (Desktop PWA)** and **Android Devices / POS Terminals (APK)** — tailored for the Cambodian F&B market (USD / KHR dual-currency, KHQR / ABA Pay workflow, table QR self-ordering, and trilingual UI).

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

---

## PC Web Application (Installable Desktop PWA)

### Run Locally on PC
```bash
npm install
npm run dev
```

### Build & Preview Production Web App
```bash
npm run build:web
npm run preview
```
- Deploy the generated `dist/` folder to any static host (Vercel, Netlify, Cloudflare Pages, Nginx, or GitHub Pages).
- In **Chrome** or **Edge** on Windows/macOS/Linux, click the **Install 7TeenPOS** icon in the address bar to install it as a standalone offline-capable Desktop App.

---

## Android APK (Phones, Tablets & Android POS Terminals)

Powered by [Capacitor](https://capacitorjs.com/) (`com.seventeenpos.app`).

### Rebuild the APK Locally
Requires **Node.js 20+**, **Java 21 (JDK)**, and the **Android SDK**:
```bash
npm install
npm run build:apk
```
The compiled, debug-signed installable APK is written to:
```
android/app/build/outputs/apk/debug/app-debug.apk
```

### Install on an Android Device
1. Transfer `7TeenPOS-v2.0.0.apk` (or `app-debug.apk`) to your Android phone, tablet, or Android POS terminal.
2. Tap the APK file and enable **Install unknown apps** if prompted.
3. Launch **7TeenPOS** from your home screen.

---

## Live Multi-Device Sync (Free Supabase $0/month)

7TeenPOS works offline out of the box (`Local Mode`), and upgrades to **real-time multi-device sync** (Customer Phone QR Order → PC Cashier → Android Kitchen Tablet) using Supabase's free tier:

1. Create a free project at [supabase.com](https://supabase.com) (choose **Singapore** for fastest Cambodia latency).
2. Open **SQL Editor** in Supabase, paste [`supabase/schema.sql`](supabase/schema.sql), and click **Run** (creates tables, Realtime broadcasts, and the `menu-photos` Storage bucket).
3. In **7TeenPOS → Settings → Supabase Cloud Sync** (or `.env` via `.env.example`), enter:
   - **Supabase Project URL**
   - **Supabase Publishable / Anon Key**
   - **Public Web App URL** (your hosted web app URL, e.g. `https://7teenpos.pages.dev`, so Table QR codes printed from the Android APK open cleanly on customer phones)
4. Click **Test & Connect**. Your menu & tables upload automatically if the cloud database is empty, and all devices switch to **Cloud Live**.

---

## Thermal Receipt Printing (80mm / 58mm ESC/POS)

7TeenPOS includes a built-in native Android/Huawei MatePad ESC/POS printer plugin (**zero third-party apps required**):

- **Bluetooth Classic (SPP):** Pair your Xprinter / Gprinter / Taobao ESC/POS printer in tablet Bluetooth settings (`PIN: 0000` or `1234`), open **7TeenPOS → Settings → Thermal Receipt Printer**, tap **Scan Paired Printers**, select your printer, and tap **Test Print**.
- **LAN / Wi-Fi (`IP:9100`):** Choose **LAN / Wi-Fi ESC/POS**, enter your printer IP (e.g. `192.168.1.100`), port `9100`, and tap **Test Print**.
- **PC (USB / Driver):** Keep **PC / Browser Print** selected; supports Chrome `--kiosk-printing` for instant 1-click printing.
- **Khmer, Chinese & English Safe:** Receipts are rendered as 203-DPI monochrome bitmaps (`576px` for 80mm, `384px` for 58mm) and sent in chunked ESC/POS raster strips (`GS v 0`) so Khmer script, Chinese characters, and QR codes print cleanly on any ESC/POS printer, with **auto-cut** and optional **RJ11 cash drawer kick**.
