# Architecture & Data Schema (`v2`)

This document is the single source of truth for the MS Farms data model, mathematical invariants, persistence layer, and cloud security contract.

Back to index: [README.md](./README.md)

---

## Directory Structure

```text
ms-farms/
├── docs/                           # Modular living documentation (verified by doc-dry-run.mjs)
├── scripts/
│   └── doc-dry-run.mjs             # Automated doc-to-code & core logic verification script
├── public/                         # PWA icons (pwa-192.png, pwa-512.png)
├── firestore.rules                 # Strict single-owner Cloud Firestore Security Rules (v2 schema)
├── .github/workflows/deploy.yml    # GitHub Pages automated CI/CD workflow
└── src/
    ├── types.ts                    # All domain types & PROTOCOL_DEFAULTS
    ├── data/seed.ts                # Seed data, buildSeedMedicines, migrateFarmData (v1 -> v2)
    ├── utils/farmMath.ts           # Calendar math, calf derivation, .ics generator, billing math
    ├── store/useFarmStore.ts       # Local-first state hook, undoable audit log, Firebase sync
    ├── services/
    │   ├── aiService.ts            # 4-Lane Decision-2 router, Pure Insight, Medicine Kit lookup
    │   └── firebaseSync.ts         # Optional Google Sign-In & Firestore pull/push
    └── components/
        ├── TodayView.tsx           # Hero yield ring, shed comparison, UpcomingStrip, session close
        ├── DeliveriesView.tsx      # Exception list, Customer Edit Drawer, Sheets import trigger
        ├── HerdView.tsx            # 3 sub-tabs: Cattle (3D flip) | Reminders | Medicines
        ├── MoneyView.tsx           # Monthly P&L, expenses, 1-tap WhatsApp billing
        ├── PasteImportSheet.tsx    # Shared TSV/CSV Google Sheets importer (Customers & Medicines)
        ├── AISheet.tsx             # Unified Telugu Voice/Text/Camera chat & Fast Action sheet
        ├── SettingsAuditSheet.tsx  # Shed names, rates, AI toggles, cloud sync, Undo audit log
        └── YieldLogModal.tsx       # Quick shed milk yield editor
```

---

## Core Data Model (`src/types.ts`)

Top-level state stored under `localStorage` key `ms_farms_pwa_v1` (and Firestore `/users/{uid}/farms/ms-farms-main`) is `FarmData`:

| Field | Type | Purpose |
| :--- | :--- | :--- |
| `schemaVersion` | `number` (`2`) | Enables safe automatic upgrades via `migrateFarmData` |
| `customers` | `Customer[]` | Permanent directory (Name, WhatsApp `phone`, `lane`, `shedId`, `milkType`, `morningRegular`, `eveningRegular`, optional `customRate`, `active`) |
| `deliveryOverrides` | `Record<string, DeliveryOverride>` | Exception-only overrides keyed by `${date}_${session}_${customerId}` |
| `dailyYields` | `Record<string, DailyShedYield>` | Daily collected milk per shed (`shed1`, `shed2`) per session (`morning`, `evening`) |
| `closedSessions` | `Record<string, { morning, evening }>` | Slide-to-confirm session lock flags per date |
| `herd` | `Animal[]` | Cattle registry with optional `birthDate`, multi-protocol `schedules: AnimalSchedule[]`, and synced `nextVaccineName`/`nextVaccineDue` |
| `medicines` | `Medicine[]` | Permanent Veterinary Medicine Kit (`name`, `form`, `cause`, `usage`, `adultDose`, `calfDose`, optional `notes`, `updatedAt`) |
| `expenses` | `Expense[]` | Farm expenses scoped to `shed1`, `shed2`, or `both` |
| `payments` | `Payment[]` | Monthly customer receipts (`Cash`, `UPI`, `Other`) |
| `audit` | `AuditEntry[]` | Up to 120 undoable audit snapshots across manual taps, batch schedules, and AI commits |
| `settings` | `FarmSettings` | Shed names, Buffalo/Cow rates, Voice engine, Gemini API key, AI toggles, optional Firebase JSON |

---

## Critical Mathematical & Domain Invariants (`src/utils/farmMath.ts`)

