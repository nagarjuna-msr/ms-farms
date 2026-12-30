# 4-Lane Cognitive AI Router & Voice Architecture

This document explains how MS Farms achieves sub-second Telugu voice & chat understanding at near-zero AI cost while handling real-world ambiguities gracefully.

Back to index: [README.md](./README.md) · Related: [LEARNINGS_AND_EXPERIMENTS.md](./LEARNINGS_AND_EXPERIMENTS.md)

---

## Architecture Overview (`src/services/aiService.ts`)

Every user utterance flows through deterministic ₹0 guards first, then the **4-Lane Decision-2 Router**, escalating to **Gemini 3.5 Flash-Lite** only when deep analytical reasoning, multi-action extraction, audio transcription, or photo OCR is genuinely required.

```text
User Utterance (Voice / Text / Camera)
  │
  ├── [Camera / Direct Gemini Audio] ──► callGeminiMultimodal (gemini-3.5-flash-lite + responseSchema)
  │
  └── [Text / Web Speech Transcript]
        │
        ├── Stage 0A (₹0, ~10ms): isMedicineLookupIntent + findMedicineByQuery
        │     └── Matches owner's Medicine Kit by name OR Telugu/English symptoms -> Instant Dose Card!
        │
        ├── Stage 0B (₹0, ~10ms): Hard Cattle Tag Guard
        │     └── Explicit missing tag (e.g. "MS-35") -> ENTITY_NOT_FOUND + 1-tap Create Cattle chip
        │
        └── Stage 1 (~0.5s, 0 output tokens): run4LaneDecisionRouter (gemini-decision-2)
              ├── Lane 1: DIRECT_ACTION      (Delivery Off/Delta, Yield, Vaccine, Expense -> Confirm card)
              ├── Lane 2: INSIGHT_OR_CHAT    (Help / Customer Lookup [₹0 out] / Summary / Deep Insight LLM)
              ├── Lane 3: ENTITY_NOT_FOUND   (Missing customer/animal -> Near matches + Inline Create chip)
              └── Lane 4: AMBIGUOUS_CLARIFY  (Thin margin / missing qty/shed -> Targeted chips or Pure Insight)
```

---

## The 4 Cognitive Lanes (`RouterLane`)

| Lane | Trigger | User Experience | Cost |
| :--- | :--- | :--- | :--- |
| `DIRECT_ACTION` | Clear write intent + matched customer/animal/shed/number | Structured editable Confirm Card (+ optional warm Telugu reply in Chat mode) | ~₹0.008 (0 output tokens) |
| `INSIGHT_OR_CHAT` | Questions, greetings, customer balance lookup, medicine kit lookup, comparisons | Direct Telugu answer with live numbers (never forces a write action) | ₹0 (local/lookup) or ~₹0.04 (Pure Insight) |
| `ENTITY_NOT_FOUND` | Clear action, but spoken customer or cattle tag does not exist (`none_or_new` or tag guard) | Warm Telugu notice + near-match chips + **1-tap Inline Create & Continue** form | ~₹0.008 (0 output tokens) |
| `AMBIGUOUS_CLARIFY` | Thin probability margin (<0.15) between 2 real entities, or missing quantity/shed | Contextual tap chips (e.g., `+0.5L / +1.0L` or `MS Farms 1 / MS Farms 2`) — never a generic canned menu | ~₹0.008 (0 output tokens) |

---

## Critical `gemini-decision-2` Engineering Contract

1. **Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/decisions` with header `x-goog-api-key`.
2. **Independent Question Rule:** Every key in `questions: { ... }` is evaluated **independently** — a `noul` question CANNOT read the `criteria` map of a sibling `choice` question.
   - **Rule:** NEVER add a separate `entity_exists` `noul` question. Always embed a `none_or_new` escape-hatch option inside `customer` and `animal` choice maps and inspect `choice === 'none_or_new'`, `probabilities['none_or_new']`, and top-2 probability margin!
3. **255-Option Limit:** `customer` and `animal` criteria are capped at `.slice(0, 250)` + `none_or_new`, easily covering 75 customers and 30+ cattle in one pass.
4. **Never Dump Static Fallback Menus:** If Decision-2 cannot confidently classify an utterance, escalate cleanly to `callGeminiPureInsight` (with all 75 customers' billing, medicine kit, and upcoming schedules) so the assistant either answers directly or asks **one** specific clarifying question in Telugu.

---

## Verified Gemini 3.5 Flash-Lite Contract

- **Model ID:** `gemini-3.5-flash-lite` (`generateContent`)
- **Required Thinking Config:** `thinkingConfig: { thinkingLevel: 'MINIMAL' }`.
  - Do NOT pass `thinkingBudget: 0` (returns HTTP 400 on Gemini 3.x models).
- **Snapshot Grounding (`buildLiveFarmSnapshotText`):**
  - Includes Today Morning/Evening totals, Two-Shed yields, Monthly P&L, Shed 1 vs Shed 2 split, Expense breakdown, Top Pending Dues, ALL 75 active customers' billing rows (when `includeAllCustomersBilling = true`), `UPCOMING VACCINATION & DEWORMING SCHEDULES`, and `OWNER VET MEDICINE KIT`.
- **Veterinary Safety Guard:** Pure Insight is instructed to cite the owner's `OWNER VET MEDICINE KIT` first; if a queried medicine/symptom is absent from the kit, it prefixes the answer with *"మీ మెడిసిన్ కిట్ లో ఇది లేదు (జనరల్ సలహా — వెట్ డాక్టర్ ని సంప్రదించండి):"* before giving brief guidance.

---

## Zero-Cost Offline & Medicine Kit Lookup

When offline (or before spending API tokens on clear lookups):
- **`findMedicineByQuery` (`src/services/aiService.ts`):** Matches medicine names AND Telugu/English symptom synonyms (Fever/జ్వరం → Melonex, Deworming/నులిపురుగులు → Albomar/Fentas, Weakness/నీరసం → Tribivet, Calcium/కాల్షియం → Calborol, Mastitis/పొదుగు → Oxytetracycline, Bloat/కడుపు ఉబ్బరం → Bloatosil). Formats Adult & Calf doses via `formatMedicineCardReply`.
- **`teluguToRoughLatin` + `findCustomerOffline`:** Transliterates Telugu script phonetically (e.g., `మల్లికార్జున` → `mallikarjuna`) so offline customer balance lookups and delivery exceptions work even without internet.

---

## Mobile Voice Architecture (`src/components/AISheet.tsx`)

- **Continuous Manual-Stop Recording:** Android Chrome aggressively terminates `SpeechRecognition` on short pauses. `AISheet` sets `rec.continuous = true`, stores accumulated finals in React refs (never stale closure state), and auto-restarts on `onend` while `!userStoppedRef.current` until the user taps **Stop / Send**.
- **Cross-Browser `MediaRecorder`:** Auto-selects MIME via `pickBestAudioMimeType()` (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4` → `audio/ogg;codecs=opus`), starts with `mr.start(250)`, and strips `;codecs=...` before base64 upload to Gemini.
- **Persistent Chat Memory:** Stores the latest 12 messages in `localStorage` (`ms_farms_chat_v2`) and passes the last 6 `ChatTurn` entries to Gemini so follow-up corrections (*"కాదు సాయంత్రం, 1 లీటర్"*) work naturally.
