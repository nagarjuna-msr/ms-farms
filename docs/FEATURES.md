# MS Farms — Product Features Guide

Screen-by-screen feature map for the streamlined single-farm **MS Farms** PWA.

Back to index: [README.md](./README.md)

---

## 1. Clean Single-Farm Header (`src/App.tsx`)

- Displays **MS Farms** brand mark, tappable **Date · Morning/Evening** switcher, 1-tap **`Sheet`** (Google Sheet Link & Sync), **History** (Undo count badge), and **Settings**.
- Fixed **4 Bottom Tabs + Center AI Voice Orb** (`Today | Deliveries | [AI Orb] | Herd | Money`).

---

## 2. Today Tab (`src/components/TodayView.tsx`)

- **Compact 1-Glance Milk Card:** Left SVG progress ring (`Delivered of Yield`) paired side-by-side with Buffalo (`₹80/L`) and Cow (`₹60/L`) breakdown cards + **`Log Yield`** modal (`src/components/YieldLogModal.tsx`).
- **3 Compact Stat Cards:** `Session Sales`, `Homes (off count)`, and `Saved Sheets`.
- **Health Reminder Alert Banner:** Appears only when cattle reminders are overdue or due within 7 days; taps straight into `Herd`.
- **Today's Balance Card:** Live Net Balance (`Income` vs `Expenses`) — taps straight into `Money → Balance`.
- **Close & Save Session:** Both **Slide to Close** and **`Quick Close`** archive a `SavedSessionSheet` snapshot and automatically advance `Morning → Evening` (or `Evening → Tomorrow Morning`).

---

## 3. Deliveries & Customer Directory (`src/components/DeliveriesView.tsx`)

- **Fast Daily List:** Customer name, Buffalo/Cow badge, WhatsApp number, lane, regular `Morning/Evening` liters, `− / +` (`0.5L`), and `Off / On`.
- **Customer Edit Drawer (Tap Name):**
  - Top card: quick session-only adjustments (`−0.5L`, `+0.5L`, `+1.0L`, `Off`, `Reg`).
  - Form below: permanent Name, **WhatsApp Number** (with 1-tap WhatsApp chat button), Street/Lane, Milk Type, Regular Morning/Evening L, Custom Rate, and Active/Paused toggle.
- **Unified Google Sheet Sync (`src/components/PasteImportSheet.tsx`):** Bookmark Google Sheet URL and copy-paste either `Customers Tab` or `Medical List Tab` rows with live preview validation.

---

## 4. Herd Tab (`src/components/HerdView.tsx`)

Organized into 4 clean English sub-tabs (zero 3D flips, zero `.ics` calendar clutter):

- **`Cattle`:** Flat 1-tap cards showing Tag, Name, Type/Calf badge, Breed, Mother (for calves), Overdue/Due status, Next Schedule + Medicine dose, and direct **`Reschedule / Reminder`** & **`✓ Done`** buttons.
  - **Easy Reschedule Sheet:** Protocol pills (`Deworming`, `FMD Booster`, `HS + BQ`, `Brucellosis`), quick repeat chips (`1m`, `2m`, `3m`, `6m`, `12m`), Date picker, linked Medicine dose preview, **`Mark Done Today & Auto-Schedule Next`**, or **`Save Reminder Date Only`**.
  - **Batch Log (`Batch Log`):** Select *All Calves*, *All Mothers*, or individual animals with backdate support (e.g., Nov 15 → Calves Dec 15, Mothers Feb 15).
- **`Meds (16)`:** Searchable 16-item Indian dairy medicine handbook with Form, Cause, Adult Dose, Calf Dose, Usage, Notes, Add/Edit/Delete, and Google Sheets Sync.
- **`Deworm`:** Calf vs Adult toggle + **Weight-Based Dose Calculator** (`kg` → Oral `wt/4 ml` & SC `wt/50 ml`) + schedule guide + 3 Golden Rules.
- **`Calving`:** 5-stage care guide from 24h pre-calving through AI window & PD check.

---

## 5. Money Tab (`src/components/MoneyView.tsx`)

Organized into 3 clean sub-tabs:

- **`Balance`:** Date filters (`All Days | Today | Date`), Net Profit/Deficit hero, **`− Add Expense`** (`Feed`, `Fodder`, `Medicine & Vet`, `Labour`, `Power & Water`, `Misc`), **`+ Add Income`** (`Ghee / Curd`, `Manure`, `Calf Sale`, `Direct Milk Sale`, `Other Income`), category chips, and **CSV Download**.
- **`Bills`:** Month picker, total summary, **`Send All Bills on WhatsApp (Queue)`** (`Send & Next 1/N`), `All | Unsent | Sent | Unpaid` filters, **`Preview & Edit`** WhatsApp message with saved **UPI ID**, and **`Sent ✓` / `Paid ✓`** tracking.
- **`Sheets`:** Archive of all closed Morning/Evening session sheets with full customer-row table preview and 1-tap **Download CSV**.

---

## 6. Settings & Persistent Undo (`src/components/SettingsAuditSheet.tsx`)

- Edit **Farm Name** (`MS Farms`), **WhatsApp Billing UPI ID**, default Buffalo/Cow milk rates, Voice/AI Engine (`Hybrid`, `TinyASR`, `Gemini`), Decision-2 Router toggle, Gemini API Key, optional Firebase Cloud Sync, and JSON Export/Import Backup.
- Full **Activity History & 1-Tap Undo** covering deliveries, yields, expenses, extra incomes, session closes, and schedules.
