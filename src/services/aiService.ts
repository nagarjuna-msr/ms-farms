import type {
  AIDraft,
  AIProposedAction,
  Customer,
  ExpenseCategory,
  ExpenseShed,
  FarmData,
  Medicine,
  QuickChoiceChip,
  SessionType,
  ShedFilter
} from '../types';
import { currentMonthISO, todayISO } from '../data/seed';
import {
  formatDateShort,
  formatINR,
  formatMedicineForm,
  getAnimalVaccineStatus,
  getCustomerMonthlyBill,
  getGroupedReminderBatches,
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
  'Feed',
  'Fodder',
  'Medicine & Vet',
  'Labour',
  'Power & Water',
  'Misc'
];

function normalizeCategory(raw?: string): ExpenseCategory {
  if (!raw) return 'Feed';
  const exact = VALID_CATEGORIES.find((c) => c.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  if (/(fodder|grass|straw|గడ్డి)/i.test(raw)) return 'Fodder';
  if (/(vet|vac|med|doctor|మందు|టీకా)/i.test(raw)) return 'Medicine & Vet';
  if (/(labour|worker|కూలీ|లేబర్)/i.test(raw)) return 'Labour';
  if (/(power|elec|water|motor|కరెంట్)/i.test(raw)) return 'Power & Water';
  if (/(misc|repair|other)/i.test(raw)) return 'Misc';
  return 'Feed';
}

// =============================================================================
// LIGHTWEIGHT TELUGU-TO-LATIN PHONETIC HELPER (FOR OFFLINE CUSTOMER MATCHING)
// =============================================================================
const TE_CONSONANTS: Record<string, string> = {
  'క': 'k', 'ఖ': 'kh', 'గ': 'g', 'ఘ': 'gh', 'చ': 'ch', 'ఛ': 'ch', 'జ': 'j', 'ఝ': 'jh',
  'ట': 't', 'ఠ': 'th', 'డ': 'd', 'ఢ': 'dh', 'ణ': 'n', 'త': 't', 'థ': 'th', 'ద': 'd', 'ధ': 'dh',
  'న': 'n', 'ప': 'p', 'ఫ': 'ph', 'బ': 'b', 'భ': 'bh', 'మ': 'm', 'య': 'y', 'ర': 'r', 'ల': 'l',
  'ళ': 'l', 'వ': 'v', 'శ': 's', 'ష': 'sh', 'స': 's', 'హ': 'h', 'ఱ': 'r'
};
const TE_VOWELS: Record<string, string> = {
  'అ': 'a', 'ఆ': 'a', 'ఇ': 'i', 'ఈ': 'i', 'ఉ': 'u', 'ఊ': 'u', 'ఎ': 'e', 'ఏ': 'e', 'ఐ': 'ai',
  'ఒ': 'o', 'ఓ': 'o', 'ఔ': 'au', 'ా': 'a', 'ి': 'i', 'ీ': 'i', 'ు': 'u', 'ూ': 'u',
  'ె': 'e', 'ే': 'e', 'ై': 'ai', 'ొ': 'o', 'ో': 'o', 'ౌ': 'au', 'ం': 'n', '్': ''
};

export function teluguToRoughLatin(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (TE_CONSONANTS[ch]) {
      out += TE_CONSONANTS[ch];
      const next = input[i + 1];
      if (!next || (!TE_VOWELS[next] && next !== '్')) out += 'a';
    } else if (ch in TE_VOWELS) {
      out += TE_VOWELS[ch];
    } else {
      out += ch.toLowerCase();
    }
  }
  return out.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function findCustomerOffline(text: string, customers: Customer[]): Customer | undefined {
  const lower = text.toLowerCase();
  const latin = teluguToRoughLatin(text);
  const haystack = `${lower} ${latin}`;

  return customers.find((c) => {
    const full = c.name.toLowerCase();
    const first = full.split(' ')[0];
    if (haystack.includes(full)) return true;
    if (first.length >= 4 && haystack.includes(first)) return true;
    // Also check stem (first 5 chars of first name) for Telugu phonetic variations like mallikarjuna/mallikarjun
    if (first.length >= 6 && haystack.includes(first.slice(0, 6))) return true;
    return false;
  });
}

// =============================================================================
// VET MEDICINE HANDBOOK LOOKUP (₹0 LOCAL TELUGU + ENGLISH SYMPTOM/NAME MATCH)
// =============================================================================
const SYMPTOM_KEYWORDS: Array<{ queryPattern: RegExp; medPattern: RegExp }> = [
  {
    queryPattern: /(జ్వరం|నొప్పి|వాపు|fever|pain|swelling|inflammation|melonex|మెలోనెక్స్)/i,
    medPattern: /(fever|pain|inflam|melonex|meloxicam)/i
  },
  {
    queryPattern: /(నులిపురుగు|పురుగు|డీవార్మింగ్|deworm|worm|albomar|fentas|panacur|అల్బోమార్|ఫెంటాస్)/i,
    medPattern: /(deworm|worm|albomar|fentas|panacur|albendazole|fenbendazole)/i
  },
  {
    queryPattern: /(పేలు|గోమారి|ticks|lice|mange|ivermectin|neomec|ఐవర్మెక్టిన్)/i,
    medPattern: /(ticks|lice|mange|ivermectin|neomec)/i
  },
  {
    queryPattern: /(నీరసం|బలహీనత|ఆకలి|మేత తినట్లే|weakness|appetite|vitamin|tonic|tribivet|ట్రిబివెట్)/i,
    medPattern: /(weak|appetite|vitamin|nerve|tribivet|b1)/i
  },
  {
    queryPattern: /(కాల్షియం|పాల జ్వరం|కూర్చుండిపో|calcium|milk fever|calborol|mifex|ostovet|కాల్బొరోల్)/i,
    medPattern: /(calcium|milk fever|calborol|mifex|ostovet)/i
  },
  {
    queryPattern: /(ఇన్ఫెక్షన్|పొదుగు|mastitis|infection|antibiotic|oxytetracycline|intacef|tilox|ఆక్సీ)/i,
    medPattern: /(infect|mastitis|antibiotic|oxytetra|intacef|tilox)/i
  },
  {
    queryPattern: /(కడుపు ఉబ్బరం|ఉబ్బరం|గ్యాస్|bloat|tympany|gas|bloatosil|tympol|బ్లోటోసిల్)/i,
    medPattern: /(bloat|tympany|gas|bloatosil|tympol)/i
  },
  {
    queryPattern: /(విరేచన|diarrhea|scours|loose motion|ors|sulpha)/i,
    medPattern: /(scours|diarrhea|ors|sulpha)/i
  },
  {
    queryPattern: /(మాయ|placenta|exapar|utrovet)/i,
    medPattern: /(placenta|exapar|utrovet)/i
  },
  {
    queryPattern: /(అలెర్జీ|దురద|దద్దుర్లు|allergy|hives|avil|cpm)/i,
    medPattern: /(allergy|hives|avil|cpm)/i
  },
  {
    queryPattern: /(దగ్గు|జలుబు|న్యుమోనియా|cough|pneumonia|enrofloxacin)/i,
    medPattern: /(cough|pneumonia|enrofloxacin)/i
  },
  {
    queryPattern: /(పుండ్లు|గాయం|maggot|wound|spray|topicure|d-mag)/i,
    medPattern: /(wound|maggot|spray|topicure|d-mag)/i
  },
  {
    queryPattern: /(రక్తహీనత|లివర్|liver|anemia|brotone|feritas)/i,
    medPattern: /(anemia|liver|brotone|feritas)/i
  }
];

export function isMedicineLookupIntent(text: string): boolean {
  if (/(ఖర్చు|expense|బిల్|bill|\d{3,6}\s*(?:రూ|rs|₹)?)/i.test(text) && !/(dose|డోస్|ml|ఎంఎల్|వేయాలి|వాడాలి|ఏ మందు|ఏ ఇంజెక్షన్)/i.test(text)) {
    return false;
  }
  return /(మందు|ఇంజెక్షన్|డోస్|medicine|injection|dose|ml|జ్వరం|నొప్పి|నీరసం|కడుపు ఉబ్బరం|ఉబ్బరం|కాల్షియం|పొదుగు|నులిపురుగు|పేలు|గోమారి|విరేచన|మాయ|అలెర్జీ|దగ్గు|పుండ్లు|fever|bloat|mastitis|calcium|weakness|ticks|scours|diarrhea|placenta|allergy|cough|wound|liver|melonex|albomar|fentas|ivermectin|tribivet|calborol|mifex|oxytetra|bloatosil|intacef|exapar|avil|enrofloxacin|topicure|brotone)/i.test(
    text
  );
}

export function findMedicineByQuery(query: string, medicines: Medicine[]): Medicine[] {
  if (!medicines || medicines.length === 0) return [];
  const lower = query.toLowerCase();
  const latin = teluguToRoughLatin(query);
  const haystack = `${lower} ${latin}`;

  const matched = new Map<string, Medicine>();

  // 1. Direct name or cause match
  for (const m of medicines) {
    const firstWord = m.name.toLowerCase().split(/[\s/(]/)[0];
    if (firstWord.length >= 4 && haystack.includes(firstWord)) {
      matched.set(m.id, m);
    }
  }

  // 2. Symptom / Telugu-English synonym match
  for (const rule of SYMPTOM_KEYWORDS) {
    if (rule.queryPattern.test(query) || rule.queryPattern.test(latin)) {
      for (const m of medicines) {
        if (rule.medPattern.test(`${m.name} ${m.cause} ${m.usage} ${m.notes || ''}`)) {
          matched.set(m.id, m);
        }
      }
    }
  }

  return Array.from(matched.values());
}

export function formatMedicineCardReply(medicines: Medicine[]): string {
  if (medicines.length === 0) {
    return `మీ **మెడిసిన్ కిట్** లో దీనికి సరిపోయే మందు కనిపించలేదు అండి. Herd → Medicines ట్యాబ్‌లో కొత్త మందు యాడ్ చేయవచ్చు లేదా వెట్ డాక్టర్ సలహా తీసుకోండి.`;
  }
  return medicines
    .slice(0, 3)
    .map((m) =>
      [
        `**${m.name}** (${formatMedicineForm(m.form)})`,
        `• **ఎప్పుడు వాడాలి:** ${m.cause}`,
        `• **పెద్ద గేదె / ఆవు డోస్:** **${m.adultDose}** · **దూడ (<2 ఏళ్లు) డోస్:** **${m.calfDose}**`,
        `• **ఎలా వాడాలి:** ${m.usage}`,
        m.notes ? `• **నోట్:** ${m.notes}` : null
      ]
        .filter(Boolean)
        .join('\n')
    )
    .join('\n\n');
}

// =============================================================================
// LIVE FARM SNAPSHOT & CUSTOMER LEDGER FORMATTERS
// =============================================================================
export function formatCustomerLedgerReply(data: FarmData, customer: Customer): string {
  const monthISO = currentMonthISO();
  const bill = getCustomerMonthlyBill(data, customer, monthISO);
  const shed = getShedName(data, customer.shedId);
  const milkLabel = customer.milkType === 'buffalo' ? 'గేదె పాలు' : 'ఆవు పాలు';

  return [
    `**${customer.name}** (${shed} · ${customer.lane})`,
    `• **పాలు:** ${milkLabel} (₹${bill.rate}/L) · రెగ్యులర్: ఉదయం ${customer.morningRegular}L, సాయంత్రం ${customer.eveningRegular}L`,
    `• **ఈ నెల మొత్తం:** ${bill.totalLiters} L (${bill.offSessions} ఆఫ్ సెషన్లు)`,
    `• **మొత్తం బిల్లు:** ${formatINR(bill.totalAmount)} · **కట్టినది:** ${formatINR(bill.paidAmount)}`,
    bill.balanceDue > 0
      ? `• **పెండింగ్ బాకీ:** **${formatINR(bill.balanceDue)}**`
      : `• **స్టేటస్:** మొత్తం బిల్లు సెటిల్ అయ్యింది ✓ (బాకీ ₹0)`
  ].join('\n');
}

export function buildLiveFarmSnapshotText(
  data: FarmData,
  activeDate: string,
  activeSession: SessionType,
  activeShed: ShedFilter,
  includeAllCustomersBilling = false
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
    .slice(0, 10)
    .map((a) => `${a.tag} ${a.name} (${getShedName(data, a.shedId)}, ${a.nextVaccineName}, ${getAnimalVaccineStatus(a).label})`)
    .join('; ');

  const allBills = data.customers
    .filter((c) => c.active)
    .map((c) => {
      const b = getCustomerMonthlyBill(data, c, monthISO);
      return { c, b };
    });

  const topDues = allBills
    .filter((x) => x.b.balanceDue > 0)
    .sort((a, b) => b.b.balanceDue - a.b.balanceDue)
    .slice(0, 10)
    .map((x) => `${x.c.name} (${getShedName(data, x.c.shedId)}): Due ${formatINR(x.b.balanceDue)} / Bill ${formatINR(x.b.totalAmount)}`)
    .join('; ');

  const expByCat: Record<string, number> = {};
  for (const e of finAll.expenses) {
    expByCat[e.category] = (expByCat[e.category] || 0) + e.amount;
  }
  const expSummary = Object.entries(expByCat)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}: ${formatINR(v)}`)
    .join(', ');

  const upcomingBatches = getGroupedReminderBatches(data, activeShed, activeDate)
    .slice(0, 8)
    .map(
      (b) =>
        `${b.protocol} on ${b.dueDate} (${b.items.length} cattle: ${b.adultsCount} mothers, ${b.calvesCount} calves — ${b.items
          .slice(0, 5)
          .map((x) => x.animal.tag)
          .join(', ')})`
    )
    .join('; ');

  const medKitText = (data.medicines || [])
    .slice(0, 30)
    .map(
      (m) =>
        `${m.name} (${formatMedicineForm(m.form)}) | Cause: ${m.cause} | Adult: ${m.adultDose} | Calf: ${m.calfDose} | How: ${m.usage}`
    )
    .join('\n');

  const lines = [
    `Date: ${activeDate} | Active session: ${activeSession} | Active view: ${getShedName(data, activeShed)}`,
    `Morning Delivery: ${mAll.delivered}L (${mAll.activeHomes}/${mAll.totalAssignedHomes} homes, ${mAll.offCount} off, Sales ${formatINR(mAll.revenue)})`,
    `Evening Delivery: ${eAll.delivered}L (${eAll.activeHomes}/${eAll.totalAssignedHomes} homes, ${eAll.offCount} off, Sales ${formatINR(eAll.revenue)})`,
    `Shed Yields Today: ${data.settings.sheds.shed1.name} = ${s1M}L morning + ${s1E}L evening (${(s1M + s1E).toFixed(1)}L); ${data.settings.sheds.shed2.name} = ${s2M}L morning + ${s2E}L evening (${(s2M + s2E).toFixed(1)}L)`,
    `Monthly P&L (${monthISO}): Income ${formatINR(finAll.totalRevenue)}, Expenses ${formatINR(finAll.totalExpenses)}, Net Profit ${formatINR(finAll.netProfit)}, Total Pending Dues ${formatINR(finAll.totalDue)}`,
    `Shed Split (${monthISO}): ${data.settings.sheds.shed1.name} Net ${formatINR(finS1.netProfit)} (Rev ${formatINR(finS1.totalRevenue)}, Exp ${formatINR(finS1.totalExpenses)}) | ${data.settings.sheds.shed2.name} Net ${formatINR(finS2.netProfit)} (Rev ${formatINR(finS2.totalRevenue)}, Exp ${formatINR(finS2.totalExpenses)})`,
    `Expenses Breakdown: ${expSummary || 'None'}`,
    `Top Pending Dues: ${topDues || 'All settled'}`,
    `Herd (${data.herd.length} cattle): ${vac.overdue} overdue, ${vac.due} due soon. Details: ${overdueAnimals || 'All clear'}`,
    `UPCOMING VACCINATION & DEWORMING SCHEDULES: ${upcomingBatches || 'None scheduled'}`,
    `OWNER VET MEDICINE KIT:\n${medKitText || '(empty)'}`
  ];

  if (includeAllCustomersBilling) {
    const compactRows = allBills
      .slice(0, 100)
      .map(
        ({ c, b }) =>
          `${c.name}|${c.shedId}|${c.phone}|${c.milkType}|${b.totalLiters}L|Bill:${b.totalAmount}|Paid:${b.paidAmount}|Due:${b.balanceDue}|Off:${b.offSessions}`
      )
      .join('\n');
    lines.push(`\nALL CUSTOMERS BILLING (${monthISO}):\n${compactRows}`);
  }

  return lines.join('\n');
}

export function buildStaticTeluguHelpReply(data: FarmData): string {
  const farmName = data.settings.farmName || 'MS Farms';
  return `హలో అండి! నేను మీ **${farmName}** AI అసిస్టెంట్. ఈ పనులన్నీ సెకన్లలో చేస్తాను:

• **డైలీ డెలివరీ:** "రవి గారికి ఈరోజు పాలు ఆఫ్", "లక్ష్మి గారికి +0.5L ఎక్స్‌ట్రా"
• **కస్టమర్ బిల్ / బాకీ:** "మల్లికార్జున బిల్ ఎంత?", "ఎవరి దగ్గర పెండింగ్ ఉంది?"
• **పాలు & ఖర్చులు:** "మార్నింగ్ పాలు 48L", "ఫీడ్ ఖర్చు 2500" లేదా షాప్ బిల్ ఫోటో స్కాన్
• **మెడిసిన్ డోస్ చెక్ (₹0):** "జ్వరం కి ఏ ఇంజెక్షన్ వేయాలి?", "నులిపురుగుల మందు డోస్ ఎంత?"
• **పశువుల రిమైండర్:** "14 నంబర్ గేదెకు డీవార్మింగ్ అయింది", "ఏ గేదెలకు డ్యూ ఉంది?"`;
}

export function answerFarmQuestionLocally(
  query: string,
  data: FarmData,
  activeDate: string,
  activeShed: ShedFilter
): string {
  // 0. Check Vet Medicine Kit first if asking about symptom/medicine/dose
  if (isMedicineLookupIntent(query)) {
    const meds = findMedicineByQuery(query, data.medicines || []);
    if (meds.length > 0) {
      return formatMedicineCardReply(meds);
    }
  }

  // First check if asking about a SPECIFIC customer!
  const matchedCustomer = findCustomerOffline(query, data.customers.filter((c) => c.active));
  if (matchedCustomer) {
    return formatCustomerLedgerReply(data, matchedCustomer);
  }

  const q = query.toLowerCase();
  const monthISO = currentMonthISO();
  const mStats = getSessionStats(data, activeDate, 'morning', activeShed);
  const eStats = getSessionStats(data, activeDate, 'evening', activeShed);
  const s1M = getShedYieldForSession(data, activeDate, 'morning', 'shed1');
  const s2M = getShedYieldForSession(data, activeDate, 'morning', 'shed2');
  const fin = getMonthlyFinances(data, monthISO, activeShed);
  const vac = getHerdVaccineSummary(data, activeShed);

  if (/(బాకీ|due|pending|బిల్|అప్పు|balance|ఇవ్వాలి)/i.test(q)) {
    const top = data.customers
      .filter((c) => c.active && (activeShed === 'all' || c.shedId === activeShed))
      .map((c) => ({ name: c.name, due: getCustomerMonthlyBill(data, c, monthISO).balanceDue }))
      .filter((x) => x.due > 0)
      .sort((a, b) => b.due - a.due)
      .slice(0, 6);
    if (top.length === 0) return `ఈ నెల అన్ని కస్టమర్ బిల్లులు సెటిల్ అయ్యాయి అండి! పెండింగ్ బాకీ ₹0.`;
    return `ఈ నెల మొత్తం పెండింగ్ బాకీ **${formatINR(fin.totalDue)}** అండి.\n\nఎక్కువ బాకీ ఉన్నవాళ్ళు:\n${top
      .map((x, i) => `${i + 1}. ${x.name} — **${formatINR(x.due)}**`)
      .join('\n')}`;
  }

  if (/(టీకా|వ్యాక్సిన్|vaccine|డీవార్మింగ్|deworm|రిమైండర్|reminder|గేదె|పశువు|దూడ|herd)/i.test(q)) {
    const batches = getGroupedReminderBatches(data, activeShed, activeDate).slice(0, 5);
    if (batches.length === 0) return `అన్ని ${vac.totalCattle} పశువుల వ్యాక్సినేషన్ & డీవార్మింగ్ షెడ్యూల్స్ అప్-టు-డేట్ లో ఉన్నాయి అండి!`;
    return `మొత్తం **${vac.overdue} ఓవర్‌డ్యూ**, **${vac.due} త్వరలో వేయాల్సిన షెడ్యూల్స్** ఉన్నాయి:\n${batches
      .map(
        (b) =>
          `• **${b.protocol}** (${formatDateShort(b.dueDate)}) — ${b.items.length} పశువులు (${b.adultsCount} పెద్దవి, ${b.calvesCount} దూడలు): ${b.items
            .slice(0, 4)
            .map((x) => x.animal.tag)
            .join(', ')}`
      )
      .join('\n')}`;
  }

  return `**${getShedName(data, activeShed)} — ఈరోజు సమ్మరీ:**\n• **ఉదయం:** డెలివరీ ${mStats.delivered} L (${mStats.activeHomes} ఇళ్లు, ${mStats.offCount} ఆఫ్) · షెడ్ 1: ${s1M}L, షెడ్ 2: ${s2M}L\n• **సాయంత్రం:** డెలివరీ ${eStats.delivered} L (${eStats.activeHomes} ఇళ్లు)\n• **ఈ నెల లాభం:** ${formatINR(fin.netProfit)} (ఆదాయం ${formatINR(fin.totalRevenue)} − ఖర్చులు ${formatINR(fin.totalExpenses)})\n• **పెండింగ్ బాకీ:** ${formatINR(fin.totalDue)} · **టీకా అలర్ట్స్:** ${vac.alertTotal}`;
}

function extractSpokenEntityLabel(text: string, kind: 'customer' | 'cattle'): string {
  if (kind === 'cattle') {
    const numMatch = text.match(/(?:ms-?|#)?(\d{1,3})/i);
    if (numMatch) return `MS-${numMatch[1].padStart(2, '0')}`;
    return 'New Cattle';
  }
  const cleaned = text
    .replace(
      /(గారికి|గారి|ఈరోజు|రేపు|ఉదయం|సాయంత్రం|మార్నింగ్|పాలు|వద్దు|ఆఫ్|ఎక్స్‌ట్రా|తక్కువ|అర|లీటర్|లీటర్లు|ఇవ్వు|పెట్టు|ఆపెయ్యి|మార్చు|ఎంత|బాకీ|ఉన్నాడు|ఉంది|ఇవ్వాలి|morning|evening|today|milk|off|skip|extra|less|half|liter|liters|for|to|due|bill)/gi,
      ' '
    )
    .replace(/[0-9.,+\-?!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter((w) => w.length >= 2).slice(0, 2);
  return words.join(' ') || 'New Customer';
}

// =============================================================================
// LANE 2B: PURE INSIGHT / ANALYTICAL / CONTEXTUAL CLARIFY LLM (FULL 75-CUSTOMER DATA!)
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
    params.activeShed,
    true // Include ALL 75 customers' billing & phone numbers so ANY specific customer question is 100% accurate!
  );

  const systemPrompt = `You are MS Farms AI — a warm, ultra-sharp Telugu dairy farm assistant for a two-shed farm (${params.data.settings.sheds.shed1.name} & ${params.data.settings.sheds.shed2.name}).

COMPLETE LIVE FARM DATA RIGHT NOW:
${snapshot}

INSTRUCTIONS:
1. Read the owner's question AND previous conversation history carefully.
2. Answer directly, accurately, and warmly in natural Telugu using the REAL numbers from LIVE FARM DATA above.
3. If the owner asks about a specific customer (dues, bill, liters, phone, shed, off days), look them up in ALL CUSTOMERS BILLING and give exact numbers.
4. If the owner asks about any veterinary medicine, injection, symptom, or dose, ALWAYS check OWNER VET MEDICINE KIT first and cite their exact Adult Dose, Calf Dose, and Usage. If it is NOT in their kit, begin your reply with "మీ మెడిసిన్ కిట్ లో ఇది లేదు (జనరల్ సలహా — వెట్ డాక్టర్ ని సంప్రదించండి):" before giving brief guidance.
5. If the owner's message is genuinely unclear or ambiguous, do NOT give a generic menu — ask 1 short, specific clarifying question in Telugu directly related to what they just said!
6. Keep replies concise, scannable (short bullets with **bold** numbers), and conversational. Plain Telugu prose only (NO JSON).`;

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
        temperature: 0.3,
        thinkingConfig: { thinkingLevel: 'MINIMAL' }
      }
    })
  });

  if (!res.ok) throw new Error(`Insight API HTTP ${res.status}`);
  const json = await res.json();
  const replyText = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  const elapsed = ((performance.now() - start) / 1000).toFixed(1);

  return {
    lane: 'INSIGHT_OR_CHAT',
    source: params.source,
    utterance: params.text,
    englishGloss: 'Farm Insight & Answer',
    assistantReply: replyText || answerFarmQuestionLocally(params.text, params.data, params.activeDate, params.activeShed),
    engineLabel: 'Farm Insights AI',
    confidence: '97%',
    latencyLabel: `${elapsed}s`,
    outputTokens: json?.usageMetadata?.candidatesTokenCount,
    actions: []
  };
}

// =============================================================================
// 4-LANE COGNITIVE ROUTER — POWERED BY GEMINI DECISION 2 (VERIFIED LIVE!)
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

  // 0A. ₹0 INSTANT VET MEDICINE KIT LOOKUP (before any paid API call!)
  if (isMedicineLookupIntent(params.text)) {
    const matchedMeds = findMedicineByQuery(params.text, params.data.medicines || []);
    if (matchedMeds.length > 0) {
      return {
        handled: true,
        draft: {
          lane: 'INSIGHT_OR_CHAT',
          source: params.source,
          utterance: params.text,
          englishGloss: `Medicine Kit: ${matchedMeds.map((m) => m.name).join(', ')}`,
          assistantReply: formatMedicineCardReply(matchedMeds),
          engineLabel: 'Medicine Kit (₹0)',
          confidence: '100%',
          latencyLabel: '0.01s',
          outputTokens: 0,
          actions: []
        }
      };
    }
  }

  // 0B. HARD TAG GUARD: Exact numbered cattle tags ("35 నంబర్ గేదె", "MS-15") checked deterministically against DB!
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
          assistantReply: `**${normalizedTag}** మన పశువుల లిస్ట్‌లో లేదు అండి (ప్రస్తుతం ${params.data.herd.length} పశువులు ఉన్నాయి). దాన్ని కొత్తగా యాడ్ చేసి **${vacName}** నమోదు చేయమంటారా?`,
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

  // Build closed-set criteria WITH `none_or_new` escape hatch (remember: each Decision-2 question is independent!)
  const custCriteria: Record<string, string> = {
    none_or_new: 'No existing customer matches, OR the named person is NOT in this list'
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

  // Include last 1 assistant summary line if present so short follow-ups ("అతని బాకీ ఎంత?") have context!
  const lastTurn = params.chatHistory?.length ? params.chatHistory[params.chatHistory.length - 1] : null;
  const decisionInput =
    lastTurn && params.text.length < 60
      ? `Previous context: ${lastTurn.text.slice(0, 220)}\nCurrent owner message: ${params.text}`
      : params.text;

  const body = {
    model: 'gemini-decision-2',
    input: decisionInput,
    questions: {
      top_intent: {
        type: 'choice',
        instructions: 'Classify the current owner message.',
        criteria: {
          log_action: 'Owner wants to record, update, skip, or log a farm entry (delivery off/extra, yield, vaccine, expense)',
          insight_or_chat: 'Owner is greeting, asking what assistant can do, asking how much a customer owes/bill/liters, asking farm summary/dues/vaccines, or asking for analysis/advice',
          unclear: 'Incomplete action or genuinely ambiguous request (e.g. "change Ravi" without saying how)'
        }
      },
      insight_depth: {
        type: 'choice',
        instructions: 'If insight_or_chat, which kind of answer is needed?',
        criteria: {
          general_help: 'Greeting or asking what the assistant can help with / how to use',
          customer_lookup: 'Asking about a SPECIFIC customer balance, due, bill, liters, or phone number',
          instant_summary: 'Asking overall today milk summary, top dues list, or upcoming vaccines list',
          deep_analytical: 'Comparison (Shed 1 vs Shed 2), profit advice, expense analysis, or any open-ended farm question'
        }
      },
      is_multi_action: {
        type: 'noul',
        instructions: 'Does the current owner message request MORE THAN ONE distinct write action?'
      },
      action: {
        type: 'choice',
        instructions: 'If the owner wants to WRITE/CHANGE farm data, which single action? Choose none if they are only asking a question.',
        criteria: {
          delivery_off: 'A customer skips milk / off / no milk today',
          delivery_delta: 'A customer wants extra or less milk (+0.5L, -0.5L, +1L, etc)',
          yield_set: 'Logging total milk collected or produced at a farm shed',
          vaccine_log: 'Recording a vaccination given to a buffalo, cow, or calf',
          expense_add: 'Logging a farm expense (feed, fodder, vet, power, repair)',
          none: 'Not a write action (e.g. asking a question, checking balance, or unclear)'
        }
      },
      customer: {
        type: 'choice',
        instructions: 'Which customer from the list is mentioned in the current message (match Telugu phonetics too)? Choose none_or_new if not in list.',
        criteria: custCriteria
      },
      animal: {
        type: 'choice',
        instructions: 'Which animal from the list is mentioned? Choose none_or_new if not in list.',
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
  const isMultiP = Number(ans.is_multi_action?.noul ?? 0);

  const getTopCandidates = (probs?: Record<string, number>) => {
    if (!probs) return [];
    return Object.entries(probs)
      .filter(([k]) => k !== 'none_or_new')
      .sort((a, b) => b[1] - a[1]);
  };

  // ==================== LANE 2: INSIGHT / CUSTOMER LOOKUP / CHAT ====================
  // Triggered cleanly whenever action is 'none' AND top_intent is 'insight_or_chat'!
  if (topIntent === 'insight_or_chat' && topIntentP >= 0.55 && (actChoice === 'none' || actP < 0.72)) {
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

    // Specific Customer Balance / Bill Lookup (e.g. "మల్లికార్జున ఎంత బాకీ ఉన్నాడు?") — 0 OUTPUT TOKENS!
    if (insightDepth === 'customer_lookup') {
      const custChoice = ans.customer?.choice as string | undefined;
      const custConf = Number(ans.customer?.confidence ?? 0);
      if (custChoice && custChoice !== 'none_or_new' && custConf >= 0.55) {
        const cust = params.data.customers.find((c) => c.id === custChoice);
        if (cust) {
          return {
            handled: true,
            draft: {
              lane: 'INSIGHT_OR_CHAT',
              source: params.source,
              utterance: params.text,
              englishGloss: `${cust.name} billing details`,
              assistantReply: formatCustomerLedgerReply(params.data, cust),
              engineLabel: 'Decision-2 · Lookup (0 out)',
              confidence: `${Math.round(custConf * 100)}%`,
              latencyLabel: `${elapsed}s`,
              outputTokens: 0,
              actions: []
            }
          };
        }
      }
      // Customer mentioned in question wasn't in DB -> friendly Telugu answer + near-matches!
      const spoken = extractSpokenEntityLabel(params.text, 'customer');
      const nearChips: QuickChoiceChip[] = getTopCandidates(ans.customer?.probabilities)
        .filter(([, p]) => p >= 0.12)
        .slice(0, 2)
        .map(([cid]) => {
          const c = params.data.customers.find((x) => x.id === cid)!;
          return {
            id: makeChipId(),
            label: `${c.name} బిల్ చూపించు`,
            sublabel: getShedName(params.data, c.shedId),
            kind: 'send_prompt' as const,
            promptText: `${c.name} ఎంత బాకీ ఉన్నాడు?`
          };
        });
      return {
        handled: true,
        draft: {
          lane: 'ENTITY_NOT_FOUND',
          source: params.source,
          utterance: params.text,
          englishGloss: `"${spoken}" not found`,
          assistantReply: `**"${spoken}"** పేరుతో మన కస్టమర్ లిస్ట్‌లో ఎవరూ లేరు అండి. ${nearChips.length ? 'వీరిలో ఎవరైనానా?' : 'కస్టమర్ పేరు ఒకసారి చెక్ చేసి అడగండి!'}`,
          engineLabel: 'Decision-2 · Lookup (0 out)',
          confidence: `${Math.round(topIntentP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: nearChips.length ? nearChips : undefined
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
          engineLabel: 'Decision-2 · Live (0 out)',
          confidence: `${Math.round(topIntentP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: []
        }
      };
    }

    // Deep analytical / comparison / advisory question -> Pure Insight LLM (FULL 75-customer billing data!)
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
  if (isMultiP >= 0.58 && actChoice !== 'none') {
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

  // ==================== LANE 1 & LANE 3 FOR CUSTOMER WRITE ACTIONS ====================
  // Notice: we rely on `customer.choice !== 'none_or_new'` + `customer.confidence` + top-2 margin (NOT a separate blind noul!)
  if ((actChoice === 'delivery_off' || actChoice === 'delivery_delta') && actP >= 0.65) {
    const cProbs = getTopCandidates(ans.customer?.probabilities);
    const top1 = cProbs[0];
    const top2 = cProbs[1];
    const topChoice = ans.customer?.choice as string | undefined;
    const noneProb = Number(ans.customer?.probabilities?.['none_or_new'] ?? 0);
    const margin = top1 && top2 ? top1[1] - top2[1] : top1 ? top1[1] : 0;

    // LANE 3A: ENTITY_NOT_FOUND — Decision-2 chose `none_or_new` or low customer probability!
    if (topChoice === 'none_or_new' || noneProb >= 0.45 || !top1 || top1[1] < 0.5) {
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

      const hasMultipleRealMatches = noneProb < 0.3 && nearChips.length >= 3; // 2 near matches + 1 create chip
      return {
        handled: true,
        draft: {
          lane: hasMultipleRealMatches ? 'AMBIGUOUS_CLARIFY' : 'ENTITY_NOT_FOUND',
          source: params.source,
          utterance: params.text,
          englishGloss: hasMultipleRealMatches
            ? `Multiple customers match "${spokenName}"`
            : `"${spokenName}" not found in customers`,
          assistantReply: hasMultipleRealMatches
            ? `**"${spokenName}"** పేరుతో మన లిస్ట్‌లో ఒకరికంటే ఎక్కువమంది ఉన్నారు అండి — ఎవరి గురించి చెప్తున్నారు?`
            : `**"${spokenName}"** మన కస్టమర్ లిస్ట్‌లో లేరు అండి. ${nearChips.length > 1 ? 'మీ ఉద్దేశం వీరిలో ఎవరైనానా, లేక కొత్త కస్టమర్‌గా యాడ్ చేయమంటారా?' : 'కొత్త కస్టమర్‌గా యాడ్ చేసి కొనసాగించమంటారా?'}`,
          engineLabel: hasMultipleRealMatches ? 'Decision-2 · Clarify (0 out)' : 'Decision-2 · Missing Var (0 out)',
          confidence: `${Math.round(actP * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: nearChips
        }
      };
    }

    // LANE 4: THIN MARGIN between two real customers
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
                    delta: dVal
                  } as AIProposedAction)
          }))
        }
      };
    }

    // LANE 1: Clear Customer + Clear Action!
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

      // LANE 3B: Missing delta quantity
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

  // ==================== VACCINE ACTION ====================
  if (actChoice === 'vaccine_log' && actP >= 0.65) {
    const aProbs = getTopCandidates(ans.animal?.probabilities);
    const top1 = aProbs[0];
    const topChoice = ans.animal?.choice as string | undefined;
    const noneProb = Number(ans.animal?.probabilities?.['none_or_new'] ?? 0);
    const vChoice = ans.vaccine_name?.choice;

    if (topChoice === 'none_or_new' || noneProb >= 0.45 || !top1 || top1[1] < 0.5) {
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
          engineLabel: 'Decision-2 · Missing Var (0 out)',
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

  // ==================== YIELD ACTION ====================
  if (actChoice === 'yield_set' && actP >= 0.65) {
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

    const qty = parseFloat(litMatch[1]);
    if (!shedExplicit && params.activeShed === 'all') {
      return {
        handled: true,
        draft: {
          lane: 'AMBIGUOUS_CLARIFY',
          source: params.source,
          utterance: params.text,
          englishGloss: `Select shed for ${qty} L yield`,
          assistantReply: `**${qty} లీటర్ల** పాలు ఏ షెడ్ లో నోట్ చేయాలి అండి?`,
          engineLabel: 'Decision-2 · Missing Shed',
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

  // ==================== EXPENSE ACTION ====================
  if (actChoice === 'expense_add' && actP >= 0.65) {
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
          engineLabel: 'Decision-2 · Missing Shed',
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

  // ==================== LANE 4: AMBIGUOUS CUSTOMER ACTION (e.g. "రవి గారిది మార్చు") ====================
  const cTop = getTopCandidates(ans.customer?.probabilities)[0];
  const custChoice = ans.customer?.choice as string | undefined;
  if (custChoice && custChoice !== 'none_or_new' && cTop && cTop[1] >= 0.65) {
    const cust = params.data.customers.find((c) => c.id === cTop[0]);
    if (cust) {
      return {
        handled: true,
        draft: {
          lane: 'AMBIGUOUS_CLARIFY',
          source: params.source,
          utterance: params.text,
          englishGloss: `Clarify for ${cust.name}`,
          assistantReply: `**${cust.name}** గారి గురించి ఏం చేయాలి అండి?`,
          engineLabel: 'Decision-2 · Clarify',
          confidence: `${Math.round(cTop[1] * 100)}%`,
          latencyLabel: `${elapsed}s`,
          outputTokens: 0,
          actions: [],
          chips: [
            {
              id: makeChipId(),
              label: `${cust.name} బాకీ / బిల్ చూపించు`,
              sublabel: 'Check monthly balance',
              kind: 'send_prompt',
              promptText: `${cust.name} ఎంత బాకీ ఉన్నాడు?`
            },
            {
              id: makeChipId(),
              label: 'ఈరోజు Off పెట్టు',
              sublabel: `${chosenSession} delivery`,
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
              sublabel: `${chosenSession} delivery`,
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
            }
          ]
        }
      };
    }
  }

  // ==================== SMART ESCALATION (NEVER DUMP A GENERIC CANNED MENU!) ====================
  // Anything Decision-2 couldn't decisively classify escalates cleanly to Gemini Pure Insight
  // with full 75-customer billing data + conversation memory so the AI gives a smart, contextual answer!
  try {
    const smartReply = await callGeminiPureInsight({
      apiKey: params.apiKey,
      data: params.data,
      activeDate: params.activeDate,
      activeSession: params.activeSession,
      activeShed: params.activeShed,
      text: params.text,
      source: params.source,
      chatHistory: params.chatHistory
    });
    return { handled: true, draft: smartReply };
  } catch {
    return { handled: false, escalateReason: 'Unclear input escalated' };
  }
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
              'Feed',
              'Fodder',
              'Medicine & Vet',
              'Labour',
              'Power & Water',
              'Misc'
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
  const snapshot = buildLiveFarmSnapshotText(data, activeDate, activeSession, activeShed, true);
  const custList = data.customers
    .slice(0, 100)
    .map((c) => `${c.id}|${c.name}|${c.shedId}|${c.milkType}|M:${c.morningRegular}L|E:${c.eveningRegular}L`)
    .join('\n');
  const herdList = data.herd
    .slice(0, 50)
    .map((a) => `${a.id}|${a.tag}|${a.name}|${a.shedId}|${a.type}|nextVac:${a.nextVaccineName}`)
    .join('\n');

  return `You are MS Farms AI — a warm Telugu dairy farm assistant for ${data.settings.sheds.shed1.name} (shed1) & ${data.settings.sheds.shed2.name} (shed2).

LIVE FARM DATA (includes ALL CUSTOMERS BILLING):
${snapshot}

CUSTOMERS:
${custList || '(none)'}

HERD:
${herdList || '(none)'}

RULES:
1. If user is asking ANY question (including a specific customer's balance/due/liters, farm summary, comparison, or help) -> set "actions": [] and answer warmly and accurately in Telugu in "assistantReply" using ALL CUSTOMERS BILLING / LIVE FARM DATA above.
2. NEVER invent a fake customerId or animalId! Only pick an ID from CUSTOMERS or HERD if it truly matches.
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
// OFFLINE ZERO-COST LOCAL FALLBACK PARSER (WITH FULL PHONETIC CUSTOMER LOOKUP!)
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

  // Specific vet medicine / symptom lookup (₹0 offline!)
  if (isMedicineLookupIntent(text)) {
    const matchedMeds = findMedicineByQuery(text, data.medicines || []);
    if (matchedMeds.length > 0) {
      return {
        lane: 'INSIGHT_OR_CHAT',
        source: 'text',
        utterance: text,
        englishGloss: `Medicine Kit: ${matchedMeds.map((m) => m.name).join(', ')}`,
        assistantReply: formatMedicineCardReply(matchedMeds),
        engineLabel: 'Medicine Kit (₹0)',
        confidence: '100%',
        latencyLabel: '0.01s',
        outputTokens: 0,
        actions: []
      };
    }
  }

  // Specific customer due / bill / liters question (works offline for ALL 75 Telugu names!)
  const matchedCust = findCustomerOffline(text, data.customers.filter((c) => c.active));
  if (matchedCust && /(బాకీ|బిల్|ఎంత|ఇవ్వాలి|due|bill|balance|liters|లీటర్లు|లెక్క)/i.test(text) && !/(ఎక్స్‌ట్రా|తక్కువ|extra|less|\+|-)/i.test(text)) {
    return {
      lane: 'INSIGHT_OR_CHAT',
      source: 'text',
      utterance: text,
      englishGloss: `${matchedCust.name} billing details`,
      assistantReply: formatCustomerLedgerReply(data, matchedCust),
      engineLabel: 'Local Lookup (₹0)',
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
  } else if (matchedCust) {
    if (/(off|వద్దు|ఆఫ్|skip|లేరు)/i.test(text)) {
      actions.push({
        id: makeActionId(),
        enabled: true,
        type: 'delivery_off',
        shedId: matchedCust.shedId,
        session: detectedSession,
        customerId: matchedCust.id,
        customerName: matchedCust.name
      });
    } else {
      const delta = /(అర|half|0\.5)/i.test(text) ? 0.5 : parseFloat(text.match(/([+-]?\d+(?:\.\d+)?)/)?.[1] || '0.5');
      actions.push({
        id: makeActionId(),
        enabled: true,
        type: 'delivery_delta',
        shedId: matchedCust.shedId,
        session: detectedSession,
        customerId: matchedCust.id,
        customerName: matchedCust.name,
        delta: /(తక్కువ|less|-)/i.test(text) && delta > 0 ? -delta : delta
      });
    }
  }

  return {
    lane: actions.length > 0 ? 'DIRECT_ACTION' : 'AMBIGUOUS_CLARIFY',
    source: 'text',
    utterance: text,
    englishGloss: actions.length > 0 ? `Parsed ${actions.length} action` : 'Offline reply',
    assistantReply:
      actions.length > 0
        ? `సరే అండి! కింద వివరాలు చెక్ చేసి Confirm కొట్టండి.`
        : `**"Settings → Gemini API Key"** యాడ్ చేస్తే ఇలాంటి ఏ ప్రశ్నకైనా తెలుగులో ఫుల్ ఆన్సర్ ఇస్తాను అండి. ఆఫ్‌లైన్‌లో ఉన్నప్పుడు కస్టమర్ పేరు + బాకీ / ఆఫ్ / +0.5L లేదా షెడ్ పాలు అడగండి!`,
    engineLabel: 'Local Telugu (₹0)',
    confidence: actions.length > 0 ? '90%' : 'Offline',
    latencyLabel: '0.02s',
    outputTokens: 0,
    actions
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

// =============================================================================
// BULK REGISTER / NOTEBOOK PHOTO → CUSTOMER LIST AI EXTRACTOR (GEMINI VISION)
// =============================================================================
export interface ExtractedCustomerRow {
  name: string;
  phone: string;
  milkType: 'buffalo' | 'cow';
  morningRegular: number;
  eveningRegular: number;
  lane: string;
}

export async function extractCustomersFromPhoto(
  apiKey: string,
  file: File
): Promise<{ rows: ExtractedCustomerRow[]; rawNotes?: string }> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Add your Gemini API Key in Settings to scan handwritten milk registers.');
  }

  const base64 = await blobToBase64(file);
  const mimeType = file.type || 'image/jpeg';

  const systemPrompt = `You are a precision OCR assistant for Indian dairy farms.
Extract EVERY customer row visible in this photo of a handwritten milk notebook, printed customer sheet, or WhatsApp list screenshot.
Rules:
- Preserve exact Indian names cleanly in English/Title Case (transliterate Telugu/Hindi names cleanly if handwritten in Telugu).
- Phone numbers: digits only (10 digits if Indian mobile, empty string if not shown).
- milkType: "cow" ONLY if explicitly marked cow/C/ఆవు; otherwise default to "buffalo".
- morningRegular & eveningRegular: liters per session as decimal numbers (e.g. 0.5, 1.0, 1.5, 2.0). If only one daily quantity is written, put it in morningRegular and 0 in eveningRegular.
- lane: street/colony/route if visible, otherwise "Main Road".
- Do NOT invent customers that are not in the image.`;

  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents: [
      {
        role: 'user',
        parts: [
          { text: 'Extract all milk customers and daily quantities from this image into the JSON schema.' },
          { inline_data: { mime_type: mimeType, data: base64 } }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          customers: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                name: { type: 'STRING' },
                phone: { type: 'STRING' },
                milkType: { type: 'STRING', enum: ['buffalo', 'cow'] },
                morningRegular: { type: 'NUMBER' },
                eveningRegular: { type: 'NUMBER' },
                lane: { type: 'STRING' }
              },
              required: ['name', 'milkType', 'morningRegular', 'eveningRegular']
            }
          },
          notes: { type: 'STRING' }
        },
        required: ['customers']
      }
    }
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(key)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini Vision error (${resp.status}): ${errText.slice(0, 140)}`);
  }

  const json = await resp.json();
  const textOut = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  const parsed = JSON.parse(textOut) as {
    customers?: Array<Partial<ExtractedCustomerRow>>;
    notes?: string;
  };

  const rows: ExtractedCustomerRow[] = (parsed.customers || [])
    .filter((c) => Boolean(c.name && c.name.trim()))
    .map((c) => ({
      name: String(c.name || '').trim(),
      phone: String(c.phone || '').replace(/[^\d+]/g, ''),
      milkType: c.milkType === 'cow' ? 'cow' : 'buffalo',
      morningRegular: Number.isFinite(Number(c.morningRegular)) ? Math.max(0, +Number(c.morningRegular).toFixed(1)) : 1.0,
      eveningRegular: Number.isFinite(Number(c.eveningRegular)) ? Math.max(0, +Number(c.eveningRegular).toFixed(1)) : 0,
      lane: String(c.lane || '').trim() || 'Main Road'
    }));

  return { rows, rawNotes: parsed.notes };
}
