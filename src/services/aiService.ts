import type {
  AIDraft,
  AIProposedAction,
  ExpenseCategory,
  ExpenseShed,
  FarmData,
  QuickChoiceChip,
  SessionType,
  ShedFilter
} from '../types';
import { currentMonthISO, todayISO } from '../data/seed';
import {
  formatINR,
  getAnimalVaccineStatus,
  getCustomerMonthlyBill,
  getHerdVaccineSummary,
  getMonthlyFinances,
  getSessionStats,
  getShedName,
  getShedYieldForSession
} from '../utils/farmMath';

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

function makeActionId(): string {
  return `act-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
}

function makeChipId(): string {
  return `chip-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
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

// =============================================================================
// LIVE FARM SNAPSHOT & ZERO-COST LOCAL ANSWERS
// =============================================================================
export function buildLiveFarmSnapshotText(
  data: FarmData,
  activeDate: string,
  activeSession: SessionType,
  activeShed: ShedFilter
): string {
  const mAll = getSessionStats(data, activeDate, 'morning', 'all');
  const eAll = getSessionStats(data, activeDate, 'evening', 'all');
  const s1M = getShedYieldForSession(data, activeDate, 'morning', 'shed1');
  const s2M = getShedYieldForSession(data, activeDate, 'morning', 'shed2');
  const s1E = getShedYieldForSession(data, activeDate, 'evening', 'shed1');
  const s2E = getShedYieldForSession(data, activeDate, 'evening', 'shed2');
  const monthISO = currentMonthISO();
  const finAll = getMonthlyFinances(data, monthISO, 'all');
  const finS1 = getMonthlyFinances(data, monthISO, 'shed1');
  const finS2 = getMonthlyFinances(data, monthISO, 'shed2');
  const vac = getHerdVaccineSummary(data, activeShed);

  const overdueAnimals = data.herd
    .filter((a) => getAnimalVaccineStatus(a).status !== 'clear')
    .slice(0, 8)
    .map((a) => `${a.tag} ${a.name} (${getShedName(data, a.shedId)}, ${a.nextVaccineName}, ${getAnimalVaccineStatus(a).label})`)
    .join('; ');

  const topDues = data.customers
    .filter((c) => c.active)
    .map((c) => ({ name: c.name, shed: getShedName(data, c.shedId), due: getCustomerMonthlyBill(data, c, monthISO).balanceDue }))
    .filter((x) => x.due > 0)
    .sort((a, b) => b.due - a.due)
    .slice(0, 6)
    .map((x) => `${x.name} (${x.shed}): ${formatINR(x.due)}`)
    .join(', ');

  const expByCat: Record<string, number> = {};
  for (const e of finAll.expenses) {
    expByCat[e.category] = (expByCat[e.category] || 0) + e.amount;
  }
  const expSummary = Object.entries(expByCat)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}: ${formatINR(v)}`)
    .join(', ');

  return [
    `Date: ${activeDate} | Active session: ${activeSession} | Active view: ${getShedName(data, activeShed)}`,
    `Morning Delivery: ${mAll.delivered}L (${mAll.activeHomes}/${mAll.totalAssignedHomes} homes, ${mAll.offCount} off, Sales ${formatINR(mAll.revenue)})`,
    `Evening Delivery: ${eAll.delivered}L (${eAll.activeHomes}/${eAll.totalAssignedHomes} homes, ${eAll.offCount} off, Sales ${formatINR(eAll.revenue)})`,
    `Shed Yields Today: ${data.settings.sheds.shed1.name} = ${s1M}L morning + ${s1E}L evening (${(s1M + s1E).toFixed(1)}L total); ${data.settings.sheds.shed2.name} = ${s2M}L morning + ${s2E}L evening (${(s2M + s2E).toFixed(1)}L total)`,
    `Monthly P&L (${monthISO}) Combined: Income ${formatINR(finAll.totalRevenue)}, Expenses ${formatINR(finAll.totalExpenses)}, Net Profit ${formatINR(finAll.netProfit)}, Pending Dues ${formatINR(finAll.totalDue)}`,
    `Monthly Shed Split: ${data.settings.sheds.shed1.name} Profit ${formatINR(finS1.netProfit)} (Rev ${formatINR(finS1.totalRevenue)}, Exp ${formatINR(finS1.totalExpenses)}) | ${data.settings.sheds.shed2.name} Profit ${formatINR(finS2.netProfit)} (Rev ${formatINR(finS2.totalRevenue)}, Exp ${formatINR(finS2.totalExpenses)})`,
    `Expense Breakdown: ${expSummary || 'None'}`,
    `Top Pending Dues: ${topDues || 'All settled'}`,
    `Cattle & Vaccines: ${data.herd.length} total (${vac.overdue} overdue, ${vac.due} due soon). Details: ${overdueAnimals || 'All clear'}`
  ].join('\n');
}

export function buildStaticTeluguHelpReply(data: FarmData): string {
  const s1 = data.settings.sheds.shed1.name;
  const s2 = data.settings.sheds.shed2.name;
  return `నమస్కారం అండి! నేను మీ **MS Farms** అసిస్టెంట్. నేను ఈ పనులన్నీ మీ కోసం సెకన్లలో చేస్తాను:

• **రోజువారీ పాలు & డెలివరీ:** "రవి గారికి ఈరోజు పాలు వద్దు", "లక్ష్మి గారికి అర లీటర్ ఎక్స్‌ట్రా"
• **రెండు షెడ్స్ పాల దిగుబడి:** "${s1} ఉదయం పాలు 38.5L", "${s2} సాయంత్రం పాలు 20L"
• **ఖర్చులు & బిల్ స్కాన్:** "షెడ్ 2 దాణా ఖర్చు 2500" లేదా షాప్ బిల్ ఫోటో తీయండి
• **పశువుల వ్యాక్సినేషన్:** "14 నంబర్ గేదెకు FMD టీకా వేశాను"
• **అనాలసిస్ & ఇన్‌సైట్స్:** "ఈరోజు ఫామ్ సమ్మరీ చెప్పు", "షెడ్ 1 vs షెడ్ 2 కంపేర్ చెయ్", "ఎవరి దగ్గర బాకీ ఉంది?"

ఏదైనా కొత్త పేరు లేదా గేదె నంబర్ చెప్తే, మీ పర్మిషన్ తోనే కొత్తగా యాడ్ చేసి కొనసాగిస్తాను!`;
}

export function answerFarmQuestionLocally(
  query: string,
  data: FarmData,
  activeDate: string,
  activeShed: ShedFilter
): string {
  const q = query.toLowerCase();
  const monthISO = currentMonthISO();
  const mStats = getSessionStats(data, activeDate, 'morning', activeShed);
  const eStats = getSessionStats(data, activeDate, 'evening', activeShed);
  const s1M = getShedYieldForSession(data, activeDate, 'morning', 'shed1');
  const s2M = getShedYieldForSession(data, activeDate, 'morning', 'shed2');
  const fin = getMonthlyFinances(data, monthISO, activeShed);
  const vac = getHerdVaccineSummary(data, activeShed);

  if (/(బాకీ|due|pending|బిల్|అప్పు|balance)/i.test(q)) {
    const top = data.customers
      .filter((c) => c.active && (activeShed === 'all' || c.shedId === activeShed))
      .map((c) => ({ name: c.name, due: getCustomerMonthlyBill(data, c, monthISO).balanceDue }))
      .filter((x) => x.due > 0)
      .sort((a, b) => b.due - a.due)
      .slice(0, 5);
    if (top.length === 0) return `ఈ నెల అన్ని కస్టమర్ బిల్లులు సెటిల్ అయ్యాయి అండి! పెండింగ్ బాకీ ₹0.`;
    return `ఈ నెల మొత్తం పెండింగ్ బాకీ **${formatINR(fin.totalDue)}** అండి.\n\nఎక్కువ బాకీ ఉన్నవాళ్ళు:\n${top
      .map((x, i) => `${i + 1}. ${x.name} — **${formatINR(x.due)}**`)
      .join('\n')}`;
  }

  if (/(టీకా|వ్యాక్సిన్|vaccine|గేదె|పశువు|herd)/i.test(q)) {
    const list = data.herd
      .filter((a) => (activeShed === 'all' || a.shedId === activeShed) && getAnimalVaccineStatus(a).status !== 'clear')
      .slice(0, 6);
    if (list.length === 0) return `అన్ని ${vac.totalCattle} పశువుల వ్యాక్సినేషన్లు అప్-టు-డేట్ లో ఉన్నాయి అండి!`;
    return `మొత్తం **${vac.overdue} ఓవర్‌డ్యూ**, **${vac.due} త్వరలో వేయాల్సిన టీకాలు** ఉన్నాయి:\n${list
      .map((a) => `• ${a.tag} ${a.name} (${getShedName(data, a.shedId)}) — ${a.nextVaccineName} (${getAnimalVaccineStatus(a).label})`)
      .join('\n')}`;
  }

  return `**${getShedName(data, activeShed)} — ఈరోజు సమ్మరీ:**\n• **ఉదయం:** డెలివరీ ${mStats.delivered} L (${mStats.activeHomes} ఇళ్లు, ${mStats.offCount} ఆఫ్) · షెడ్ 1: ${s1M}L, షెడ్ 2: ${s2M}L\n• **సాయంత్రం:** డెలివరీ ${eStats.delivered} L (${eStats.activeHomes} ఇళ్లు)\n• **ఈ నెల లాభం:** ${formatINR(fin.netProfit)} (ఆదాయం ${formatINR(fin.totalRevenue)} − ఖర్చులు ${formatINR(fin.totalExpenses)})\n• **పెండింగ్ బాకీ:** ${formatINR(fin.totalDue)} · **టీకా అలర్ట్స్:** ${vac.alertTotal}`;
}

// Helper: Extract likely spoken name/tag cleanly when entity isn't found in DB
function extractSpokenEntityLabel(text: string, kind: 'customer' | 'cattle'): string {
  if (kind === 'cattle') {
    const numMatch = text.match(/(?:ms-?|#)?(\d{1,3})/i);
    if (numMatch) return `MS-${numMatch[1].padStart(2, '0')}`;
    return 'New Cattle';
  }
  const cleaned = text
    .replace(
      /(గారికి|గారి|ఈరోజు|రేపు|ఉదయం|సాయంత్రం|మార్నింగ్|పాలు|వద్దు|ఆఫ్|ఎక్స్‌ట్రా|తక్కువ|అర|లీటర్|లీటర్లు|ఇవ్వు|పెట్టు|ఆపెయ్యి|మార్చు|morning|evening|today|milk|off|skip|extra|less|half|liter|liters|for|to)/gi,
      ' '
    )
    .replace(/[0-9.,+\-?!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter((w) => w.length >= 2).slice(0, 2);
  return words.join(' ') || 'New Customer';
}

// =============================================================================
// LANE 2B: PURE INSIGHT / ANALYTICAL CHAT (NO FORCED ACTION JSON SCHEMA!)
// =============================================================================
export async function callGeminiPureInsight(params: {
  apiKey: string;
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  activeShed: ShedFilter;
  text: string;
  source: 'voice' | 'text';
  chatHistory?: ChatTurn[];
}): Promise<AIDraft> {
  const start = performance.now();
  const snapshot = buildLiveFarmSnapshotText(
    params.data,
    params.activeDate,
    params.activeSession,
    params.activeShed
  );

  const systemPrompt = `You are MS Farms AI — a warm, smart, practical Telugu dairy farm advisor for a two-shed Indian dairy farm (${params.data.settings.sheds.shed1.name} & ${params.data.settings.sheds.shed2.name}).
LIVE FARM METRICS RIGHT NOW:
${snapshot}

INSTRUCTIONS:
- Answer the owner's question, comparison, or analysis clearly and concisely in natural, polite Telugu (you can keep numbers and labels like ₹, L, MS Farms 1/2 clean).
- Use the REAL numbers from LIVE FARM METRICS above — never invent numbers.
- Use short bullet points with **bold** highlights where helpful so it's super easy to read on a phone.
- Do NOT return JSON. Reply directly in natural conversational Telugu prose.`;

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const turn of (params.chatHistory || []).slice(-6)) {
    contents.push({ role: turn.role, parts: [{ text: turn.text }] });
  }
  contents.push({ role: 'user', parts: [{ text: params.text }] });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.35,
        thinkingConfig: { thinkingLevel: 'MINIMAL' }
      }
    })
  });

  if (!res.ok) {
    throw new Error(`Insight API HTTP ${res.status}`);
  }
  const json = await res.json();
  const replyText = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  const elapsed = ((performance.now() - start) / 1000).toFixed(1);

  return {
    lane: 'INSIGHT_OR_CHAT',
    source: params.source,
    utterance: params.text,
    englishGloss: 'Farm Insight & Analysis',
    assistantReply: replyText || answerFarmQuestionLocally(params.text, params.data, params.activeDate, params.activeShed),
    engineLabel: 'Farm Insights AI',
    confidence: '97%',
    latencyLabel: `${elapsed}s`,
    outputTokens: json?.usageMetadata?.candidatesTokenCount,
    actions: []
  };
}

// =============================================================================
// 4-LANE COGNITIVE ROUTER — POWERED BY GEMINI DECISION 2 (0 OUTPUT TOKENS!)
// =============================================================================
export async function run4LaneDecisionRouter(params: {
  apiKey: string;
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  activeShed: ShedFilter;
  text: string;
  source: 'voice' | 'text';
  includeWarmReply: boolean;
  chatHistory?: ChatTurn[];
}): Promise<{ handled: boolean; draft?: AIDraft; escalateReason?: string }> {
  const start = performance.now();

  // 0. HARD TAG GUARD: Exact cattle numbers (e.g. "35 నంబర్ గేదె", "MS-15") are checked against DB directly!
  const isVaccinePhrase = /(టీకా|వ్యాక్సిన్|vaccine|vac|fmd|hs|deworm|గేదె|ఆవు|దూడ|buffalo|cow|calf)/i.test(params.text);
  const explicitTagNum = params.text.match(/(?:ms-?|#|నంబర్\s*)(\d{1,3})|(\d{1,3})\s*(?:నంబర్|వ\s*గేదె|గేదె|ఆవు)/i);
  const rawTagDigits = explicitTagNum?.[1] || explicitTagNum?.[2];
  if (isVaccinePhrase && rawTagDigits) {
    const normalizedTag = `MS-${rawTagDigits.padStart(2, '0')}`;
    const existing = params.data.herd.find((a) => a.tag.toUpperCase() === normalizedTag);
    if (!existing) {
      const vacName = /fmd/i.test(params.text)
        ? 'FMD Booster'
        : /hs|bq/i.test(params.text)
          ? 'HS + BQ'
          : /deworm/i.test(params.text)
            ? 'Deworming'
            : 'FMD Booster';
      return {
        handled: true,
        draft: {
          lane: 'ENTITY_NOT_FOUND',
          source: params.source,
          utterance: params.text,
          englishGloss: `Cattle ${normalizedTag} not found in herd`,
          assistantReply: `**${normalizedTag}** మన పశువుల లిస్ట్‌లో లేదు అండి (మొత్తం ${params.data.herd.length} పశువులు ఉన్నాయి). దాన్ని కొత్తగా యాడ్ చేసి **${vacName}** నమోదు చేయమంటారా?`,
          engineLabel: '4-Lane Guard (₹0)',
          confidence: '100%',
          latencyLabel: '0.01s',
          outputTokens: 0,
          actions: [],
          chips: [
            {
              id: makeChipId(),
              label: `+ ${normalizedTag} కొత్త గేదెగా యాడ్ చేసి ${vacName} వేయి`,
              sublabel: 'Create & log vaccine in 1 tap',
              kind: 'create_animal',
              spokenName: normalizedTag,
              carriedActionType: 'vaccine_log',
              carriedVaccineName: vacName
            }
          ]
        }
      };
    }
  }

  // Build closed-set criteria WITH explicit `none_or_new` escape hatch!
  const custCriteria: Record<string, string> = {
    none_or_new: 'No existing customer matches, OR the person named is NOT in this list'
  };
  for (const c of params.data.customers.filter((x) => x.active).slice(0, 250)) {
    custCriteria[c.id] = `${c.name} (${c.lane}, ${c.milkType})`;
  }

  const animalCriteria: Record<string, string> = {
    none_or_new: 'No existing animal matches, OR the tag/name is NOT in this list'
  };
  for (const a of params.data.herd.slice(0, 250)) {
    animalCriteria[a.id] = `${a.tag} ${a.name} (${a.type}, ${a.shedId})`;
  }

  const body = {
    model: 'gemini-decision-2',
    input: params.text,
    questions: {
      top_intent: {
        type: 'choice',
        instructions: 'Classify the user message into one high-level lane.',
        criteria: {
          log_action: 'Owner wants to record, update, skip, or log a farm entry (delivery, yield, vaccine, expense)',
          insight_or_chat: 'Owner is greeting, asking what assistant can do, asking for farm stats/dues/summary, or asking for analysis/advice/comparison',
          unclear: 'Incomplete, ambiguous, or missing what exact action to take (e.g. "change Ravi", "35 liters" without context)'
        }
      },
      insight_depth: {
        type: 'choice',
        instructions: 'If insight_or_chat, is it a simple lookup/help or deep analytical advice?',
        criteria: {
          general_help: 'Greeting or asking what the assistant can help with / how to use',
          instant_summary: 'Simple lookup: today milk summary, pending dues list, or upcoming vaccines list',
          deep_analytical: 'Comparison (Shed 1 vs Shed 2), trend analysis, expense breakdown, profit advice, or open-ended farm question'
        }
      },
      is_multi_action: {
        type: 'noul',
        instructions: 'Does this request MORE THAN ONE distinct farm update in a single message?'
      },
      action: {
        type: 'choice',
        instructions: 'If log_action (or partial action), what single farm action is intended?',
        criteria: {
          delivery_off: 'A customer skips milk / off / no milk today',
          delivery_delta: 'A customer wants extra or less milk (+0.5L, -0.5L, +1L, etc)',
          yield_set: 'Logging total milk collected or produced at a farm shed',
          vaccine_log: 'Recording a vaccination given to a buffalo, cow, or calf',
          expense_add: 'Logging a farm expense (feed, fodder, vet, power, repair)',
          none: 'No specific action or action type is ambiguous'
        }
      },
      entity_exists: {
        type: 'noul',
        instructions: 'If a customer name or animal tag/name is mentioned, does that EXACT person or animal exist in the provided choices list?'
      },
      customer: {
        type: 'choice',
        instructions: 'Which customer from the list matches? Choose none_or_new if the named person is NOT in the list.',
        criteria: custCriteria
      },
      animal: {
        type: 'choice',
        instructions: 'Which animal from the list matches? Choose none_or_new if the tag/name is NOT in the list.',
        criteria: animalCriteria
      },
      shed: {
        type: 'choice',
        instructions: 'Which shed is explicitly mentioned?',
        criteria: {
          shed1: `${params.data.settings.sheds.shed1.name} / Shed 1 / షెడ్ 1`,
          shed2: `${params.data.settings.sheds.shed2.name} / Shed 2 / షెడ్ 2`,
          both: 'Both sheds / common',
          unspecified: 'No shed explicitly mentioned'
        }
      },
      session: {
        type: 'choice',
        instructions: 'Is Morning or Evening explicitly mentioned?',
        criteria: {
          morning: 'Morning / ఉదయం / మార్నింగ్',
          evening: 'Evening / సాయంత్రం / నైట్',
          unspecified: 'Not mentioned'
        }
      },
      delta_choice: {
        type: 'choice',
        instructions: 'If delivery_delta, what quantity change is requested?',
        criteria: {
          '-1.5': '1.5 liters less',
          '-1.0': '1 liter less',
          '-0.5': 'half liter less',
          '+0.5': 'half liter extra',
          '+1.0': '1 liter extra',
          '+1.5': '1.5 liters extra',
          '+2.0': '2 liters extra',
          other: 'Not applicable or custom/unspecified amount'
        }
      },
      expense_category: {
        type: 'choice',
        instructions: 'If expense_add, which category fits best?',
        criteria: {
          'Feed (దాణా)': 'Cattle feed, cottonseed cake, bran, dana, దాణా',
          'Green & Dry Fodder': 'Grass, paddy straw, fodder, గడ్డి',
          'Vet & Vaccines': 'Doctor, medicine, calcium, vaccine, మందులు',
          'Power & Water': 'Electricity, motor, water, కరెంట్',
          'Misc & Maintenance': 'Repairs, labour, miscellaneous'
        }
      },
      vaccine_name: {
        type: 'choice',
        instructions: 'If vaccine_log, which vaccine is mentioned?',
        criteria: {
          'FMD Booster': 'FMD vaccine',
          'HS + BQ': 'HS or BQ vaccine',
          Deworming: 'Deworming medicine',
          Brucellosis: 'Brucellosis vaccine',
          default_next: 'No specific vaccine mentioned'
        }
      }
    }
  };

  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/decisions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey.trim()
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) return { handled: false, escalateReason: `Decision-2 HTTP ${res.status}` };
  const json = await res.json();
  const ans = json?.answers;
  if (!ans) return { handled: false, escalateReason: 'Empty Decision-2 response' };

  const elapsed = ((performance.now() - start) / 1000).toFixed(2);
  const topIntent = ans.top_intent?.choice as string | undefined;
  const topIntentP = Number(ans.top_intent?.confidence ?? 0);
  const insightDepth = ans.insight_depth?.choice as string | undefined;
  const actChoice = ans.action?.choice as string | undefined;
  const actP = Number(ans.action?.confidence ?? 0);
  const entityExistsP = Number(ans.entity_exists?.noul ?? 1);
  const isMultiP = Number(ans.is_multi_action?.noul ?? 0);

  // ==================== LANE 2: INSIGHT_OR_CHAT ====================
  if (topIntent === 'insight_or_chat' && topIntentP >= 0.58) {
    if (insightDepth === 'general_help') {
      return {
        handled: true,
        draft: {
          lane: 'INSIGHT_OR_CHAT',
          source: params.source,
          utterance: params.text,
          englishGloss: 'Assistant capabilities',
          assistantReply: buildStaticTeluguHelpReply(params.data),
          engineLabel: 'Decision-2 · Instant (₹0)',
          confidence: `${Math.round(topIntentP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: []
        }
      };
    }

    if (insightDepth === 'instant_summary' && !params.includeWarmReply) {
      return {
        handled: true,
        draft: {
          lane: 'INSIGHT_OR_CHAT',
          source: params.source,
          utterance: params.text,
          englishGloss: 'Live farm report',
          assistantReply: answerFarmQuestionLocally(params.text, params.data, params.activeDate, params.activeShed),
          engineLabel: 'Decision-2 · Live (₹0)',
          confidence: `${Math.round(topIntentP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: []
        }
      };
    }

    // Deep analytical / comparison / advisory question -> Dedicated Pure Insight LLM (NO action schema!)
    try {
      const insightDraft = await callGeminiPureInsight({
        apiKey: params.apiKey,
        data: params.data,
        activeDate: params.activeDate,
        activeSession: params.activeSession,
        activeShed: params.activeShed,
        text: params.text,
        source: params.source,
        chatHistory: params.chatHistory
      });
      return { handled: true, draft: insightDraft };
    } catch {
      return {
        handled: true,
        draft: {
          lane: 'INSIGHT_OR_CHAT',
          source: params.source,
          utterance: params.text,
          englishGloss: 'Live farm summary',
          assistantReply: answerFarmQuestionLocally(params.text, params.data, params.activeDate, params.activeShed),
          engineLabel: 'Live Summary (₹0)',
          confidence: '95%',
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: []
        }
      };
    }
  }

  // Multi-action command -> Escalate cleanly to Flash-Lite multi-action extractor
  if (isMultiP >= 0.58) {
    return { handled: false, escalateReason: 'Multi-action command' };
  }

  const chosenSession: SessionType =
    ans.session?.choice === 'morning' || ans.session?.choice === 'evening'
      ? ans.session.choice
      : params.activeSession;

  const chosenShedRaw = ans.shed?.choice as string | undefined;
  const shedExplicit = chosenShedRaw === 'shed1' || chosenShedRaw === 'shed2' || chosenShedRaw === 'both';
  const chosenShed: ExpenseShed = shedExplicit
    ? (chosenShedRaw as ExpenseShed)
    : params.activeShed === 'all'
      ? 'shed1'
      : params.activeShed;

  // Helper: sort Decision-2 choice probabilities excluding `none_or_new`
  const getTopCandidates = (probs?: Record<string, number>) => {
    if (!probs) return [];
    return Object.entries(probs)
      .filter(([k]) => k !== 'none_or_new')
      .sort((a, b) => b[1] - a[1]);
  };

  // ==================== LANE 1 vs LANE 3 vs LANE 4 FOR CUSTOMER ACTIONS ====================
  if (actChoice === 'delivery_off' || actChoice === 'delivery_delta') {
    const cProbs = getTopCandidates(ans.customer?.probabilities);
    const top1 = cProbs[0];
    const top2 = cProbs[1];
    const topChoice = ans.customer?.choice as string | undefined;
    const margin = top1 && top2 ? top1[1] - top2[1] : top1 ? top1[1] : 0;

    // LANE 4: ENTITY_NOT_FOUND — customer is NOT in our list!
    if (topChoice === 'none_or_new' || entityExistsP < 0.55 || !top1 || top1[1] < 0.45) {
      const spokenName = extractSpokenEntityLabel(params.text, 'customer');
      const carriedDelta =
        actChoice === 'delivery_delta' && ans.delta_choice?.choice && ans.delta_choice.choice !== 'other'
          ? parseFloat(ans.delta_choice.choice)
          : 0.5;
      const nearChips: QuickChoiceChip[] = cProbs
        .filter(([, p]) => p >= 0.12)
        .slice(0, 2)
        .map(([cid]) => {
          const c = params.data.customers.find((x) => x.id === cid)!;
          return {
            id: makeChipId(),
            label: `${c.name}?`,
            sublabel: `${getShedName(params.data, c.shedId)} · ${c.lane}`,
            kind: 'resolved_action' as const,
            action:
              actChoice === 'delivery_off'
                ? ({
                    id: makeActionId(),
                    enabled: true,
                    type: 'delivery_off',
                    shedId: c.shedId,
                    session: chosenSession,
                    customerId: c.id,
                    customerName: c.name
                  } as AIProposedAction)
                : ({
                    id: makeActionId(),
                    enabled: true,
                    type: 'delivery_delta',
                    shedId: c.shedId,
                    session: chosenSession,
                    customerId: c.id,
                    customerName: c.name,
                    delta: carriedDelta
                  } as AIProposedAction)
          };
        })
        .filter((x) => Boolean(x.action?.customerId));

      nearChips.push({
        id: makeChipId(),
        label: `+ "${spokenName}" కొత్త కస్టమర్‌గా యాడ్ చేయి`,
        sublabel: 'Add & continue action',
        kind: 'create_customer',
        spokenName,
        carriedActionType: actChoice,
        carriedSession: chosenSession,
        carriedDelta
      });

      return {
        handled: true,
        draft: {
          lane: 'ENTITY_NOT_FOUND',
          source: params.source,
          utterance: params.text,
          englishGloss: `"${spokenName}" not found in customers`,
          assistantReply: `**"${spokenName}"** మన కస్టమర్ లిస్ట్‌లో లేరు అండి. మీ ఉద్దేశం వీరిలో ఎవరైనానా, లేక కొత్త కస్టమర్‌గా యాడ్ చేయమంటారా?`,
          engineLabel: 'Decision-2 · Guard (0 out)',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: nearChips
        }
      };
    }

    // LANE 3: THIN MARGIN — two real customers are very close (within 0.15)
    if (top2 && margin < 0.15) {
      const candidates = [top1[0], top2[0]]
        .map((cid) => params.data.customers.find((c) => c.id === cid))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));
      const dVal =
        actChoice === 'delivery_delta' && ans.delta_choice?.choice && ans.delta_choice.choice !== 'other'
          ? parseFloat(ans.delta_choice.choice)
          : 0.5;
      return {
        handled: true,
        draft: {
          lane: 'AMBIGUOUS_CLARIFY',
          source: params.source,
          utterance: params.text,
          englishGloss: 'Clarify which customer',
          assistantReply: `ఎవరి గురించి అండి? కింద పేరు ట్యాప్ చేయండి:`,
          engineLabel: 'Decision-2 · Clarify',
          confidence: `${Math.round(top1[1] * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: candidates.map((c) => ({
            id: makeChipId(),
            label: c.name,
            sublabel: `${getShedName(params.data, c.shedId)} · ${c.lane}`,
            kind: 'resolved_action',
            action:
              actChoice === 'delivery_off'
                ? {
                    id: makeActionId(),
                    enabled: true,
                    type: 'delivery_off',
                    shedId: c.shedId,
                    session: chosenSession,
                    customerId: c.id,
                    customerName: c.name
                  }
                : {
                    id: makeActionId(),
                    enabled: true,
                    type: 'delivery_delta',
                    shedId: c.shedId,
                    session: chosenSession,
                    customerId: c.id,
                    customerName: c.name,
                    delta: dVal
                  }
          }))
        }
      };
    }

    // Customer clearly resolved!
    const cust = params.data.customers.find((c) => c.id === top1[0]);
    if (cust) {
      if (actChoice === 'delivery_off') {
        return {
          handled: true,
          draft: {
            lane: 'DIRECT_ACTION',
            source: params.source,
            utterance: params.text,
            englishGloss: `Mark ${cust.name} OFF (${chosenSession})`,
            assistantReply: params.includeWarmReply
              ? `సరే అండి! **${cust.name}** గారికి ఈరోజు ${chosenSession === 'morning' ? 'ఉదయం' : 'సాయంత్రం'} పాలు ఆఫ్ అని మార్క్ చేస్తున్నాను — ఓకే కొట్టండి సేవ్ చేసేస్తాను!`
              : undefined,
            engineLabel: 'Decision-2 (0 out)',
            confidence: `${Math.round(Math.min(actP, top1[1]) * 100)}%`,
            latencyLabel: `${elapsed}s`,
            outputTokens: 0,
            actions: [
              {
                id: makeActionId(),
                enabled: true,
                type: 'delivery_off',
                shedId: cust.shedId,
                session: chosenSession,
                customerId: cust.id,
                customerName: cust.name
              }
            ]
          }
        };
      }

      // delivery_delta
      const dStr = ans.delta_choice?.choice;
      if (dStr && dStr !== 'other') {
        const delta = parseFloat(dStr);
        return {
          handled: true,
          draft: {
            lane: 'DIRECT_ACTION',
            source: params.source,
            utterance: params.text,
            englishGloss: `${cust.name} (${chosenSession}) ${delta > 0 ? '+' : ''}${delta} L`,
            assistantReply: params.includeWarmReply
              ? `సరే అండి! **${cust.name}** గారికి ${chosenSession === 'morning' ? 'ఉదయం' : 'సాయంత్రం'} **${delta > 0 ? '+' : ''}${delta} L** మార్పు రెడీ చేశాను — Confirm కొట్టండి!`
              : undefined,
            engineLabel: 'Decision-2 (0 out)',
            confidence: `${Math.round(Math.min(actP, top1[1]) * 100)}%`,
            latencyLabel: `${elapsed}s`,
            outputTokens: 0,
            actions: [
              {
                id: makeActionId(),
                enabled: true,
                type: 'delivery_delta',
                shedId: cust.shedId,
                session: chosenSession,
                customerId: cust.id,
                customerName: cust.name,
                delta
              }
            ]
          }
        };
      }

      // LANE 3B: Action (delivery_delta) & Customer are clear, but QUANTITY variable is missing!
      return {
        handled: true,
        draft: {
          lane: 'AMBIGUOUS_CLARIFY',
          source: params.source,
          utterance: params.text,
          englishGloss: `Missing quantity for ${cust.name}`,
          assistantReply: `**${cust.name}** గారికి (${chosenSession === 'morning' ? 'ఉదయం' : 'సాయంత్రం'}) ఎంత పాలు మార్చాలి అండి?`,
          engineLabel: 'Decision-2 · Missing Qty',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: [0.5, 1.0, 1.5, -0.5].map((d) => ({
            id: makeChipId(),
            label: `${d > 0 ? `+${d}` : d} L`,
            sublabel: d > 0 ? 'Extra milk' : 'Less milk',
            kind: 'resolved_action',
            action: {
              id: makeActionId(),
              enabled: true,
              type: 'delivery_delta',
              shedId: cust.shedId,
              session: chosenSession,
              customerId: cust.id,
              customerName: cust.name,
              delta: d
            }
          }))
        }
      };
    }
  }

  // ==================== VACCINE ACTION (LANE 1 vs LANE 4) ====================
  if (actChoice === 'vaccine_log') {
    const aProbs = getTopCandidates(ans.animal?.probabilities);
    const top1 = aProbs[0];
    const topChoice = ans.animal?.choice as string | undefined;
    const vChoice = ans.vaccine_name?.choice;

    if (topChoice === 'none_or_new' || entityExistsP < 0.55 || !top1 || top1[1] < 0.45) {
      const spokenTag = extractSpokenEntityLabel(params.text, 'cattle');
      const vacName = vChoice && vChoice !== 'default_next' ? vChoice : 'FMD Booster';
      const nearChips: QuickChoiceChip[] = aProbs
        .filter(([, p]) => p >= 0.15)
        .slice(0, 2)
        .map(([aid]) => {
          const a = params.data.herd.find((x) => x.id === aid)!;
          return {
            id: makeChipId(),
            label: `${a.tag} ${a.name}?`,
            sublabel: getShedName(params.data, a.shedId),
            kind: 'resolved_action' as const,
            action: {
              id: makeActionId(),
              enabled: true,
              type: 'vaccine_log',
              shedId: a.shedId,
              animalId: a.id,
              animalTag: a.tag,
              animalName: a.name,
              vaccineName: vChoice && vChoice !== 'default_next' ? vChoice : a.nextVaccineName
            }
          };
        });

      nearChips.push({
        id: makeChipId(),
        label: `+ ${spokenTag} కొత్త గేదెగా యాడ్ చేసి టీకా వేయి`,
        sublabel: 'Add to Herd & log vaccine',
        kind: 'create_animal',
        spokenName: spokenTag,
        carriedActionType: 'vaccine_log',
        carriedVaccineName: vacName
      });

      return {
        handled: true,
        draft: {
          lane: 'ENTITY_NOT_FOUND',
          source: params.source,
          utterance: params.text,
          englishGloss: `Cattle "${spokenTag}" not in herd`,
          assistantReply: `**${spokenTag}** మన పశువుల లిస్ట్‌లో కనిపించలేదు అండి. వీరిలో ఏదైనానా, లేక కొత్తగా యాడ్ చేయమంటారా?`,
          engineLabel: 'Decision-2 · Guard (0 out)',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: nearChips
        }
      };
    }

    const animal = params.data.herd.find((a) => a.id === top1[0]);
    if (animal) {
      const vacName = vChoice && vChoice !== 'default_next' ? vChoice : animal.nextVaccineName;
      return {
        handled: true,
        draft: {
          lane: 'DIRECT_ACTION',
          source: params.source,
          utterance: params.text,
          englishGloss: `Log ${vacName} for ${animal.tag} (${animal.name})`,
          assistantReply: params.includeWarmReply
            ? `సరే అండి! **${animal.tag} (${animal.name})** కి ఈరోజు **${vacName}** వేసినట్టు నోట్ చేస్తున్నాను — Confirm కొట్టండి!`
            : undefined,
          engineLabel: 'Decision-2 (0 out)',
          confidence: `${Math.round(Math.min(actP, top1[1]) * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [
            {
              id: makeActionId(),
              enabled: true,
              type: 'vaccine_log',
              shedId: animal.shedId,
              animalId: animal.id,
              animalTag: animal.tag,
              animalName: animal.name,
              vaccineName: vacName
            }
          ]
        }
      };
    }
  }

  // ==================== YIELD ACTION (WITH MISSING-SHED & MISSING-LITERS!) ====================
  if (actChoice === 'yield_set') {
    const withoutShed = params.text.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
    const litMatch = withoutShed.match(/(\d+(?:\.\d+)?)/);
    if (!litMatch) {
      const targetShed: ExpenseShed = chosenShed === 'shed2' ? 'shed2' : 'shed1';
      return {
        handled: true,
        draft: {
          lane: 'AMBIGUOUS_CLARIFY',
          source: params.source,
          utterance: params.text,
          englishGloss: 'Missing milk liters',
          assistantReply: `**${params.data.settings.sheds[targetShed].name}** లో (${chosenSession === 'morning' ? 'ఉదయం' : 'సాయంత్రం'}) ఎన్ని లీటర్ల పాలు వచ్చాయి అండి?`,
          engineLabel: 'Decision-2 · Missing Qty',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: [25, 30, 35, 40].map((q) => ({
            id: makeChipId(),
            label: `${q} L`,
            sublabel: `${params.data.settings.sheds[targetShed].name} · editable`,
            kind: 'resolved_action',
            action: {
              id: makeActionId(),
              enabled: true,
              type: 'yield_set',
              shedId: targetShed,
              session: chosenSession,
              qty: q
            }
          }))
        }
      };
    }
    if (litMatch) {
      const qty = parseFloat(litMatch[1]);
      // LANE 3: If shed wasn't mentioned AND user is currently in "All Farms" view -> ask 1-tap shed chip!
      if (!shedExplicit && params.activeShed === 'all') {
        return {
          handled: true,
          draft: {
            lane: 'AMBIGUOUS_CLARIFY',
            source: params.source,
            utterance: params.text,
            englishGloss: `Select shed for ${qty} L yield`,
            assistantReply: `**${qty} లీటర్ల** పాలు ఏ షెడ్ లో నోట్ చేయాలి అండి?`,
            engineLabel: 'Decision-2 · Clarify',
            confidence: `${Math.round(actP * 100)}%`,
            latencyLabel: `${elapsed}s`,
            outputTokens: 0,
            actions: [],
            chips: (['shed1', 'shed2'] as const).map((sid) => ({
              id: makeChipId(),
              label: params.data.settings.sheds[sid].name,
              sublabel: `${chosenSession === 'morning' ? 'Morning' : 'Evening'} · ${qty} L`,
              kind: 'resolved_action',
              action: {
                id: makeActionId(),
                enabled: true,
                type: 'yield_set',
                shedId: sid,
                session: chosenSession,
                qty
              }
            }))
          }
        };
      }

      const targetShed: ExpenseShed = chosenShed === 'shed2' ? 'shed2' : 'shed1';
      return {
        handled: true,
        draft: {
          lane: 'DIRECT_ACTION',
          source: params.source,
          utterance: params.text,
          englishGloss: `${params.data.settings.sheds[targetShed].name} ${chosenSession} yield: ${qty} L`,
          assistantReply: params.includeWarmReply
            ? `సరే అండి! **${params.data.settings.sheds[targetShed].name}** లో ${chosenSession === 'morning' ? 'ఉదయం' : 'సాయంత్రం'} **${qty} L** పాలు నోట్ చేస్తున్నాను — Confirm కొట్టండి!`
            : undefined,
          engineLabel: 'Decision-2 (0 out)',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [
            {
              id: makeActionId(),
              enabled: true,
              type: 'yield_set',
              shedId: targetShed,
              session: chosenSession,
              qty
            }
          ]
        }
      };
    }
  }

  // ==================== EXPENSE ACTION (WITH MISSING-SHED & MISSING-AMOUNT!) ====================
  if (actChoice === 'expense_add') {
    const withoutShed = params.text.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
    const amtMatch = withoutShed.match(/(\d{2,6})/);
    const cat = normalizeCategory(ans.expense_category?.choice);
    if (!amtMatch) {
      return {
        handled: true,
        draft: {
          lane: 'AMBIGUOUS_CLARIFY',
          source: params.source,
          utterance: params.text,
          englishGloss: `Missing amount for ${cat}`,
          assistantReply: `**${cat}** (${getShedName(params.data, chosenShed)}) కి ఎంత ఖర్చు అయింది అండి?`,
          engineLabel: 'Decision-2 · Missing ₹',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: [500, 1000, 2000, 2500].map((a) => ({
            id: makeChipId(),
            label: formatINR(a),
            sublabel: `${cat} · editable`,
            kind: 'resolved_action',
            action: {
              id: makeActionId(),
              enabled: true,
              type: 'expense_add',
              shedId: chosenShed,
              category: cat,
              amount: a,
              note: params.text
            }
          }))
        }
      };
    }
    if (amtMatch) {
      const amount = parseInt(amtMatch[1], 10);

      if (!shedExplicit && params.activeShed === 'all') {
        return {
          handled: true,
          draft: {
            lane: 'AMBIGUOUS_CLARIFY',
            source: params.source,
            utterance: params.text,
            englishGloss: `Select shed for ${formatINR(amount)} ${cat}`,
            assistantReply: `**${formatINR(amount)} (${cat})** ఖర్చు ఏ షెడ్ కి వేయాలి అండి?`,
            engineLabel: 'Decision-2 · Clarify',
            confidence: `${Math.round(actP * 100)}%`,
            latencyLabel: `${elapsed}s`,
            outputTokens: 0,
            actions: [],
            chips: (
              [
                { id: 'shed1', label: params.data.settings.sheds.shed1.name },
                { id: 'shed2', label: params.data.settings.sheds.shed2.name },
                { id: 'both', label: 'Both Sheds' }
              ] as const
            ).map((s) => ({
              id: makeChipId(),
              label: s.label,
              sublabel: `${cat} · ${formatINR(amount)}`,
              kind: 'resolved_action',
              action: {
                id: makeActionId(),
                enabled: true,
                type: 'expense_add',
                shedId: s.id,
                category: cat,
                amount,
                note: params.text
              }
            }))
          }
        };
      }

      return {
        handled: true,
        draft: {
          lane: 'DIRECT_ACTION',
          source: params.source,
          utterance: params.text,
          englishGloss: `Add ${formatINR(amount)} ${cat} (${getShedName(params.data, chosenShed)})`,
          assistantReply: params.includeWarmReply
            ? `సరే అండి! **${getShedName(params.data, chosenShed)}** కి **${formatINR(amount)}** (${cat}) ఖర్చు రెడీ చేశాను — Confirm కొట్టండి!`
            : undefined,
          engineLabel: 'Decision-2 (0 out)',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [
            {
              id: makeActionId(),
              enabled: true,
              type: 'expense_add',
              shedId: chosenShed,
              category: cat,
              amount,
              note: params.text
            }
          ]
        }
      };
    }
  }

  // ==================== LANE 3: AMBIGUOUS CUSTOMER ACTION (e.g. "రవి గారిది మార్చు") ====================
  const cTop = getTopCandidates(ans.customer?.probabilities)[0];
  if (cTop && cTop[1] >= 0.6 && entityExistsP >= 0.55) {
    const cust = params.data.customers.find((c) => c.id === cTop[0]);
    if (cust) {
      return {
        handled: true,
        draft: {
          lane: 'AMBIGUOUS_CLARIFY',
          source: params.source,
          utterance: params.text,
          englishGloss: `Clarify action for ${cust.name}`,
          assistantReply: `**${cust.name}** గారికి ఈరోజు (${chosenSession === 'morning' ? 'ఉదయం' : 'సాయంత్రం'}) ఏం మార్చాలి అండి?`,
          engineLabel: 'Decision-2 · Clarify',
          confidence: `${Math.round(cTop[1] * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: [
            {
              id: makeChipId(),
              label: 'ఈరోజు Off పెట్టు',
              sublabel: 'Skip delivery',
              kind: 'resolved_action',
              action: {
                id: makeActionId(),
                enabled: true,
                type: 'delivery_off',
                shedId: cust.shedId,
                session: chosenSession,
                customerId: cust.id,
                customerName: cust.name
              }
            },
            {
              id: makeChipId(),
              label: '+0.5 L ఎక్స్‌ట్రా',
              sublabel: 'Add half liter',
              kind: 'resolved_action',
              action: {
                id: makeActionId(),
                enabled: true,
                type: 'delivery_delta',
                shedId: cust.shedId,
                session: chosenSession,
                customerId: cust.id,
                customerName: cust.name,
                delta: 0.5
              }
            },
            {
              id: makeChipId(),
              label: '−0.5 L తగ్గించు',
              sublabel: 'Reduce half liter',
              kind: 'resolved_action',
              action: {
                id: makeActionId(),
                enabled: true,
                type: 'delivery_delta',
                shedId: cust.shedId,
                session: chosenSession,
                customerId: cust.id,
                customerName: cust.name,
                delta: -0.5
              }
            }
          ]
        }
      };
    }
  }

  // Fallback for truly unclear inputs: escalate to Flash-Lite if chat history exists, OR give helpful clarify chips!
  if (params.chatHistory && params.chatHistory.length > 0) {
    return { handled: false, escalateReason: 'Follow-up turn needs chat history' };
  }

  return {
    handled: true,
    draft: {
      lane: 'AMBIGUOUS_CLARIFY',
      source: params.source,
      utterance: params.text,
      englishGloss: 'Choose what you want to do',
      assistantReply: `దీనికి మీరు ఏ పని చేయాలనుకుంటున్నారు అండి? కింద ఉన్న వాటిలో ఒకటి ఎంచుకోండి లేదా క్లియర్‌గా చెప్పండి:`,
      engineLabel: 'Decision-2 · Clarify',
      confidence: `${Math.round(topIntentP * 100)}%`,
      latencyLabel: `${elapsed}s`,
      outputTokens: 0,
      actions: [],
      chips: [
        { id: makeChipId(), label: 'ఈరోజు ఫామ్ సమ్మరీ చెప్పు', kind: 'send_prompt', promptText: 'ఈరోజు ఫామ్ సమ్మరీ చెప్పు' },
        { id: makeChipId(), label: 'ఎవరి దగ్గర బాకీ ఉంది?', kind: 'send_prompt', promptText: 'ఎవరి దగ్గర బాకీ ఉంది?' },
        { id: makeChipId(), label: 'నువ్వు ఏమేమి హెల్ప్ చేస్తావు?', kind: 'send_prompt', promptText: 'నువ్వు ఏమేమి హెల్ప్ చేస్తావు?' }
      ]
    }
  };
}

// =============================================================================
// 2B. GEMINI 3.5 FLASH LITE — MULTIMODAL AUDIO / PHOTO OCR / MULTI-ACTION
// =============================================================================
const ACTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    utterance: { type: 'STRING' },
    englishGloss: { type: 'STRING' },
    assistantReply: { type: 'STRING' },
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
  required: ['utterance', 'englishGloss', 'assistantReply', 'actions']
};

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
      if (a.type === 'delivery_delta' && (a.delta === undefined || a.delta === 0)) a.delta = 0.5;
    }

    if (a.type === 'vaccine_log') {
      let animal = a.animalId ? data.herd.find((h) => h.id === a.animalId) : undefined;
      if (!animal && a.animalTag) {
        const num = a.animalTag.match(/(\d{1,3})/)?.[1];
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

    if (a.type === 'expense_add') {
      a.category = normalizeCategory(a.category);
      if (!a.shedId) a.shedId = activeShed === 'all' ? 'shed1' : activeShed;
    }

    if (a.type === 'yield_set') {
      if (a.shedId !== 'shed1' && a.shedId !== 'shed2') {
        a.shedId = activeShed === 'shed2' ? 'shed2' : 'shed1';
      }
    }

    return a;
  });
}

