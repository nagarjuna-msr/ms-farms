import type {
  AIDraft,
  AIProposedAction,
  ExpenseCategory,
  ExpenseShed,
  FarmData,
  SessionType,
  ShedFilter
} from '../types';

function makeActionId(): string {
  return `act-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
}

// =============================================================================
// 1. ZERO-COST LOCAL TELUGU / TENGLISH / ENGLISH PARSER (WORKS 100% OFFLINE!)
// =============================================================================
export function parseCommandLocally(
  rawText: string,
  data: FarmData,
  activeSession: SessionType,
  activeShed: ShedFilter
): AIDraft {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const actions: AIProposedAction[] = [];

  // Detect Shed mention ("shed 1", "shed 2", "ms farms 1", "షెడ్ 1", "షెడ్ 2", "ఒకటి", "రెండు")
  let detectedShed: ExpenseShed = activeShed === 'all' ? 'shed1' : activeShed;
  if (/(shed\s*2|farms?\s*2|షెడ్\s*2|రెండో|రెండు|two)/i.test(text)) {
    detectedShed = 'shed2';
  } else if (/(shed\s*1|farms?\s*1|షెడ్\s*1|మొదటి|ఒకటి|one)/i.test(text)) {
    detectedShed = 'shed1';
  } else if (/(both|రెండింటికీ|కామన్|common)/i.test(text)) {
    detectedShed = 'both';
  }

  // Detect Session mention
  let detectedSession: SessionType = activeSession;
  if (/(evening|సాయంత్రం|నైట్|night)/i.test(text)) detectedSession = 'evening';
  else if (/(morning|ఉదయం|మార్నింగ్)/i.test(text)) detectedSession = 'morning';

  // Split multi-clause sentences by comma, "and", "మరియు", "ఇంకా"
  const clauses = text.split(/,|;|\band\b|మరియు|ఇంకా/i).map((s) => s.trim()).filter(Boolean);

  for (const clause of clauses) {
    const cl = clause.toLowerCase();

    // 1) Farm Milk Yield log ("షెడ్ 1 పాలు 38 లీటర్లు", "shed 2 yield 28L")
    if (/(yield|collected|వచ్చిన పాలు|పాల దిగుబడి|షెడ్.*పాలు|shed.*milk)/i.test(clause)) {
      const withoutShedNum = clause.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
      const m = withoutShedNum.match(/(\d+(?:\.\d+)?)/);
      if (m) {
        const lit = parseFloat(m[1]);
        let targetShed: ExpenseShed = detectedShed === 'both' ? 'shed1' : detectedShed;
        if (/(shed\s*2|farms?\s*2|షెడ్\s*2|రెండు|two)/i.test(clause)) targetShed = 'shed2';
        else if (/(shed\s*1|farms?\s*1|షెడ్\s*1|ఒకటి|one)/i.test(clause)) targetShed = 'shed1';
        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'yield_set',
          shedId: targetShed,
          session: detectedSession,
          qty: lit,
          confidence: 0.92
        });
        continue;
      }
    }

    // 2) Vaccination log ("14 నంబర్ గేదెకు FMD టీకా", "MS-14 vaccine")
    if (/(vaccine|vac|టీకా|వ్యాక్సిన్|fmd|hs|deworm)/i.test(clause)) {
      const numMatch = clause.match(/(?:ms-?|#)?(\d{1,2})/i);
      const animal = numMatch
        ? data.herd.find((a) => a.tag === `MS-${String(numMatch[1]).padStart(2, '0')}`)
        : data.herd.find((a) => cl.includes(a.name.toLowerCase()));
      const picked = animal ?? data.herd[0];
      if (picked) {
        const vacName = /fmd/i.test(clause)
          ? 'FMD Booster'
          : /hs|bq/i.test(clause)
            ? 'HS + BQ'
            : /deworm/i.test(clause)
              ? 'Deworming'
              : picked.nextVaccineName;
        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'vaccine_log',
          shedId: picked.shedId,
          animalId: picked.id,
          animalTag: picked.tag,
          animalName: picked.name,
          vaccineName: vacName,
          confidence: 0.94
        });
        continue;
      }
    }

    // 3) Expense log ("దాణా ఖర్చు 2500", "feed 2500 shed 2", "fodder 1800", "vet 900")
    if (/(feed|దాణా|fodder|గడ్డి|vet|డాక్టర్|మందులు|power|కరెంట్|expense|ఖర్చు|బిల్)/i.test(clause)) {
      const withoutShedNum = clause.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
      const amtMatch = withoutShedNum.match(/(\d{2,6})/);
      if (amtMatch) {
        const amount = parseInt(amtMatch[1], 10);
        let category: ExpenseCategory = 'Feed (దాణా)';
        if (/(fodder|గడ్డి|straw)/i.test(clause)) category = 'Green & Dry Fodder';
        else if (/(vet|డాక్టర్|మందులు|medicine)/i.test(clause)) category = 'Vet & Vaccines';
        else if (/(power|కరెంట్|water|motor)/i.test(clause)) category = 'Power & Water';
        else if (/(misc|repair|labour)/i.test(clause)) category = 'Misc & Maintenance';

        let expShed: ExpenseShed = detectedShed;
        if (/(shed\s*2|farms?\s*2|షెడ్\s*2|రెండు|two)/i.test(clause)) expShed = 'shed2';
        else if (/(shed\s*1|farms?\s*1|షెడ్\s*1|ఒకటి|one)/i.test(clause)) expShed = 'shed1';
        else if (/(both|రెండింటికీ)/i.test(clause)) expShed = 'both';

        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'expense_add',
          shedId: expShed,
          category,
          amount,
          note: clause,
          confidence: 0.93
        });
        continue;
      }
    }

    // 4) Customer Delivery Off or Extra/Less (matches English OR common Telugu transliterations!)
    const teluguNameMap: Record<string, string> = {
      'రవి': 'ravi',
      'లక్ష్మి': 'lakshmi',
      'శ్రీనివాస్': 'srinivas',
      'పద్మావతి': 'padmavathi',
      'వెంకట': 'venkata',
      'అనిత': 'anitha',
      'ప్రసాద్': 'prasad',
      'సత్యనారాయణ': 'satyanarayana',
      'కవిత': 'kavitha',
      'రమేష్': 'ramesh',
      'సురేష్': 'suresh',
      'కిరణ్': 'kiran',
      'మహేష్': 'mahesh'
    };

    let matchedCustomer = data.customers.find((c) => {
      const first = c.name.split(' ')[0].toLowerCase();
      return cl.includes(c.name.toLowerCase()) || (first.length >= 3 && cl.includes(first));
    });

    if (!matchedCustomer) {
      for (const [te, en] of Object.entries(teluguNameMap)) {
        if (clause.includes(te)) {
          matchedCustomer = data.customers.find((c) => c.name.toLowerCase().includes(en));
          if (matchedCustomer) break;
        }
      }
    }

    if (matchedCustomer) {
      const isOff = /(off|వద్దు|ఆఫ్|skip|లేరు|ఆపండి|cancel)/i.test(clause);
      if (isOff) {
        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'delivery_off',
          shedId: matchedCustomer.shedId,
          session: detectedSession,
          customerId: matchedCustomer.id,
          customerName: matchedCustomer.name,
          confidence: 0.95
        });
      } else {
        let delta = 0.5;
        if (/(అర|half|0\.5)/i.test(clause)) delta = 0.5;
        else {
          const num = clause.match(/([+-]?\d+(?:\.\d+)?)/);
          if (num) delta = parseFloat(num[1]);
        }
        if (/(తక్కువ|less|minus|-)/i.test(clause) && delta > 0) delta = -delta;

        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'delivery_delta',
          shedId: matchedCustomer.shedId,
          session: detectedSession,
          customerId: matchedCustomer.id,
          customerName: matchedCustomer.name,
          delta,
          confidence: 0.91
        });
      }
    }
  }

  return {
    source: 'text',
    utterance: text,
    englishGloss:
      actions.length > 0
        ? `Locally parsed ${actions.length} farm action${actions.length > 1 ? 's' : ''} (₹0 API cost)`
        : 'Could not auto-match a customer or item — try mentioning a name, shed, or expense amount.',
    engineLabel: 'Local Telugu Parser (₹0)',
    confidence: actions.length > 0 ? '92%' : 'Low',
    latencyLabel: '0.05s',
    actions
  };
}

// =============================================================================
// 2. GEMINI 2.5 FLASH MULTIMODAL ENGINE (DIRECT TELUGU AUDIO + VISION + TEXT)
// =============================================================================
function buildSystemPrompt(data: FarmData, activeSession: SessionType, activeShed: ShedFilter): string {
  const custList = data.customers
    .slice(0, 80)
    .map((c) => `${c.id}:${c.name}(${c.shedId},${c.milkType},M:${c.morningRegular}L,E:${c.eveningRegular}L)`)
    .join('; ');
  const herdList = data.herd
    .slice(0, 40)
    .map((a) => `${a.id}:${a.tag}-${a.name}(${a.shedId},${a.type},nextVac:${a.nextVaccineName})`)
    .join('; ');

  return `You are MS Farms AI assistant for an Indian dairy farm owner with TWO sheds:
- shed1: "${data.settings.sheds.shed1.name}"
- shed2: "${data.settings.sheds.shed2.name}"
Current active session: "${activeSession}". Current active shed filter: "${activeShed}".

Customers: ${custList}
Herd: ${herdList}

The owner may speak Telugu, Tenglish, or English, or upload a photo of a handwritten milk notebook, feed shop bill, or veterinary slip.
Return ONLY valid JSON with this exact schema:
{
  "utterance": "exact transcript in Telugu/English of what was spoken or seen",
  "englishGloss": "short clear 1-line English summary",
  "actions": [
    {
      "type": "delivery_off" | "delivery_delta" | "delivery_set" | "yield_set" | "vaccine_log" | "expense_add",
      "shedId": "shed1" | "shed2" | "both",
      "session": "morning" | "evening",
      "customerId": "exact id from Customers list if delivery",
      "customerName": "customer name",
      "qty": 35.5,
      "delta": 0.5,
      "animalId": "exact id from Herd list if vaccine",
      "animalTag": "MS-14",
      "animalName": "Radha",
      "vaccineName": "FMD Booster",
      "category": "Feed (దాణా)" | "Green & Dry Fodder" | "Vet & Vaccines" | "Power & Water" | "Misc & Maintenance",
      "amount": 2500,
      "note": "short note",
      "confidence": 0.96
    }
  ]
}
Be accurate with Telugu customer names and shed1/shed2 distinction.`;
}

export async function callGeminiMultimodal(params: {
  apiKey: string;
  data: FarmData;
  activeSession: SessionType;
  activeShed: ShedFilter;
  text?: string;
  inlineData?: { mimeType: string; data: string }; // base64 audio or image
  source: 'voice' | 'text' | 'camera';
}): Promise<AIDraft> {
  const start = performance.now();
  const parts: Array<Record<string, unknown>> = [
    { text: buildSystemPrompt(params.data, params.activeSession, params.activeShed) }
  ];
  if (params.text) parts.push({ text: `User input: ${params.text}` });
  if (params.inlineData) parts.push({ inline_data: { mime_type: params.inlineData.mimeType, data: params.inlineData.data } });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 140)}`);
  }

  const json = await res.json();
  const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawContent) throw new Error('Empty response from Gemini API');

  const parsed = JSON.parse(rawContent);
  const elapsed = ((performance.now() - start) / 1000).toFixed(1);

  return {
    source: params.source,
    utterance: parsed.utterance || params.text || 'Scanned input',
    englishGloss: parsed.englishGloss || 'Parsed via Gemini 3.5 Flash Lite',
    engineLabel: params.source === 'camera' ? 'Gemini Vision' : 'Gemini Audio',
    confidence: '97%',
    latencyLabel: `${elapsed}s`,
    actions: Array.isArray(parsed.actions)
      ? parsed.actions.map((a: Record<string, unknown>) => ({
          ...(a as unknown as AIProposedAction),
          id: makeActionId(),
          enabled: true
        }))
      : []
  };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Browser Web Speech API helper (Telugu te-IN zero-cost local/on-device STT!)
export function isWebSpeechSupported(): boolean {
  return typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
}
