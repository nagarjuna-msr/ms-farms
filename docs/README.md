# MS Farms — Product & Engineering Documentation

**MS Farms** is a mobile-first, offline-capable **Progressive Web App (PWA)** built for single-owner Indian dairy farms managing two sheds (**MS Farms 1** & **MS Farms 2**), ~30 cattle (buffaloes, cows, and calves), and ~75 daily home-delivery customers (~100L/day across Morning and Evening sessions).

- **Live PWA URL:** `https://nagarjuna-msr.github.io/ms-farms/`
- **Repository:** `https://github.com/nagarjuna-msr/ms-farms`
- **Stack:** Vite 6 · React 19 · TypeScript · Tailwind CSS v4 · `vite-plugin-pwa` · Firebase Auth/Firestore (optional cloud sync) · Gemini Decision-2 + Gemini 3.5 Flash-Lite
- **UI Language:** Clean English chrome with natural **Telugu Voice & Chat AI**

---

## Core Design Invariants (Do Not Break)

1. **4-Tab Navigation Ceiling:** Bottom navigation is permanently fixed to **4 tabs + Center AI Voice Orb**: `Today | Deliveries | [AI Orb] | Herd | Money`. New capabilities must live coherently inside existing tabs (e.g., `Herd → Cattle | Reminders | Medicines`) rather than adding top-level tabs.
2. **Warm Agrarian Modern Aesthetic:**
   - Canvas `#F7F2E8` (Oat Parchment), Porcelain cards `#FFFDF9`, Forest-Espresso ink `#1E2A21`, Gold accent `#E5A32B`, Emerald `#1F7A52`, Clay `#C0492F`, Hairline `#E6DCC8`.
   - Fonts: `Fraunces` (display numbers/headings), `Inter` (UI), `Noto Sans Telugu` (Telugu AI & labels).
   - **Zero emoji in app chrome** — use crisp `lucide-react` icons or custom SVG marks.
3. **Exception-First Speed:** All 75 customers default to their regular Morning/Evening milk quantities; the owner only logs exceptions (`Off`, `+0.5L`, `-0.5L`) or edits permanent profiles when needed.
4. **Offline-First & Undo-Safe:** Every state mutation saves immediately to `localStorage` (`ms_farms_pwa_v1`), logs an atomic `AuditEntry` with persistent 1-tap `Undo`, and debounces optional sync to Firebase Firestore.
5. **Security:** Never hardcode or commit API keys, tokens, or Firebase private credentials into the repository. Users enter their Gemini API key locally in `Settings`.

---

## Modular Documentation Index

Read only the module you need — each document owns one bounded area of the system:

| Module | What It Covers |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | `FarmData` v2 schema, `v1 → v2` migration, exact calendar month math, age-based calf logic, store actions, and `firestore.rules` |
| [AI_ROUTER.md](./AI_ROUTER.md) | 4-Lane Cognitive Router (`gemini-decision-2` + `gemini-3.5-flash-lite`), ₹0 Medicine & Telugu lookups, cost math, and voice pipeline |
| [FEATURES.md](./FEATURES.md) | Screen-by-screen guide: Two Sheds, Customer Directory, Herd/Reminders/Medicines, Google Sheets Paste Import, Billing, Audit |
| [LEARNINGS_AND_EXPERIMENTS.md](./LEARNINGS_AND_EXPERIMENTS.md) | Verified API benchmarks, root-cause bug postmortems, mobile voice fixes, and architectural rules learned from live testing |

---

## Developer Commands

```bash
# Install dependencies
npm install

# Run local dev server
npm run dev

# Production type-check + PWA build (GitHub Pages base path)
VITE_BASE_PATH=/ms-farms/ npm run build

# Run Documentation Dry-Run + Core Math & AI Unit Assertions
node scripts/doc-dry-run.mjs
```

---

## How to Extend Safely

When adding a new feature to MS Farms:
1. Check [ARCHITECTURE.md](./ARCHITECTURE.md) first: can it reuse an existing entity or shared sheet (like `src/components/PasteImportSheet.tsx`)?
2. If you add a top-level field to `FarmData` or a nested field on `Animal`/`Customer`/`Medicine`, you MUST:
   - Bump or update `migrateFarmData` in `src/data/seed.ts`
   - Update `firestore.rules` (using the `firestore-rules-author` specialist agent) so cloud sync never rejects writes
   - Update `docs/ARCHITECTURE.md` and run `node scripts/doc-dry-run.mjs` to verify zero drift.