function buildMultimodalPrompt(
  data: FarmData,
  activeDate: string,
  activeSession: SessionType,
  activeShed: ShedFilter,
  includeAssistantReply: boolean
): string {
  const snapshot = buildLiveFarmSnapshotText(data, activeDate, activeSession, activeShed);
  const custList = data.customers
    .slice(0, 100)
    .map((c) => `${c.id}|${c.name}|${c.shedId}|${c.milkType}|M:${c.morningRegular}L|E:${c.eveningRegular}L`)
    .join('\n');
  const herdList = data.herd
    .slice(0, 50)
    .map((a) => `${a.id}|${a.tag}|${a.name}|${a.shedId}|${a.type}|nextVac:${a.nextVaccineName}`)
    .join('\n');

  return `You are MS Farms AI — a warm Telugu dairy farm assistant for ${data.settings.sheds.shed1.name} (shed1) & ${data.settings.sheds.shed2.name} (shed2).

LIVE FARM DATA:
${snapshot}

CUSTOMERS:
${custList || '(none)'}

HERD:
${herdList || '(none)'}

RULES:
1. If user is asking a question, greeting, or requesting analysis -> set "actions": [] and answer warmly in Telugu in "assistantReply" using LIVE FARM DATA.
2. NEVER invent a fake customerId or animalId! Only pick an ID from CUSTOMERS or HERD if it truly matches. If the named customer or cattle tag does NOT exist in CUSTOMERS/HERD, set "actions": [] and politely tell the owner in Telugu in "assistantReply" that they are not in the list.
3. For follow-up corrections in chat (like "కాదు సాయంత్రం, 1 లీటర్"), combine previous turn context and return the complete corrected action.
4. ${includeAssistantReply ? 'Always write a warm, concise Telugu reply in "assistantReply".' : 'Write a concise Telugu reply if answering a question, or short confirmation summary.'}`;
}

