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

const VALID_CATEGORIES: ExpenseCategory[] = [
  'Feed (దాణా)',
  'Green & Dry Fodder',
  'Vet & Vaccines',
  'Power & Water',
  'Misc & Maintenance'
];

function normalizeCategory(raw?: string): ExpenseCategory {
  if (!raw) return 'Feed (దాణా)';
  const exact = VALID_CATEGORIES.find((c) => c.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  if (/(fodder|grass|straw|గడ్డి)/i.test(raw)) return 'Green & Dry Fodder';
  if (/(vet|vac|med|doctor|మందు|టీకా)/i.test(raw)) return 'Vet & Vaccines';
  if (/(power|elec|water|motor|కరెంట్)/i.test(raw)) return 'Power & Water';
  if (/(misc|labour|repair|other)/i.test(raw)) return 'Misc & Maintenance';
  return 'Feed (దాణా)';
}

function resolveActionEntities(
  rawActions: Array<Record<string, unknown>>,
  data: FarmData,
  activeSession: SessionType,
  activeShed: ShedFilter
): AIProposedAction[] {
  return rawActions.map((raw) => {
    const a = { ...(raw as unknown as AIProposedAction) };
    a.id = makeActionId();
    a.enabled = true;
    a.session = a.session === 'evening' ? 'evening' : a.session === 'morning' ? 'morning' : activeSession;

    // Resolve customerId if Gemini only provided customerName or fuzzy match
    if (a.type === 'delivery_off' || a.type === 'delivery_delta' || a.type === 'delivery_set') {
      let cust = a.customerId ? data.customers.find((c) => c.id === a.customerId) : undefined;
      if (!cust && a.customerName) {
        const q = a.customerName.toLowerCase().trim();
        cust =
          data.customers.find((c) => c.name.toLowerCase() === q) ||
          data.customers.find((c) => c.name.toLowerCase().includes(q)) ||
          data.customers.find((c) => q.includes(c.name.split(' ')[0].toLowerCase()));
      }
      if (cust) {
        a.customerId = cust.id;
        a.customerName = cust.name;
        a.shedId = cust.shedId;
      }
      if (a.type === 'delivery_delta' && (a.delta === undefined || a.delta === 0)) {
        a.delta = 0.5;
      }
    }

    // Resolve animalId if Gemini only provided animalTag or animalName
    if (a.type === 'vaccine_log') {
      let animal = a.animalId ? data.herd.find((h) => h.id === a.animalId) : undefined;
      if (!animal && a.animalTag) {
        const num = a.animalTag.match(/(\d{1,2})/)?.[1];
        if (num) {
          const normalizedTag = `MS-${num.padStart(2, '0')}`;
          animal = data.herd.find((h) => h.tag.toUpperCase() === normalizedTag);
        }
      }
      if (!animal && a.animalName) {
        const q = a.animalName.toLowerCase().trim();
        animal = data.herd.find((h) => h.name.toLowerCase().includes(q));
      }
      if (animal) {
        a.animalId = animal.id;
        a.animalTag = animal.tag;
        a.animalName = animal.name;
        a.shedId = animal.shedId;
        if (!a.vaccineName) a.vaccineName = animal.nextVaccineName;
      }
    }

    // Normalize expense category & shed
    if (a.type === 'expense_add') {
      a.category = normalizeCategory(a.category);
      if (!a.shedId) a.shedId = activeShed === 'all' ? 'shed1' : activeShed;
    }

    // Normalize yield shed
    if (a.type === 'yield_set') {
      if (a.shedId !== 'shed1' && a.shedId !== 'shed2') {
        a.shedId = activeShed === 'shed2' ? 'shed2' : 'shed1';
      }
    }

    return a;
  });
}

// =============================================================================
// 1. ZERO-COST LOCAL TELUGU / TENGLISH / ENGLISH PARSER (OFFLINE FALLBACK)
// =============================================================================
export function parseCommandLocally(
  rawText: string,
  data: FarmData,
  activeSession: SessionType,
  activeShed: ShedFilter
): AIDraft {
  const text = rawText.trim();
  const actions: AIProposedAction[] = [];

  let detectedShed: ExpenseShed = activeShed === 'all' ? 'shed1' : activeShed;
  if (/(shed\s*2|farms?\s*2|షెడ్\s*2|రెండో|రెండు|two)/i.test(text)) {
    detectedShed = 'shed2';
  } else if (/(shed\s*1|farms?\s*1|షెడ్\s*1|మొదటి|ఒకటి|one)/i.test(text)) {
    detectedShed = 'shed1';
  } else if (/(both|రెండింటికీ|కామన్|common)/i.test(text)) {
    detectedShed = 'both';
  }

  let detectedSession: SessionType = activeSession;
  if (/(evening|సాయంత్రం|నైట్|night)/i.test(text)) detectedSession = 'evening';
  else if (/(morning|ఉదయం|మార్నింగ్)/i.test(text)) detectedSession = 'morning';

  const clauses = text.split(/,|;|\band\b|మరియు|ఇంకా/i).map((s) => s.trim()).filter(Boolean);

  for (const clause of clauses) {
    const cl = clause.toLowerCase();

    // 1) Farm Milk Yield
    if (/(yield|collected|వచ్చిన పాలు|పాల దిగుబడి|షెడ్.*పాలు|shed.*milk|లీటర్లు వచ్చాయి)/i.test(clause)) {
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

    // 2) Vaccination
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

    // 3) Expense
    if (/(feed|దాణా|fodder|గడ్డి|vet|డాక్టర్|మందులు|power|కరెంట్|expense|ఖర్చు|బిల్)/i.test(clause)) {
      const withoutShedNum = clause.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
      const amtMatch = withoutShedNum.match(/(\d{2,6})/);
      if (amtMatch) {
        const amount = parseInt(amtMatch[1], 10);
        let expShed: ExpenseShed = detectedShed;
        if (/(shed\s*2|farms?\s*2|షెడ్\s*2|రెండు|two)/i.test(clause)) expShed = 'shed2';
        else if (/(shed\s*1|farms?\s*1|షెడ్\s*1|ఒకటి|one)/i.test(clause)) expShed = 'shed1';
        else if (/(both|రెండింటికీ)/i.test(clause)) expShed = 'both';

        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'expense_add',
          shedId: expShed,
          category: normalizeCategory(clause),
          amount,
          note: clause,
          confidence: 0.93
        });
        continue;
      }
    }

    // 4) Customer Delivery
    const teluguNameMap: Record<string, string> = {
      'రవి': 'ravi', 'లక్ష్మి': 'lakshmi', 'శ్రీనివాస్': 'srinivas',
      'పద్మావతి': 'padmavathi', 'వెంకట': 'venkata', 'అనిత': 'anitha',
      'ప్రసాద్': 'prasad', 'సత్యనారాయణ': 'satyanarayana', 'కవిత': 'kavitha',
      'రమేష్': 'ramesh', 'సురేష్': 'suresh', 'కిరణ్': 'kiran', 'మహేష్': 'mahesh'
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
        : 'Add Gemini API Key in Settings for full natural Telugu understanding, or mention a customer name / shed / amount.',
    engineLabel: 'Local Telugu Parser (₹0)',
    confidence: actions.length > 0 ? '90%' : 'Low',
    latencyLabel: '0.05s',
    actions
  };
}

// =============================================================================
// 2. GEMINI 3.5 FLASH LITE (STRICT JSON SCHEMA + MINIMAL THINKING = ~1.5s!)
// =============================================================================
const ACTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    utterance: { type: 'STRING' },
    englishGloss: { type: 'STRING' },
    actions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            enum: ['delivery_off', 'delivery_delta', 'delivery_set', 'yield_set', 'vaccine_log', 'expense_add']
          },
          shedId: { type: 'STRING', enum: ['shed1', 'shed2', 'both'] },
          session: { type: 'STRING', enum: ['morning', 'evening'] },
          customerId: { type: 'STRING' },
          customerName: { type: 'STRING' },
          qty: { type: 'NUMBER' },
          delta: { type: 'NUMBER' },
          animalId: { type: 'STRING' },
          animalTag: { type: 'STRING' },
          animalName: { type: 'STRING' },
          vaccineName: { type: 'STRING' },
          category: {
            type: 'STRING',
            enum: [
              'Feed (దాణా)',
              'Green & Dry Fodder',
              'Vet & Vaccines',
              'Power & Water',
              'Misc & Maintenance'
            ]
          },
          amount: { type: 'NUMBER' },
          note: { type: 'STRING' }
        },
        required: ['type']
      }
    }
  },
  required: ['utterance', 'englishGloss', 'actions']
};

