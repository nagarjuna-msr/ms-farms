# Learnings, Experiments & Verified Benchmarks

Engineering log preserving every live experiment, API benchmark, root-cause bug fix, and UX simplification decision from MS Farms v1 through v4.

Back to index: [README.md](./README.md)

---

## 1. Gemini Model & API Benchmarks (Live Verified)

| Model / Endpoint | Status | Measured Latency | Key Finding / Rule |
| :--- | :--- | :--- | :--- |
| `gemini-decision-2` (`v1beta/decisions`) | **WORKING (Stage-1)** | **0.4–0.6s** | **0 output tokens** (~₹0.008/call). Up to 255 options per `choice` question. |
| `gemini-3.5-flash-lite` (`generateContent`) | **WORKING (Stage-2)** | **0.8–1.5s** | Supports `responseSchema`, audio, vision OCR. **MUST use `thinkingConfig: { thinkingLevel: 'MINIMAL' }`** (`thinkingBudget: 0` fails HTTP 400). |
| `gemini-2.5-flash` | **DEPRECATED / 404** | — | Returned HTTP 404 (*"no longer available to new users"*). |
| `gemini-helium` / `gemini-4-helium` | **TIMED OUT** | >10s | Timed out on public REST endpoint. |

---

## 2. Critical `gemini-decision-2` Failure Mode & Fix

- **Root Cause:** `gemini-decision-2` evaluates every question in `questions: { ... }` **independently** — a separate `entity_exists` `noul` cannot see sibling `choice` criteria.
- **Verified Fix (10/10 live Telugu tests passed):** Removed blind `entity_exists` noul, embedded `none_or_new` escape hatches inside `customer` and `animal` choice maps with margin guards, added `customer_lookup` (0 output tokens), added `teluguToRoughLatin` offline phonetic matching, and escalated unclear queries to `callGeminiPureInsight` instead of static menus.

---

## 3. Mobile Voice & Layout Fixes

- **Continuous Manual-Stop Recording (`src/components/AISheet.tsx`):** Android Chrome kills `SpeechRecognition` on short pauses unless `rec.continuous = true`, accumulated transcripts live in refs, and `onend` restarts until user taps Stop/Send.
- **Cross-Browser Audio MIME:** `pickBestAudioMimeType()` probes `audio/webm;codecs=opus` → `audio/webm` → `audio/mp4` → `audio/ogg;codecs=opus` and strips `;codecs=...` before base64 upload.
- **Shed Number Collision Fix:** Strip `/(?:shed|farms?|షెడ్)\s*[12]/gi` before regex yield extraction (`src/services/aiService.ts`).
- **Mobile Width Clip:** `overflow-x: clip` on `html, body` (`src/index.css`) eliminates horizontal scroll at 420px.
- **Vite Env Types:** `src/vite-env.d.ts` fixes TS2339 on `ImportMeta.env`.

---

## 4. v4 UX Simplification Learnings (Owner Mockup Feedback)

After field-testing v3, the farm owner shared a simplified HTML reference mockup showing what felt cluttered vs genuinely helpful in daily farm use:

1. **Single Farm `MS Farms` > Multi-Shed Header Clutter:** Removing the `All | MS Farms 1 | MS Farms 2` header switcher immediately made the header calmer and freed vertical screen space above the fold.
2. **Flat 1-Tap Cattle Cards > 3D Flip Cards:** Hiding `Done` and `Schedule` behind a 3D flip added friction; putting `Next Date`, `Medicine`, `Reschedule / Reminder`, and `✓ Done` directly on flat cards cut common herd actions in half.
3. **100% Clean English UI > Bilingual Chrome Labels:** Putting Telugu parentheticals (`ఆదాయం − ఖర్చు`) on English buttons felt noisy; keeping chrome 100% crisp English while keeping Voice/Chat AI in natural spoken Telugu-English gives the cleanest experience.
4. **Drop `.ics` Calendar Exports:** Farm owners prefer simple in-app `Reschedule / Reminder` + `Overdue` alerts over managing phone `.ics` calendar files.
5. **High-Value Daily Workflows Added:**
   - **Month-End WhatsApp Bill Queue (`Send & Next 1/N`)** + editable preview + saved **UPI ID** + `Sent ✓` / `Paid ✓` badges.
   - **Extra Income (`+ Add Income`)** alongside Expenses in `Money → Balance` + CSV export.
   - **Saved Session Sheets Archive** (`Money → Sheets`) automatically saved when closing Morning/Evening sessions (via Slide or `Quick Close`).
   - **16-Item Vet Medicine Kit + Weight Dose Calculator (`kg → Oral ml / SC ml`) + 5-Stage Calving Care Guide**, all connected to our ₹0 Telugu AI Medicine lookup!

---

## 5. v5 Critical Bug Postmortem & Opus Craft Polish

### Root Cause of the Mobile "Blur & Stuck" Modal Freeze
- **Symptom:** Tapping Customer Edit, WhatsApp Bill Preview, or Send All Queue on a scrolled screen blurred the background and appeared completely frozen with no visible sheet.
- **Exact CSS Root Cause:** `.anim-in` in `src/index.css` used `@keyframes fadeUp { to { opacity: 1; transform: translateY(0); } }` with `animation-fill-mode: both`. Per the CSS Transforms specification, **any computed `transform` value other than `none` (even `translateY(0)`) establishes a new containing block for all descendant `position: fixed` elements**. Because the tab wrapper (`<div className="anim-in">`) was ~6,000px tall on 75-customer lists, every `fixed inset-0` modal rendered inside it blurred the entire 6,000px container while pinning the bottom sheet ~5,000px below the user's screen!
- **Permanent Dual Fix (Enforced in `scripts/doc-dry-run.mjs`):**
  1. `src/index.css` now animates individual `translate` ending in `translate: none` (never `transform: translateY(0)`).
  2. Every modal/drawer in the app now renders through `src/components/ModalSheet.tsx` (or `createPortal(..., document.body)` in `src/components/AISheet.tsx`) with ref-counted iOS-safe fixed-body scroll lock (`scrollY` save/restore), `overscroll-contain`, Escape close, and `interactive-widget=resizes-content` in `index.html`.

### Opus v5 Mobile Craft Upgrades
- **4-Level Warm Editorial Surface Hierarchy:** Canvas (`#F7F2E8`) → Porcelain Cards (`#FFFDF9` hairline + soft shadow) → ONE Dark Forest-Espresso Hero (`s-hero`) per screen → Semantic Wash Tints (`s-tint-gold` / `s-tint-emerald` / `s-tint-clay`).
- **Ergonomic Sizing & Zero Cramping:** Replaced cramped `grid-cols-5` filter bars with smooth horizontal `ChipRail`, upgraded sub-tabs to sliding `UnderlineTabs`, standardized 44px `.ms-input` fields and 44px+ hit targets (`.hit-slop`), elevated Money → Bills to crisp collapsed 68px **Accordion Cards** with aligned `84px` Fraunces amounts, and demoted the secondary Voice bar on Today so the hero + key stats breathe cleanly above the fold.
