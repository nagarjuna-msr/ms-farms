# MS Farms — Product & Engineering Documentation

**MS Farms** is a mobile-first, offline-capable **Progressive Web App (PWA)** built for single-owner Indian dairy farms managing cattle (buffaloes, cows, calves) and daily home-delivery customers across Morning and Evening sessions.

- **Live PWA URL:** `https://nagarjuna-msr.github.io/ms-farms/`
- **Repository:** `https://github.com/nagarjuna-msr/ms-farms`
- **Stack:** Vite 6 · React 19 · TypeScript · Tailwind CSS v4 · `vite-plugin-pwa` · Firebase Auth/Firestore (optional cloud sync) · Gemini Decision-2 + Gemini 3.5 Flash-Lite
- **UI Language:** 100% clean English UI chrome with natural Telugu-English **Voice & Chat AI**

---

## Core Design Invariants (Do Not Break)

1. **4-Tab Navigation Ceiling:** Bottom navigation is fixed to **4 tabs + Center AI Voice Orb**: `Today | Deliveries | [AI Orb] | Herd | Money`.
2. **Single Farm Clarity (`MS Farms`):** No multi-shed switcher clutter in the header or cards — clean single-farm view with `MS Farms` branding, quick Morning/Evening switch, `Sheet` sync, `History` (Undo), and `Settings`.
3. **100% Clean English Chrome:** All buttons, cards, balance labels, medicine causes, and WhatsApp bills stay in crisp English. Natural spoken Telugu is reserved exclusively for Voice/Chat AI.
4. **Zero Hidden Gestures:** Flat 1-tap Cattle cards (no 3D flip), compact 1-glance `Today` layout, `Quick Close` alongside Slide-to-Close, and 1-tap `Reschedule` / `Done` actions.
5. **Warm Agrarian Modern Aesthetic:** Oat Parchment `#F7F2E8`, Porcelain `#FFFDF9`, Forest-Espresso `#1E2A21`, Gold `#E5A32B`, Emerald `#1F7A52`, Clay `#C0492F`, Hairline `#E6DCC8`, Fraunces + Inter + Noto Sans Telugu, zero emoji in chrome.
6. **Security:** Never commit or hardcode API keys or tokens into the repo.

---

## Modular Documentation Index

| Module | What It Covers |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | `FarmData` v3 schema, migration, calendar month & calf age math, store actions, and `firestore.rules` |
| [AI_ROUTER.md](./AI_ROUTER.md) | 4-Lane Cognitive Router (`gemini-decision-2` + `gemini-3.5-flash-lite`), ₹0 16-Medicine & Telugu lookups, cost math, voice pipeline |
| [FEATURES.md](./FEATURES.md) | Screen-by-screen guide: Today, Deliveries & Edit Drawer, Flat Herd/Reschedule/16 Meds/Calculator/Calving, Money (Balance/Bills Queue/Sheets) |
| [LEARNINGS_AND_EXPERIMENTS.md](./LEARNINGS_AND_EXPERIMENTS.md) | Live API benchmarks, bug postmortems, mobile voice fixes, and v3 → v4 UX simplification learnings |

---

## Developer Commands

```bash
npm install
npm run dev
VITE_BASE_PATH=/ms-farms/ npm run build
npm run verify:docs
```
