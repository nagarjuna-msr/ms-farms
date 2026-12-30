# MS Farms — Product Features Guide

This document maps every user-facing workflow across the 4 tabs + AI Orb to its implementing component and store action.

Back to index: [README.md](./README.md)

---

## 1. Global Two-Shed Switcher & Session Header (`src/App.tsx`)

- **Global Shed Context:** Top segmented bar switches every screen (`Today`, `Deliveries`, `Herd`, `Money`) between **All Farms**, **MS Farms 1**, and **MS Farms 2**.
- **Morning / Evening Toggle:** Auto-defaults to `Morning` before 2 PM and `Evening` from 2 PM onward; 1-tap switch updates deliveries and yield ring immediately.
- **Header Controls:** Audit History badge (with persistent Undo count) and Settings sheet.

---

## 2. Today Tab (`src/components/TodayView.tsx`)

- **Dual-Arc Hero Yield Ring:** Outer arc shows Delivered vs Scheduled liters; inner emerald arc shows Farm Yield collected vs target capacity, plus Buffalo vs Cow split.
- **Two-Shed Live Comparison Cards:** Side-by-side **MS Farms 1** vs **MS Farms 2** yield & delivered homes with 1-tap filter and quick `Edit` modal (`src/components/YieldLogModal.tsx`).
- **3 Stat Cards:** Session Sales, Active Homes (`off` count), and Health Reminders (`overdue` count — taps straight into `Herd → Reminders`).
- **Upcoming Health Strip:** Compact banner shown automatically whenever any deworming or vaccination batch is overdue or due within 7 days; hidden when herd is all clear.
- **Expandable Exceptions Card:** Lists only customers with `Off` or `+/-` overrides today, with 1-tap `Restore` back to regular.
- **Slide-to-Confirm Session Close:** Tactile drag slider locks the Morning or Evening ledger (with Undo/Reopen).

---

## 3. Deliveries & Customer Directory (`src/components/DeliveriesView.tsx`)

- **Exception-First Delivery Rows:** Every active customer shows shed tag (`S1`/`S2`), milk dot (Buffalo/Cow), regular `Morning/Evening` liters, WhatsApp number, lane, and quick `− / +` (`0.5L`) and `Off/On` buttons.
- **Customer Edit Drawer (Tap any Customer Name):**
  - **Today's Session Strip:** Instant `−0.5L`, `+0.5L`, `+1.0L`, `Off`, and `Reg` reset for the active date/session only.
  - **Permanent Profile Editor:** Edit Name, **WhatsApp Number** (with 1-tap `WhatsApp` chat shortcut), Street/Lane, Shed (`MS Farms 1`/`MS Farms 2`), Milk Type (`Buffalo`/`Cow`), **Everyday Morning & Evening Regular Liters**, optional **Custom ₹/L Rate**, and **Active / Paused** subscription toggle.
- **Google Sheets Paste Importer (`src/components/PasteImportSheet.tsx`):**
  - Tap `Sheets` to copy-paste customer rows straight from Google Sheets or Excel (auto-detects Tab, Comma, or Semicolon delimiters, includes copyable template header, live preview table, and `Add & Update` vs `Add New Only` mode).

---

## 4. Herd Tab — Cattle, Reminders & Medicines (`src/components/HerdView.tsx`)

Organized cleanly into **3 sub-tabs** inside Herd:

### A. `Cattle` Sub-Tab
- **2-Column 3D Flip Cards:** Front shows Tag, Shed badge, `1m` calf indicator (when `<24` months), 7-day yield sparkline, and health status ring. Back face displays up to 3 independent schedules (`Deworming`, `FMD Booster`, `HS + BQ`), shed transfer (`→S2`/`→S1`), and 1-tap `Mark Done`.
- **Add Cattle Modal:** Supports Buffalo, Cow, or Calf plus optional **Birth Date** (`birthDate`) so calves automatically graduate from 1-month to 3-month deworming at age 2.

### B. `Reminders` Sub-Tab (Age-Based Multi-Protocol Scheduler)
- **Batch Protocol Logging (`+ Log Batch`):**
  - Choose protocol preset (`Deworming`, `FMD Booster`, `HS + BQ`, `Brucellosis`) or custom name.
  - Pick **Date Done** (supports backdating — e.g., **Nov 15**).
  - Editable **Mother Interval (months)** & **Calf (<2y) Interval (months)** (defaults to `3m` / `1m` for Deworming).
  - Link a medicine from the Vet Medicine Kit to display **Adult Dose** & **Calf Dose** inline.
  - Multi-select presets (`All Calves`, `All Mothers`, `MS Farms 1`, `MS Farms 2`, `All`, or individual tags).
  - **Live Computed Preview** shows exact calendar dates before saving (e.g., *Nov 15 → Calves Dec 15, Mothers Feb 15*).
- **Grouped Reminder Cards:** Shows Overdue / Due / Upcoming batches with animal tags, linked medicine dose strip, **1-tap `Mark Done & Schedule Next`** (with Undo!), and **WhatsApp Share** reminder button.
- **3-Layer Reminder Delivery:**
  1. In-app `Today` strip + `Herd → Reminders` badge
  2. **Phone Calendar Export (`Calendar .ics`)** with 12-hour advance alarm (`VALARM -PT12H`)
  3. **Browser Notifications (`Alerts`)** — prompts once per day when schedules are overdue or due today.

### C. `Medicines` Sub-Tab (Permanent Vet Medicine Kit)
- Searchable handbook of farm medicines with **Medicine Name**, **Form/Route** (`Injection IM/IV`, `Oral Liquid`, `Bolus`, `Topical`), **Cause / When to Use**, **Adult / Mother Dose**, **Calf Dose (<2 yrs)**, **How to Use**, and **Vet Notes**.
- Pre-seeded with 6 core Indian dairy medicines (`Melonex`, `Albomar / Fentas Plus`, `Tribivet`, `Calborol / Mifex`, `Oxytetracycline LA`, `Bloatosil`), fully editable/deletable, plus **`Sheets` Google Sheets Paste Import** via `PasteImportSheet`.

---

## 5. Money & WhatsApp Billing (`src/components/MoneyView.tsx`)

- **Monthly P&L Summary:** Auto-calculated Income, Expenses, Net Profit, and Pending Dues scoped to the active shed filter.
- **Expense Logging:** Categorized (`Feed (దాణా)`, `Green & Dry Fodder`, `Vet & Vaccines`, `Power & Water`, `Misc & Maintenance`) with `MS Farms 1`, `MS Farms 2`, or `Both Sheds` (50/50 split on shed view).
- **1-Tap WhatsApp Monthly Bill:** Generates a formatted breakdown (days, total liters, off sessions deducted, rate, paid, balance due) and launches `wa.me` directly to the customer's saved WhatsApp number.

---

## 6. Settings, Cloud Sync & Persistent Undo (`src/components/SettingsAuditSheet.tsx`)

- Edit Shed names, Buffalo/Cow default rates, Voice Engine (`Hybrid`, `TinyASR`, `Gemini`), Decision-2 Router toggle, Chat Reply toggle, Gemini API Key, and optional Firebase Cloud Sync.
- Export/Import full JSON farm backups, switch between Demo Data and Clean Empty Farm (preserving Vet Medicine Kit).
- Full Audit History log with 1-tap **Undo** for deliveries, yields, expenses, payments, session closes, and batch health schedules.