function buildSystemPrompt(data: FarmData, activeSession: SessionType, activeShed: ShedFilter): string {
  const custList = data.customers
    .slice(0, 100)
    .map((c) => `${c.id}|${c.name}|${c.shedId}|${c.milkType}|M:${c.morningRegular}L|E:${c.eveningRegular}L`)
    .join('\n');
  const herdList = data.herd
    .slice(0, 50)
    .map((a) => `${a.id}|${a.tag}|${a.name}|${a.shedId}|${a.type}|nextVac:${a.nextVaccineName}`)
    .join('\n');

  return `You are MS Farms AI assistant for an Indian dairy farm owner in Telugu/English with TWO sheds:
- shed1 = "${data.settings.sheds.shed1.name}" (also called shed 1, షెడ్ 1, మొదటి షెడ్)
- shed2 = "${data.settings.sheds.shed2.name}" (also called shed 2, షెడ్ 2, రెండో షెడ్)
Current active session: "${activeSession}". Current shed filter: "${activeShed}".

CUSTOMERS (id|name|shed|milkType|morning|evening):
${custList || '(none yet)'}

HERD (id|tag|name|shed|type|nextVaccine):
${herdList || '(none yet)'}

RULES:
1. Extract EVERY action mentioned in the Telugu/Tenglish/English voice, text, or scanned photo.
2. Action types:
   - Customer skipping/off today ("వద్దు", "ఆఫ్", "off", "skip", "లేరు") -> type="delivery_off", include exact customerId & customerName & session.
   - Customer extra or less milk ("ఎక్స్‌ట్రా", "అర లీటర్ ఎక్కువ", "+0.5", "తక్కువ") -> type="delivery_delta", delta=+0.5 or -0.5, include exact customerId & customerName & session.
   - Customer exact liters for today ("2 లీటర్లు ఇచ్చా") -> type="delivery_set", qty=2, include exact customerId & customerName & session.
   - Total milk collected at farm/shed ("షెడ్ 1 లో 38 లీటర్లు వచ్చాయి", "yield 35L") -> type="yield_set", shedId="shed1" or "shed2", session, qty=number.
   - Cattle vaccination ("14 నంబర్ గేదెకు టీకా", "MS-14 FMD vaccine") -> type="vaccine_log", exact animalId, animalTag, animalName, vaccineName.
   - Any farm expense ("దాణా 2500", "గడ్డి 3000", "డాక్టర్ 800", feed shop bill) -> type="expense_add", shedId ("shed1"|"shed2"|"both"), category, amount, note.
3. Match Telugu names phonetically to the CUSTOMERS / HERD lists (e.g. "రవి" -> Ravi Kumar, "లక్ష్మి" -> Lakshmi Narayana, "శ్రీనివాస్" -> Srinivas Rao, "రాధ" -> MS-14 Radha).
4. Always populate "utterance" with the exact Telugu/English transcript heard or read, and "englishGloss" with a short 1-line English summary.`;
}

