# Learnings, Experiments & Verified Benchmarks

This engineering log preserves every live experiment, bug root cause, API benchmark, and design decision from MS Farms v1 through v3 so future iterations never regress or rediscover solved problems.

Back to index: [README.md](./README.md)

---

## 1. Gemini Model & API Benchmarks (Live Verified)

| Model / Endpoint | Status | Measured Latency | Key Finding / Rule |
| :--- | :--- | :--- | :--- |
| `gemini-decision-2` (`v1beta/decisions`) | **WORKING (Primary Stage-1)** | **0.4–0.6s** | **0 output tokens** (~$0.10/1M input ≈ ₹0.008/call). Supports up to 255 options per `choice` question (fits all 75 customers + 30 cattle in 1 pass). |
| `gemini-3.5-flash-lite` (`generateContent`) | **WORKING (Primary Stage-2)** | **0.8–1.5s** | Supports strict `responseSchema`, audio, vision OCR, and Telugu prose. **MUST use `thinkingConfig: { thinkingLevel: 'MINIMAL' }`** — passing `thinkingBudget: 0` fails with HTTP 400 on Gemini 3.x! |
| `gemini-2.5-flash` | **DEPRECATED / 404** | — | Returned HTTP 404 (*"no longer available to new users"*). Never fall back to this model. |
| `gemini-helium` / `gemini-4-helium` | **TIMED OUT** | >10s | Timed out on public REST endpoint; unsuitable for interactive voice UX. |

---

## 2. Critical `gemini-decision-2` Failure Mode & Fix

- **Symptom:** After asking for a dues summary showing *"మల్లికార్జున"*, asking `"మల్లికార్జున ఎంత బాకీ ఉన్నాడు?"` fell into a generic ambiguous intent list (*"మీరు ఏ పని చేయాలనుకుంటున్నారు?"*).
- **Root Cause (2 compounding bugs):**
  1. `gemini-decision-2` evaluates every question in `questions: { ... }` **independently**. Adding a separate `entity_exists` `noul` question meant it could NOT inspect the `customer` choice list and returned a low score!
  2. Unclassified queries hit a static canned menu instead of escalating to `callGeminiPureInsight`.
- **Verified Fix (10/10 live Telugu test cases passed):**
  1. Removed the blind `entity_exists` `noul` completely; added a `none_or_new` escape-hatch option inside `customer` and `animal` choice maps + probability margin guards (`margin < 0.15`).
  2. Added `customer_lookup` inside `insight_depth` so specific customer balance queries resolve at **0 output tokens**.
  3. Added `teluguToRoughLatin` offline phonetic transliterator so Telugu customer names match even offline.
  4. Included ALL active customers' billing rows in `buildLiveFarmSnapshotText(..., true)` for `callGeminiPureInsight`, and escalated any uncertain Decision-2 result to Pure Insight instead of a static menu.

---

## 3. Mobile Voice & Audio Recording Fixes

- **Symptom 1:** On Android phones, tapping Voice stopped immediately; Web Speech / TinyASR cut off mid-sentence before the owner finished speaking.
- **Fix (`src/components/AISheet.tsx`):**
  - Enabled `rec.continuous = true` + `rec.interimResults = true`.
  - Stored accumulated final transcript in React `useRef` (avoiding stale React closure state) and seamlessly restarted recognition inside `onend` while `!userStoppedRef.current`.
  - User now controls when recording ends via manual **Stop / Send**.
- **Symptom 2:** `MediaRecorder` failed on iOS Safari when hardcoded to `audio/webm`.
- **Fix:** Added `pickBestAudioMimeType()` probing `audio/webm;codecs=opus` → `audio/webm` → `audio/mp4` → `audio/ogg;codecs=opus`, passing `mr.start(250)`, and stripping `;codecs=...` before base64 upload to Gemini.

---

## 4. Parser, Layout & Tooling Fixes

1. **Shed Number Collision in Yield Parser:** `"షెడ్ 1 పాలు 38.5"` originally matched `1` instead of `38.5` in regex fallback. Fixed by stripping `/(?:shed|farms?|షెడ్)\s*[12]/gi` before extracting quantities (`src/services/aiService.ts`).
2. **Mobile Horizontal Overflow (420px):** Fixed 8–12px right-edge bleed by setting `overflow-x: clip` on `html, body` (`src/index.css`).
3. **Vite `ImportMeta.env` TypeScript Error (TS2339):** Fixed by adding `src/vite-env.d.ts` (`/// <reference types="vite/client" />`).
4. **Calendar Month Drift:** Naive `+30d` / `+90d` math drifts dates away from the 15th of each month (e.g., Nov 15 + 90d = Feb 13 instead of Feb 15). Replaced globally with exact calendar month math + end-of-month clamping (`addMonthsISO` in `src/utils/farmMath.ts`).
5. **Non-Interactive Claude Opus CLI Piping:** Running `claude -p --model opus` with `< /dev/null` hangs with empty output; piping the prompt via stdin (`cat << 'EOF' | claude -p --model opus --tools ""`) completes cleanly.

---

## 5. Coherent v3 Product Design Decisions (Co-Designed with Claude Opus)

When the farm owner requested Customer Details + WhatsApp Numbers, a Veterinary Medicine List, and Age-Based Deworming/Vaccination Reminders after field-testing v2, we intentionally rejected adding 3 separate tabs and instead unified the architecture:

1. **One Customer Row, Two Depths:** Kept the fast exception buttons on the `Deliveries` row, while tapping the customer name opens the **Customer Edit Drawer** (Today's session overrides at top + Permanent profile & WhatsApp below).
2. **Herd = Cattle + Reminders + Medicines:** Kept bottom nav at 4 tabs; grouped cattle cards, batch vaccination/deworming schedules, and the permanent Vet Medicine Kit as 3 sub-tabs inside `Herd` — allowing schedules to link directly to medicines and display Adult/Calf doses right where doses are administered.
3. **One Shared Google Sheets Importer (`PasteImportSheet`):** Built a single TSV/CSV paste sheet with copyable templates and preview validation reused by BOTH Customers and Medicines, eliminating duplicated import UX.
4. **Derived Age, Not Manual Flag Switching:** Storing optional `birthDate` and computing `isCalfOn(animal, refDate)` (`< 24 months`) ensures calves automatically graduate from 1-month deworming to 3-month mother cycles without manual bookkeeping.
5. **Zero-Cost Vet Kit AI Grounding:** Asking *"జ్వరం కి ఏ ఇంజెక్షన్ వేయాలి?"* resolves locally from the owner's own Medicine Kit in `0.01s` at `₹0` before touching any LLM, and Pure Insight AI always grounds on the owner's kit first with an explicit disclaimer if an item is missing.