export async function callGeminiMultimodal(params: {
  apiKey: string;
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  activeShed: ShedFilter;
  text?: string;
  inlineData?: { mimeType: string; data: string };
  source: 'voice' | 'text' | 'camera';
  engineLabelOverride?: string;
  includeReply?: boolean;
  chatHistory?: ChatTurn[];
}): Promise<AIDraft> {
  const start = performance.now();
  const includeReply = params.includeReply ?? Boolean(params.data.settings.toggles.aiReplyEnabled);

  const systemPrompt = buildMultimodalPrompt(
    params.data,
    params.activeDate,
    params.activeSession,
    params.activeShed,
    includeReply
  );

  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];
  const recentHistory = includeReply && params.chatHistory?.length ? params.chatHistory.slice(-6) : [];
  for (const turn of recentHistory) {
    contents.push({ role: turn.role, parts: [{ text: turn.text }] });
  }

  const currentParts: Array<Record<string, unknown>> = [];
  if (params.text) currentParts.push({ text: params.text });
  if (params.inlineData) {
    currentParts.push({
      inline_data: { mime_type: params.inlineData.mimeType, data: params.inlineData.data }
    });
  }
  if (currentParts.length === 0) currentParts.push({ text: 'Hello' });
  contents.push({ role: 'user', parts: currentParts });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: includeReply ? 0.3 : 0.1,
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
    lane: resolvedActions.length > 0 ? 'DIRECT_ACTION' : 'INSIGHT_OR_CHAT',
    source: params.source,
    utterance: parsed.utterance || params.text || 'Scanned input',
    englishGloss: parsed.englishGloss || 'MS Farms Assistant',
    assistantReply: parsed.assistantReply ? String(parsed.assistantReply).trim() : undefined,
    engineLabel:
      params.engineLabelOverride ||
      (params.source === 'camera' ? 'Gemini Vision' : includeReply ? 'Telugu Chat AI' : 'Gemini Flash-Lite'),
    confidence: '97%',
    latencyLabel: `${elapsed}s`,
    outputTokens: json?.usageMetadata?.candidatesTokenCount,
    actions: resolvedActions
  };
}