export async function callGeminiMultimodal(params: {
  apiKey: string;
  data: FarmData;
  activeSession: SessionType;
  activeShed: ShedFilter;
  text?: string;
  inlineData?: { mimeType: string; data: string };
  source: 'voice' | 'text' | 'camera';
  engineLabelOverride?: string;
}): Promise<AIDraft> {
  const start = performance.now();
  const parts: Array<Record<string, unknown>> = [
    { text: buildSystemPrompt(params.data, params.activeSession, params.activeShed) }
  ];
  if (params.text) parts.push({ text: `Owner input: ${params.text}` });
  if (params.inlineData) {
    parts.push({
      inline_data: { mime_type: params.inlineData.mimeType, data: params.inlineData.data }
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.1,
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
        responseMimeType: 'application/json',
        responseSchema: ACTION_RESPONSE_SCHEMA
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
  const resolvedActions = Array.isArray(parsed.actions)
    ? resolveActionEntities(parsed.actions, params.data, params.activeSession, params.activeShed)
    : [];

  return {
    source: params.source,
    utterance: parsed.utterance || params.text || 'Scanned input',
    englishGloss: parsed.englishGloss || 'Parsed via Gemini 3.5 Flash Lite',
    engineLabel:
      params.engineLabelOverride ||
      (params.source === 'camera' ? 'Gemini Vision' : 'Gemini Audio'),
    confidence: '97%',
    latencyLabel: `${elapsed}s`,
    actions: resolvedActions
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

export function isWebSpeechSupported(): boolean {
  return typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
}
