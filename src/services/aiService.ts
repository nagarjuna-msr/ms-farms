import type {
  AIDraft,
  AIProposedAction,
  ExpenseCategory,
  ExpenseShed,
  FarmData,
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
// LIVE FARM SNAPSHOT & ZERO-COST LOCAL ANSWERS FOR GENERAL / FARM QUESTIONS
// =============================================================================
export function buildLiveFarmSnapshotText(
  data: FarmData,
  activeDate: string,
  activeSession: SessionType,
  activeShed: ShedFilter
): string {
  const mStats = getSessionStats(data, activeDate, 'morning', activeShed);
  const eStats = getSessionStats(data, activeDate, 'evening', activeShed);
  const s1M = getShedYieldForSession(data, activeDate, 'morning', 'shed1');
  const s2M = getShedYieldForSession(data, activeDate, 'morning', 'shed2');
  const s1E = getShedYieldForSession(data, activeDate, 'evening', 'shed1');
  const s2E = getShedYieldForSession(data, activeDate, 'evening', 'shed2');
  const monthISO = currentMonthISO();
  const fin = getMonthlyFinances(data, monthISO, activeShed);
  const vac = getHerdVaccineSummary(data, activeShed);

  const overdueAnimals = data.herd
    .filter((a) => (activeShed === 'all' || a.shedId === activeShed) && getAnimalVaccineStatus(a).status !== 'clear')
    .slice(0, 6)
    .map((a) => `${a.tag} ${a.name} (${a.nextVaccineName}, ${getAnimalVaccineStatus(a).label})`)
    .join('; ');

  const topDues = data.customers
    .filter((c) => c.active && (activeShed === 'all' || c.shedId === activeShed))
    .map((c) => ({ name: c.name, due: getCustomerMonthlyBill(data, c, monthISO).balanceDue }))
    .filter((x) => x.due > 0)
    .sort((a, b) => b.due - a.due)
    .slice(0, 5)
    .map((x) => `${x.name}: ${formatINR(x.due)}`)
    .join(', ');

  return [
    `Date: ${activeDate} | Active session: ${activeSession} | Filter: ${getShedName(data, activeShed)}`,
    `Morning: Delivered ${mStats.delivered}L (${mStats.activeHomes} homes, ${mStats.offCount} off, Sales ${formatINR(mStats.revenue)}) | Yield: ${data.settings.sheds.shed1.name} ${s1M}L + ${data.settings.sheds.shed2.name} ${s2M}L = ${(s1M + s2M).toFixed(1)}L`,
    `Evening: Delivered ${eStats.delivered}L (${eStats.activeHomes} homes, ${eStats.offCount} off, Sales ${formatINR(eStats.revenue)}) | Yield: ${data.settings.sheds.shed1.name} ${s1E}L + ${data.settings.sheds.shed2.name} ${s2E}L = ${(s1E + s2E).toFixed(1)}L`,
    `Month (${monthISO}): Income ${formatINR(fin.totalRevenue)}, Expenses ${formatINR(fin.totalExpenses)}, Net Profit ${formatINR(fin.netProfit)}, Pending Dues ${formatINR(fin.totalDue)}`,
    `Top Pending Dues: ${topDues || 'All settled!'}`,
    `Herd Vaccines: ${vac.overdue} overdue, ${vac.due} due soon. Details: ${overdueAnimals || 'All clear'}`
  ].join('\n');
}

export function buildStaticTeluguHelpReply(data: FarmData): string {
  const s1 = data.settings.sheds.shed1.name;
  const s2 = data.settings.sheds.shed2.name;
  return `నమస్కారం అండి! నేను మీ **MS Farms** అసిస్టెంట్. నేను ఈ పనులన్నీ మీ కోసం సెకన్లలో చేస్తాను:

• **రోజువారీ పాలు & డెలివరీ:** "రవి గారికి ఈరోజు పాలు వద్దు", "లక్ష్మి గారికి అర లీటర్ ఎక్స్‌ట్రా ఇవ్వు"
• **రెండు షెడ్స్ పాల దిగుబడి:** "${s1} ఉదయం పాలు 38.5 లీటర్లు", "${s2} సాయంత్రం పాలు 20L"
• **ఖర్చులు & బిల్ స్కాన్:** "షెడ్ 2 దాణా ఖర్చు 2500" లేదా షాప్ బిల్ ఫోటో తీయండి
• **పశువుల వ్యాక్సినేషన్:** "14 నంబర్ గేదెకు FMD టీకా వేశాను"
• **ఫామ్ రిపోర్ట్ అడగండి:** "ఈరోజు ఫామ్ సమ్మరీ చెప్పు", "ఎవరి దగ్గర బాకీ ఉంది?", "ఏ గేదెకు టీకా వేయాలి?"

మీరు తెలుగులో మాట్లాడినా, టైప్ చేసినా చాలు — సేవ్ చేసే ముందు ఎప్పుడూ మీ కన్ఫర్మేషన్ తీసుకుంటాను!`;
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

  if (/(బాకీ|due|pending|బిల్|డబ్బు|అప్పు|balance)/i.test(q)) {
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
      if (a.type === 'delivery_delta' && (a.delta === undefined || a.delta === 0)) {
        a.delta = 0.5;
      }
    }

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

// =============================================================================
// 1. ZERO-COST LOCAL PARSER (OFFLINE FALLBACK + INSTANT Q&A)
// =============================================================================
export function parseCommandLocally(
  rawText: string,
  data: FarmData,
  activeSession: SessionType,
  activeShed: ShedFilter
): AIDraft {
  const text = rawText.trim();
  const today = todayISO();

  // Catch general help / greetings instantly at ₹0!
  if (/(ఏమేమి|హెల్ప్|help|what can you|ఎలా వాడాలి|నువ్వు ఏం|నమస్కారం|hi|hello)/i.test(text)) {
    return {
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

  // Catch farm summary / dues / vaccine questions at ₹0!
  if (/(సమ్మరీ|summary|ఎంత పాలు|ఎవరి దగ్గర బాకీ|పెండింగ్|ఎంతమంది ఆఫ్|ఏ గేదెకు టీకా|లాభం ఎంత)/i.test(text)) {
    return {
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

  const clauses = text.split(/,|;|\band\b|మరియు|ఇంకా/i).map((s) => s.trim()).filter(Boolean);

  for (const clause of clauses) {
    const cl = clause.toLowerCase();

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
        ? `Parsed ${actions.length} farm action${actions.length > 1 ? 's' : ''}`
        : 'Clarification needed',
    assistantReply:
      actions.length > 0
        ? `సరే అండి! మీరు చెప్పిన మార్పు కింద రెడీ చేశాను — ఒకసారి చెక్ చేసి Confirm కొట్టండి.`
        : `క్షమించండి అండి, అది నాకు స్పష్టంగా అర్థం కాలేదు. కస్టమర్ పేరు (ఉదా: "రవి ఆఫ్"), షెడ్ పాలు ("షెడ్ 1 పాలు 38L"), లేదా ఖర్చు ("దాణా 2500") చెప్పండి — వెంటనే చేసేస్తాను!`,
    engineLabel: 'Local Telugu (₹0)',
    confidence: actions.length > 0 ? '90%' : 'Low',
    latencyLabel: '0.05s',
    outputTokens: 0,
    actions
  };
}

// =============================================================================
// 2A. GEMINI DECISION 2 — FAST ACTION ROUTER (0 OUTPUT TOKENS · ~0.5s!)
// =============================================================================
export async function callGeminiDecision2(params: {
  apiKey: string;
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  activeShed: ShedFilter;
  text: string;
  source: 'voice' | 'text';
}): Promise<{ handled: boolean; draft?: AIDraft; escalateReason?: string }> {
  const start = performance.now();

  const custCriteria: Record<string, string> = { none: 'No customer mentioned' };
  for (const c of params.data.customers.filter((x) => x.active).slice(0, 250)) {
    custCriteria[c.id] = `${c.name} (${c.lane}, ${c.milkType})`;
  }

  const animalCriteria: Record<string, string> = { none: 'No cattle or animal mentioned' };
  for (const a of params.data.herd.slice(0, 250)) {
    animalCriteria[a.id] = `${a.tag} ${a.name} (${a.type}, ${a.shedId})`;
  }

  const body = {
    model: 'gemini-decision-2',
    input: params.text,
    questions: {
      is_multi_action: {
        type: 'noul',
        instructions:
          'Does this request MORE THAN ONE distinct farm update (e.g., multiple customers, or both an expense and a delivery change)?'
      },
      action: {
        type: 'choice',
        instructions: 'What is the single primary intent of the user message?',
        criteria: {
          general_question: 'Greeting, asking what the assistant can help with, or how to use the app',
          farm_question: 'Asking a question to READ farm data (today milk, pending dues, vaccines due, profit summary)',
          delivery_off: 'A customer skips milk / off / no milk today',
          delivery_delta: 'A customer wants extra or less milk (+0.5L, -0.5L, +1L, etc)',
          yield_set: 'Logging total milk collected or produced at a farm shed',
          vaccine_log: 'Recording a vaccination given to a buffalo, cow, or calf',
          expense_add: 'Logging a farm expense (feed, fodder, vet, power, repair)',
          other: 'Unclear or complex open-ended request'
        }
      },
      customer: {
        type: 'choice',
        instructions: 'Which customer from the list is mentioned (match Telugu phonetics too)?',
        criteria: custCriteria
      },
      animal: {
        type: 'choice',
        instructions: 'Which buffalo, cow, or calf is mentioned by tag number or name?',
        criteria: animalCriteria
      },
      shed: {
        type: 'choice',
        instructions: 'Which shed is explicitly mentioned?',
        criteria: {
          shed1: `${params.data.settings.sheds.shed1.name} / Shed 1 / షెడ్ 1`,
          shed2: `${params.data.settings.sheds.shed2.name} / Shed 2 / షెడ్ 2`,
          both: 'Both sheds / common',
          unspecified: 'No shed mentioned'
        }
      },
      session: {
        type: 'choice',
        instructions: 'Is Morning or Evening mentioned?',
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
          other: 'Not applicable or a different custom amount'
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
          'FMD Booster': 'FMD / foot and mouth vaccine',
          'HS + BQ': 'HS or BQ vaccine',
          Deworming: 'Deworming / worms medicine',
          Brucellosis: 'Brucellosis vaccine',
          default_next: 'No specific vaccine name mentioned'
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
  const actChoice = ans.action?.choice as string | undefined;
  const actConf = Number(ans.action?.confidence ?? 0);

  // Instant ₹0 output-token answers for general help & farm summary questions!
  if (actChoice === 'general_question' && actConf >= 0.65) {
    return {
      handled: true,
      draft: {
        source: params.source,
        utterance: params.text,
        englishGloss: 'MS Farms Assistant capabilities',
        assistantReply: buildStaticTeluguHelpReply(params.data),
        engineLabel: 'Decision-2 (0 out)',
        confidence: `${Math.round(actConf * 100)}%`,
        latencyLabel: `${elapsed}s`,
        outputTokens: 0,
        actions: []
      }
    };
  }

  if (actChoice === 'farm_question' && actConf >= 0.65) {
    return {
      handled: true,
      draft: {
        source: params.source,
        utterance: params.text,
        englishGloss: 'Live farm summary',
        assistantReply: answerFarmQuestionLocally(params.text, params.data, params.activeDate, params.activeShed),
        engineLabel: 'Decision-2 (0 out)',
        confidence: `${Math.round(actConf * 100)}%`,
        latencyLabel: `${elapsed}s`,
        outputTokens: 0,
        actions: []
      }
    };
  }

  const isMultiProb = typeof ans.is_multi_action?.noul === 'number' ? ans.is_multi_action.noul : 0;
  if (isMultiProb >= 0.55) {
    return { handled: false, escalateReason: 'Multi-action command detected' };
  }

  if (!actChoice || actChoice === 'other' || actConf < 0.7) {
    return { handled: false, escalateReason: 'Low confidence or open request' };
  }

  const chosenSession: SessionType =
    ans.session?.choice === 'morning' || ans.session?.choice === 'evening'
      ? ans.session.choice
      : params.activeSession;

  const chosenShedRaw = ans.shed?.choice as string | undefined;
  const chosenShed: ExpenseShed =
    chosenShedRaw === 'shed1' || chosenShedRaw === 'shed2' || chosenShedRaw === 'both'
      ? chosenShedRaw
      : params.activeShed === 'all'
        ? 'shed1'
        : params.activeShed;

  let actionObj: AIProposedAction | null = null;
  let gloss = '';
  let minConf = actConf;

  if (actChoice === 'delivery_off') {
    const cust = params.data.customers.find((c) => c.id === ans.customer?.choice);
    if (!cust || (ans.customer?.confidence ?? 0) < 0.65) return { handled: false, escalateReason: 'Customer unclear' };
    minConf = Math.min(minConf, ans.customer.confidence);
    actionObj = {
      id: makeActionId(),
      enabled: true,
      type: 'delivery_off',
      shedId: cust.shedId,
      session: chosenSession,
      customerId: cust.id,
      customerName: cust.name,
      confidence: minConf
    };
    gloss = `Mark ${cust.name} OFF for ${chosenSession}`;
  } else if (actChoice === 'delivery_delta') {
    const cust = params.data.customers.find((c) => c.id === ans.customer?.choice);
    const dStr = ans.delta_choice?.choice;
    if (!cust || !dStr || dStr === 'other' || (ans.customer?.confidence ?? 0) < 0.65) {
      return { handled: false, escalateReason: 'Custom delta or customer unclear' };
    }
    const delta = parseFloat(dStr);
    minConf = Math.min(minConf, ans.customer.confidence, ans.delta_choice.confidence ?? 0.9);
    actionObj = {
      id: makeActionId(),
      enabled: true,
      type: 'delivery_delta',
      shedId: cust.shedId,
      session: chosenSession,
      customerId: cust.id,
      customerName: cust.name,
      delta,
      confidence: minConf
    };
    gloss = `Adjust ${cust.name} (${chosenSession}) by ${delta > 0 ? '+' : ''}${delta} L`;
  } else if (actChoice === 'vaccine_log') {
    const animal = params.data.herd.find((a) => a.id === ans.animal?.choice);
    if (!animal || (ans.animal?.confidence ?? 0) < 0.65) return { handled: false, escalateReason: 'Animal unclear' };
    minConf = Math.min(minConf, ans.animal.confidence);
    const vChoice = ans.vaccine_name?.choice;
    const vacName = vChoice && vChoice !== 'default_next' ? vChoice : animal.nextVaccineName;
    actionObj = {
      id: makeActionId(),
      enabled: true,
      type: 'vaccine_log',
      shedId: animal.shedId,
      animalId: animal.id,
      animalTag: animal.tag,
      animalName: animal.name,
      vaccineName: vacName,
      confidence: minConf
    };
    gloss = `Log ${vacName} for ${animal.tag} (${animal.name})`;
  } else if (actChoice === 'expense_add') {
    const withoutShed = params.text.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
    const amtMatch = withoutShed.match(/(\d{2,6})/);
    if (!amtMatch) return { handled: false, escalateReason: 'Amount not in digits' };
    const amount = parseInt(amtMatch[1], 10);
    const cat = normalizeCategory(ans.expense_category?.choice);
    minConf = Math.min(minConf, ans.expense_category?.confidence ?? 0.9);
    actionObj = {
      id: makeActionId(),
      enabled: true,
      type: 'expense_add',
      shedId: chosenShed,
      category: cat,
      amount,
      note: params.text,
      confidence: minConf
    };
    gloss = `Add ₹${amount.toLocaleString('en-IN')} ${cat}`;
  } else if (actChoice === 'yield_set') {
    const withoutShed = params.text.replace(/(?:shed|farms?|షెడ్)\s*[12]/gi, ' ');
    const litMatch = withoutShed.match(/(\d+(?:\.\d+)?)/);
    if (!litMatch) return { handled: false, escalateReason: 'Liters not in digits' };
    const qty = parseFloat(litMatch[1]);
    const targetShed: ExpenseShed = chosenShed === 'shed2' ? 'shed2' : 'shed1';
    actionObj = {
      id: makeActionId(),
      enabled: true,
      type: 'yield_set',
      shedId: targetShed,
      session: chosenSession,
      qty,
      confidence: minConf
    };
    gloss = `Set ${params.data.settings.sheds[targetShed].name} ${chosenSession} yield to ${qty} L`;
  }

  if (!actionObj) return { handled: false, escalateReason: 'Unhandled action' };

  return {
    handled: true,
    draft: {
      source: params.source,
      utterance: params.text,
      englishGloss: gloss,
      engineLabel: 'Decision-2 (0 out)',
      confidence: `${Math.round(minConf * 100)}%`,
      latencyLabel: `${elapsed}s`,
      outputTokens: 0,
      actions: [actionObj]
    }
  };
}

// =============================================================================
// 2B. GEMINI 3.5 FLASH LITE — FULL CONVERSATIONAL CHAT + MULTIMODAL ACTIONS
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

function buildSystemPrompt(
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

  const replyRule = includeAssistantReply
    ? `5. ALWAYS write a warm, friendly, natural TELUGU reply in "assistantReply":
   - If the owner is greeting, asking what you can help with ("నువ్వు ఏమేమి హెల్ప్ చేస్తావు?"), or asking a question about today's milk, dues, profit, or vaccines: answer clearly and concisely in natural Telugu using LIVE FARM DATA below, and set "actions": [] (empty array!).
   - If the owner is requesting a farm update or follow-up correction: confirm warmly in 1 sentence of Telugu what you prepared (e.g. "సరే అండి! రవి గారికి ఈరోజు సాయంత్రం +1.0L ఎక్స్‌ట్రా మార్చాను — ఓకే కొట్టండి సేవ్ చేసేస్తాను!"), AND populate "actions".`
    : `5. Keep "assistantReply" concise in Telugu if answering a question (and set actions=[]), or "" if returning pure actions.`;

  return `You are MS Farms AI — a friendly, smart Telugu dairy farm assistant for a two-shed farm:
- shed1 = "${data.settings.sheds.shed1.name}" (షెడ్ 1)
- shed2 = "${data.settings.sheds.shed2.name}" (షెడ్ 2)

LIVE FARM DATA RIGHT NOW:
${snapshot}

CUSTOMERS (id|name|shed|milkType|morning|evening):
${custList || '(none yet)'}

HERD (id|tag|name|shed|type|nextVaccine):
${herdList || '(none yet)'}

RULES:
1. Understand Telugu, Tenglish, English, voice audio, and photos of bills/notebooks.
2. If the user is ONLY asking a question or greeting, DO NOT invent actions — return "actions": [] and answer warmly in "assistantReply" using LIVE FARM DATA.
3. Only add items to "actions" when the user wants to RECORD or UPDATE something:
   - Skip/Off -> type="delivery_off", exact customerId, customerName, session.
   - Extra/Less -> type="delivery_delta", delta (+0.5/-0.5/etc), exact customerId, customerName, session.
   - Exact qty -> type="delivery_set", qty, exact customerId, customerName, session.
   - Shed milk yield -> type="yield_set", shedId ("shed1"|"shed2"), session, qty.
   - Vaccination -> type="vaccine_log", exact animalId, animalTag, animalName, vaccineName.
   - Expense / Bill OCR -> type="expense_add", shedId ("shed1"|"shed2"|"both"), category, amount, note.
4. For follow-up corrections in chat (like "కాదు సాయంత్రం, 1 లీటర్"), combine the previous turn's customer/item with the new correction and return the complete corrected action!
${replyRule}`;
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

  const systemPrompt = buildSystemPrompt(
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