### 1. Exact Calendar Month Addition (`addMonthsISO`)
Never use `+30 days` or `+90 days` for deworming or vaccination cycles — dairy owners expect exact calendar dates (e.g., Nov 15 → Dec 15 / Feb 15).
- `addMonthsISO('2026-11-15', 3)` → `'2027-02-15'`
- `addMonthsISO('2026-11-15', 1)` → `'2026-12-15'`
- Month-end clamping prevents JS `Date` overflow bugs: `addMonthsISO('2026-01-31', 1)` → `'2026-02-28'` (and `'2028-02-29'` in leap years).

### 2. Age-Derived Calf vs Mother Cycle (`isCalfOn`, `getScheduleIntervalMonths`)
- A calf transitions from the **1-month deworming cycle** to the **3-month mother cycle** automatically once it reaches **24 months** of age.
- `isCalfOn(animal, refDate)`:
  - If `animal.birthDate` is set: `monthsBetweenISO(animal.birthDate, refDate) < 24`.
  - Otherwise falls back to `animal.type === 'Calf'`.
- Default protocols are centralized in `PROTOCOL_DEFAULTS` (`src/types.ts`):
  - **Deworming:** `adultIntervalMonths: 3`, `calfIntervalMonths: 1`
  - **FMD Booster:** `adultIntervalMonths: 6`, `calfIntervalMonths: 6`
  - **HS + BQ:** `adultIntervalMonths: 6`, `calfIntervalMonths: 6`
  - **Brucellosis:** `adultIntervalMonths: 12`, `calfIntervalMonths: 12`

### 3. Multi-Protocol Schedules (`Animal.schedules`) & Card Sync
- Each animal holds an independent `AnimalSchedule[]` array so logging Deworming NEVER overwrites an upcoming FMD Booster or HS+BQ schedule.
- After any schedule mutation, `syncAnimalEarliestVaccine(animal)` updates `nextVaccineName` and `nextVaccineDue` to the earliest upcoming schedule so summary badges and legacy views stay 100% consistent.

### 4. Reminder Grouping & `.ics` Export
- `getGroupedReminderBatches(data, shedFilter)` groups schedules by `${protocol}__${nextDueDate}` so batch treatments appear as one clean card (e.g., *"Deworming · 5 calves · Dec 15"*).
- `buildIcsForBatches(batches, data)` produces an RFC 5545 `.ics` file with:
  - `VALARM` firing `-PT12H` (evening before due date)
  - Linked medicine name & Adult/Calf dose embedded in `DESCRIPTION`
  - Deterministic `UID` (`msfarms-<protocol>-<YYYYMMDD>@msfarms.app`) so re-importing updates events without creating duplicates on Android/iOS calendars.

---

## Zero-Data-Loss Migration (`v1 → v2`)

Implemented in `migrateFarmData` (`src/data/seed.ts`) and guarded in `loadInitialData` (`src/store/useFarmStore.ts`):
1. Before upgrading any stored `v1` payload (`schemaVersion < 2`), the raw JSON string is saved once to `localStorage` key `ms_farms_backup_v1`.
2. Missing `medicines` arrays are populated with `buildSeedMedicines()`.
3. Existing animals without `schedules[]` automatically have their `nextVaccineName` / `nextVaccineDue` converted into an `AnimalSchedule` entry (preserving Deworming 3m/1m vs Vaccine 6m/6m intervals) and synced via `syncAnimalEarliestVaccine`.
4. `resetToCleanFarm` clears demo customers, herd, and expenses while **preserving `buildSeedMedicines()`** so the owner keeps a ready-to-edit Vet Medicine Handbook.

---

## Cloud Sync & Firestore Security Rules (`firestore.rules`)

- Cloud sync is optional and activated only when the owner configures Firebase in `Settings`.
- Document path: `/users/{userId}/farms/{farmId}` (strict owner-only isolation: `request.auth.uid == userId`).
- `firestore.rules` enforces:
  - Backward compatibility with v1 documents (`schemaVersion` and `medicines` optional in `requiredFields`, validated strictly when present in `allowedFields`).
  - Item-level validators: `isValidCustomerItem`, `isValidAnimalItem` (including optional `birthDate` and `schedules` via `isValidAnimalScheduleItem`), `isValidMedicineItem`, `isValidExpenseItem`, `isValidPaymentItem`, `isValidAuditItem`, and `isValidSettings` (including optional `useDecisionsRouter` and `aiReplyEnabled` toggles).
  - Root default-deny on all other paths.
