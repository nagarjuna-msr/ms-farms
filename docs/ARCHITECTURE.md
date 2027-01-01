# Architecture & Data Schema (`v3`)

Single source of truth for MS Farms data structures, calendar/age invariants, offline-first persistence, and cloud security rules.

Back to index: [README.md](./README.md)

---

## Directory Structure

```text
ms-farms/
├── docs/                           # Modular documentation verified by scripts/doc-dry-run.mjs
├── scripts/
│   └── doc-dry-run.mjs             # Automated doc-to-code & invariant test suite
├── public/                         # PWA icons (pwa-192.png, pwa-512.png)
├── firestore.rules                 # Single-owner Cloud Firestore Security Rules (v3 schema)
├── .github/workflows/deploy.yml    # GitHub Pages automated CI/CD workflow
└── src/
    ├── types.ts                    # Domain types, IncomeEntry, SavedSessionSheet, PROTOCOL_DEFAULTS
    ├── data/seed.ts                # Seed data, 16-medicine buildSeedMedicines, migrateFarmData
    ├── utils/
    │   ├── farmMath.ts             # Calendar math, calf derivation, yield/balance/billing, CSV export
    │   └── sheetParser.ts          # Header-aware & smart-heuristic Customers/Medicines parser + Sheet URL resolver
    ├── store/useFarmStore.ts       # Local-first state hook, undoable audit log, Firebase sync
    ├── hooks/usePWAInstall.ts      # Captures beforeinstallprompt, standalone & iOS/WhatsApp detection
    ├── voice-guide/                # Open-source MIT zero-blur Voice Guide engine (AudioEngine, Beacon, Mini-Player)
    ├── services/
    │   ├── aiService.ts            # 4-Lane Decision-2 router, Pure Insight, Register Photo OCR, ₹0 Meds
    │   ├── saasService.ts          # Multi-tenant access/trial gate, live variable pricing, Admin approvals, Sheet fetch
    │   └── firebaseSync.ts         # Google Sign-In & Firestore pull/push
    └── components/
        ├── ModalSheet.tsx          # Portal-based bottom-sheet primitive (`createPortal` + iOS scroll lock)
        ├── UIPrimitives.tsx        # Shared `UnderlineTabs` & horizontal `ChipRail` navigation controls
        ├── InstallAppBanner.tsx    # 1-tap PWA Install Banner + Android/iOS/WhatsApp Install Guide sheet
        ├── AuthGateView.tsx        # Welcome Screen (7-Day Trial + Live Demo) & UPI Payment/Approval Gate
        ├── AdminPanelSheet.tsx     # Founder Console: 1-tap Approve/Extend/Pause, live variable pricing, Sheet link
        ├── TodayView.tsx           # Dark Espresso Hero (yield ring + live balance), stat strip, Quick Close
        ├── DeliveriesView.tsx      # Airy 76px delivery rows, horizontal ChipRail & Customer Edit Drawer
        ├── HerdView.tsx            # 4 sub-tabs: Flat Cattle (Reschedule/Batch) | 16 Meds | Deworm | Calving
        ├── MoneyView.tsx           # 3 sub-tabs: Balance (+Income/-Expense/CSV) | Accordion Bills Queue | Sheets
        ├── PasteImportSheet.tsx    # Unified Google Sheet Link & TSV/CSV Sync (Customers & Medicines)
        ├── AISheet.tsx             # Portal-based Telugu Voice/Text/Camera chat & Fast Action sheet
        ├── SettingsAuditSheet.tsx  # Farm Name, UPI ID, Rates, AI toggles, Cloud Sync, Audit Undo
        └── YieldLogModal.tsx       # Buffalo & Cow Milk Yield editor
```

---

## Core Data Model (`src/types.ts`)

Top-level state persisted in `localStorage` (`ms_farms_pwa_v1`) and Firestore (`/users/{uid}/farms/ms-farms-main`) is `FarmData` (`CURRENT_SCHEMA_VERSION = 3`):