// =============================================================================
// OFFLINE ZERO-COST LOCAL FALLBACK PARSER
// =============================================================================
export function parseCommandLocally(
  rawText: string,
  data: FarmData,
  activeSession: SessionType,
  activeShed: ShedFilter
): AIDraft {
  const text = rawText.trim();
  const today = todayISO();

  if (/(ఏమేమి|హెల్ప్|help|what can you|ఎలా వాడాలి|నువ్వు ఏం|నమస్కారం|hi|hello)/i.test(text)) {
    return {
      lane: 'INSIGHT_OR_CHAT',
      source: 'text',
      utterance: text,
      englishGloss: 'MS Farms Assistant capabilities',
      assistantReply: buildStaticTeluguHelpReply(data),
      engineLabel: 'Instant (₹0)',
      confidence: '100%',
      latencyLabel: '0.01s',
      outputTokens: 0,
      actions: []
    };
  }

  if (/(సమ్మరీ|summary|ఎంత పాలు|ఎవరి దగ్గర బాకీ|పెండింగ్|ఎంతమంది ఆఫ్|ఏ గేదెకు టీకా|లాభం ఎంత|కంపేర్|compare)/i.test(text)) {
    return {
      lane: 'INSIGHT_OR_CHAT',
      source: 'text',
      utterance: text,
      englishGloss: 'Live farm report',
      assistantReply: answerFarmQuestionLocally(text, data, today, activeShed),
      engineLabel: 'Live Data (₹0)',
      confidence: '100%',
      latencyLabel: '0.01s',
      outputTokens: 0,
      actions: []
    };
  }

  const actions: AIProposedAction[] = [];
  let detectedShed: ExpenseShed = activeShed === 'all' ? 'shed1' : activeShed;
  if (/(shed\s*2|farms?\s*2|షెడ్\s*2|రెండో|రెండు|two)/i.test(text)) detectedShed = 'shed2';
  else if (/(shed\s*1|farms?\s*1|షెడ్\s*1|మొదటి|ఒకటి|one)/i.test(text)) detectedShed = 'shed1';
  else if (/(both|రెండింటికీ|కామన్|common)/i.test(text)) detectedShed = 'both';

  let detectedSession: SessionType = activeSession;
  if (/(evening|సాయంత్రం|నైట్|night)/i.test(text)) detectedSession = 'evening';
  else if (/(morning|ఉదయం|మార్నింగ్)/i.test(text)) detectedSession = 'morning';

  // Hard Tag Check offline too!
  if (/(టీకా|వ్యాక్సిన్|vaccine|fmd|hs|deworm)/i.test(text)) {
    const numMatch = text.match(/(?:ms-?|#)?(\d{1,3})/i);
    if (numMatch) {
      const tag = `MS-${numMatch[1].padStart(2, '0')}`;
      const animal = data.herd.find((a) => a.tag === tag);
      const vacName = /fmd/i.test(text) ? 'FMD Booster' : /hs|bq/i.test(text) ? 'HS + BQ' : 'FMD Booster';
      if (!animal) {
        return {
          lane: 'ENTITY_NOT_FOUND',
          source: 'text',
          utterance: text,
          englishGloss: `${tag} not found`,
          assistantReply: `**${tag}** మన లిస్ట్‌లో లేదు అండి. కొత్త గేదెగా యాడ్ చేసి **${vacName}** నమోదు చేయమంటారా?`,
          engineLabel: 'Local Guard (₹0)',
          confidence: '100%',
          latencyLabel: '0.01s',
          outputTokens: 0,
          actions: [],
          chips: [
            {
              id: makeChipId(),
              label: `+ ${tag} కొత్త గేదెగా యాడ్ చేసి ${vacName} వేయి`,
              sublabel: 'Create & log vaccine',
              kind: 'create_animal',
              spokenName: tag,
              carriedActionType: 'vaccine_log',
              carriedVaccineName: vacName
            }
          ]
        };
      }
      actions.push({
        id: makeActionId(),
        enabled: true,
        type: 'vaccine_log',
        shedId: animal.shedId,
        animalId: animal.id,
        animalTag: animal.tag,
        animalName: animal.name,
        vaccineName: vacName
      });
    }
  } else if (/(yield|collected|వచ్చిన పాలు|పాల దిగుబడి|షెడ్.*పాలు|లీటర్లు వచ్చాయి)/i.test(text)) {
    const withoutShedNum = text.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
    const m = withoutShedNum.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      actions.push({
        id: makeActionId(),
        enabled: true,
        type: 'yield_set',
        shedId: detectedShed === 'shed2' ? 'shed2' : 'shed1',
        session: detectedSession,
        qty: parseFloat(m[1])
      });
    }
  } else if (/(feed|దాణా|fodder|గడ్డి|vet|డాక్టర్|మందులు|power|కరెంట్|expense|ఖర్చు|బిల్)/i.test(text)) {
    const withoutShedNum = text.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
    const amt = withoutShedNum.match(/(\d{2,6})/);
    if (amt) {
      actions.push({
        id: makeActionId(),
        enabled: true,
        type: 'expense_add',
        shedId: detectedShed,
        category: normalizeCategory(text),
        amount: parseInt(amt[1], 10),
        note: text
      });
    }
  } else {
    const cl = text.toLowerCase();
    const teluguMap: Record<string, string> = {
      'రవి': 'ravi', 'లక్ష్మి': 'lakshmi', 'శ్రీనివాస్': 'srinivas', 'పద్మావతి': 'padmavathi',
      'వెంకట': 'venkata', 'అనిత': 'anitha', 'ప్రసాద్': 'prasad', 'సత్యనారాయణ': 'satyanarayana',
      'రమేష్': 'ramesh', 'సురేష్': 'suresh'
    };
    let cust = data.customers.find((c) => {
      const f = c.name.split(' ')[0].toLowerCase();
      return cl.includes(c.name.toLowerCase()) || (f.length >= 3 && cl.includes(f));
    });
    if (!cust) {
      for (const [te, en] of Object.entries(teluguMap)) {
        if (text.includes(te)) {
          cust = data.customers.find((c) => c.name.toLowerCase().includes(en));
          if (cust) break;
        }
      }
    }
    if (cust) {
      if (/(off|వద్దు|ఆఫ్|skip|లేరు)/i.test(text)) {
        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'delivery_off',
          shedId: cust.shedId,
          session: detectedSession,
          customerId: cust.id,
          customerName: cust.name
        });
      } else {
        const delta = /(అర|half|0\.5)/i.test(text) ? 0.5 : parseFloat(text.match(/([+-]?\d+(?:\.\d+)?)/)?.[1] || '0.5');
        actions.push({
          id: makeActionId(),
          enabled: true,
          type: 'delivery_delta',
          shedId: cust.shedId,
          session: detectedSession,
          customerId: cust.id,
          customerName: cust.name,
          delta: /(తక్కువ|less|-)/i.test(text) && delta > 0 ? -delta : delta
        });
      }
    }
  }

  return {
    lane: actions.length > 0 ? 'DIRECT_ACTION' : 'AMBIGUOUS_CLARIFY',
    source: 'text',
    utterance: text,
    englishGloss: actions.length > 0 ? `Parsed ${actions.length} action` : 'Clarification needed',
    assistantReply:
      actions.length > 0
        ? `సరే అండి! కింద వివరాలు చెక్ చేసి Confirm కొట్టండి.`
        : `మీరు ఏ పని చేయాలనుకుంటున్నారు అండి? కింద ఉన్న వాటిలో ఒకటి ట్యాప్ చేయండి లేదా క్లియర్‌గా చెప్పండి:`,
    engineLabel: 'Local Telugu (₹0)',
    confidence: actions.length > 0 ? '90%' : 'Low',
    latencyLabel: '0.02s',
    outputTokens: 0,
    actions,
    chips:
      actions.length === 0
        ? [
            { id: makeChipId(), label: 'ఈరోజు ఫామ్ సమ్మరీ చెప్పు', kind: 'send_prompt', promptText: 'ఈరోజు ఫామ్ సమ్మరీ చెప్పు' },
            { id: makeChipId(), label: 'ఎవరి దగ్గర బాకీ ఉంది?', kind: 'send_prompt', promptText: 'ఎవరి దగ్గర బాకీ ఉంది?' },
            { id: makeChipId(), label: 'నువ్వు ఏమేమి హెల్ప్ చేస్తావు?', kind: 'send_prompt', promptText: 'నువ్వు ఏమేమి హెల్ప్ చేస్తావు?' }
          ]
        : undefined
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