| Field | Type | Purpose |
| :--- | :--- | :--- |
| `schemaVersion` | `number` (`3`) | Drives safe automatic upgrades via `migrateFarmData` |
| `customers` | `Customer[]` | Permanent directory (`name`, `phone`, `lane`, `milkType`, `morningRegular`, `eveningRegular`, optional `customRate`, `active`) |
| `deliveryOverrides` | `Record<string, DeliveryOverride>` | Exception-only overrides keyed by `${date}_${session}_${customerId}` |
| `dailyYields` | `Record<string, DailyShedYield>` | Daily collected `buffalo` & `cow` milk per session (`morning`/`evening`) |
| `closedSessions` | `Record<string, { morning, evening }>` | Session close flags per date |
| `savedSheets` | `SavedSessionSheet[]` | Archived closed Morning/Evening session snapshots with customer rows for table view & CSV export |
| `herd` | `Animal[]` | Cattle registry with optional `birthDate`, `motherTag` (for calves), multi-protocol `schedules: AnimalSchedule[]`, and synced `nextVaccineName`/`nextVaccineDue` |
| `medicines` | `Medicine[]` | Permanent 16-item Veterinary Medicine Kit (`name`, `form`, `cause`, `usage`, `adultDose`, `calfDose`, optional `notes`) |
| `expenses` | `Expense[]` | Farm expenses (`Feed`, `Fodder`, `Medicine & Vet`, `Labour`, `Power & Water`, `Misc`) |
| `extraIncomes` | `IncomeEntry[]` | Non-milk farm income (`Ghee / Curd`, `Manure`, `Calf Sale`, `Direct Milk Sale`, `Other Income`) |
| `payments` | `Payment[]` | Monthly customer receipts (`Cash`, `UPI`, `Other`) |
| `billSent` | `Record<string, BillSentStatus>` | Tracks WhatsApp bill `sent` status and timestamp per `${monthISO}_${customerId}` |
| `audit` | `AuditEntry[]` | Up to 120 undoable audit snapshots across deliveries, yields, balance entries, session closes, schedules, and AI commits |
| `settings` | `FarmSettings` | `farmName`, `upiId`, `googleSheetUrl`, `googleSheetLastSync`, rates, voice engine, Gemini API key, AI toggles, optional Firebase JSON |

---

## Core Mathematical Invariants (`src/utils/farmMath.ts`)

1. **Exact Calendar Month Math (`addMonthsISO`):**
   - `addMonthsISO('2026-11-15', 3)` → `'2027-02-15'` (Mother Deworming)
   - `addMonthsISO('2026-11-15', 1)` → `'2026-12-15'` (Calf Deworming)
   - Month-end clamping: `addMonthsISO('2026-01-31', 1)` → `'2026-02-28'` (`'2028-02-29'` in leap years).
2. **Age-Derived Calf Cycle (`isCalfOn`, `getScheduleIntervalMonths`):**
   - If `animal.birthDate` is set: `< 24` months = Calf (1-month deworming), `>= 24` months = Adult Mother (3-month deworming).
   - Falls back to `animal.type === 'Calf'` when `birthDate` is omitted.
3. **Multi-Protocol Schedules (`Animal.schedules`) & Sync (`syncAnimalEarliestVaccine`):**
   - Every animal maintains independent schedules (`Deworming`, `FMD Booster`, `HS + BQ`, `Brucellosis`) and syncs `nextVaccineName`/`nextVaccineDue` to the earliest upcoming due date.
4. **Unified Balance (`getBalanceSummary`):**
   - Combines auto milk sales (archived `savedSheets` + live open session) + `extraIncomes` minus `expenses`, filterable by `'ALL'` or any `YYYY-MM-DD` date.

---

## Zero-Data-Loss Migration (`src/data/seed.ts` & `src/store/useFarmStore.ts`)

- Before upgrading any stored payload with `schemaVersion < 3`, raw JSON is saved once to `ms_farms_backup_v1`.
- `migrateFarmData` preserves all existing customers, overrides, yields, expenses, payments, and custom edits while merging in missing medicines from the 16-item `buildSeedMedicines()` kit and initializing `savedSheets`, `extraIncomes`, `billSent`, `farmName`, and `upiId`.
- `firestore.rules` validates all v3 optional fields (`savedSheets`, `extraIncomes`, `billSent`, `motherTag`, `farmName`, `upiId`, `googleSheetUrl`, `googleSheetLastSync`, and clean English expense categories) while remaining 100% backward-compatible with v1/v2 records.
