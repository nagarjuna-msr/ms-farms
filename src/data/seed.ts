import type {
  Animal,
  AnimalSchedule,
  Customer,
  Expense,
  FarmData,
  IncomeEntry,
  Medicine,
  Payment,
  SavedSessionSheet,
  ShedId
} from '../types';
import { addMonthsISO, syncAnimalEarliestVaccine } from '../utils/farmMath';

export const CURRENT_SCHEMA_VERSION = 3;

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function currentMonthISO(): string {
  return todayISO().slice(0, 7);
}

/**
 * 16 Core Indian Dairy Veterinary Medicines (Clean English UI — also searchable in Telugu via AI Router)
 */
export function buildSeedMedicines(): Medicine[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'med-melonex',
      name: 'Melonex (Meloxicam)',
      form: 'INJ_IM',
      cause: 'Fever, body pain & swelling',
      usage: 'Deep IM injection once daily for 2–3 days when fever is above 103°F',
      adultDose: '15–20 ml IM',
      calfDose: '3–5 ml IM',
      notes: '0.5 mg/kg. Shake well before drawing.',
      updatedAt: now
    },
    {
      id: 'med-fentas',
      name: 'Fentas / Panacur (Fenbendazole)',
      form: 'BOLUS',
      cause: 'Deworming — roundworms (Pregnancy Safe)',
      usage: 'Give early morning on empty stomach. Safe for pregnant animals.',
      adultDose: '60–90 ml or 3g Bolus',
      calfDose: '1 ml / 4 kg BW',
      notes: 'Preferred dewormer for pregnant buffaloes & young calves.',
      updatedAt: now
    },
    {
      id: 'med-deworm',
      name: 'Albomar (Albendazole)',
      form: 'ORAL_LIQUID',
      cause: 'Deworming — worms & liver fluke (Non-pregnant)',
      usage: 'Oral drench early morning on empty stomach. Mothers every 3m; Calves every 1m.',
      adultDose: '60–90 ml Oral',
      calfDose: '1 ml / 4 kg BW',
      notes: 'Caution: Do NOT give during the first 3 months of pregnancy.',
      updatedAt: now
    },
    {
      id: 'med-ivermectin',
      name: 'Ivermectin (Neomec)',
      form: 'INJ_IM',
      cause: 'Ticks, lice, mange & internal worms',
      usage: 'Subcutaneous (SC) injection under the skin after monsoon season',
      adultDose: '6–10 ml SC (0.2 mg/kg)',
      calfDose: '1 ml / 50 kg BW',
      notes: 'Best post-monsoon external + internal parasite control.',
      updatedAt: now
    },
    {
      id: 'med-tribivet',
      name: 'Tribivet (B1 + B6 + B12)',
      form: 'INJ_IM',
      cause: 'Weakness, low appetite & nerve support',
      usage: 'Deep IM injection once daily for 3 consecutive days during recovery',
      adultDose: '10 ml Deep IM',
      calfDose: '3–5 ml Deep IM',
      notes: 'Supportive B-complex injection after fever or calving.',
      updatedAt: now
    },
    {
      id: 'med-calborol',
      name: 'Calborol / Mifex (CBG)',
      form: 'INJ_IV',
      cause: 'Milk fever & sudden calcium drop after calving',
      usage: 'Slow IV infusion warmed to body temperature (vet advised)',
      adultDose: '450 ml Slow IV',
      calfDose: 'N/A',
      notes: 'Emergency use when animal cannot stand and ears feel cold after calving.',
      updatedAt: now
    },
    {
      id: 'med-calcgel',
      name: 'Calcium Gel / Ostovet',
      form: 'ORAL_LIQUID',
      cause: 'Preventive oral calcium before & after calving',
      usage: 'Give Gel 24h before to 48h after calving; then daily oral liquid',
      adultDose: '100 ml/day (Gel: 40–50g Ca)',
      calfDose: '20 ml twice/day',
      notes: 'Helps prevent milk fever and supports peak lactation.',
      updatedAt: now
    },
    {
      id: 'med-mastitis',
      name: 'Intacef + Tilox Tube',
      form: 'INJ_IM',
      cause: 'Mastitis — udder swelling, clots or blood in milk',
      usage: 'IM/IV antibiotic + 1 intramammary tube per affected quarter after milking',
      adultDose: '3–4 g + 1 Tube/quarter',
      calfDose: 'N/A',
      notes: 'Strip affected quarter cleanly before inserting intramammary tube.',
      updatedAt: now
    },
    {
      id: 'med-oxytet',
      name: 'Oxytetracycline LA',
      form: 'INJ_IM',
      cause: 'Bacterial infection & high fever',
      usage: 'Deep IM injection split across 2 sites every 72 hours',
      adultDose: '20–30 ml Deep IM',
      calfDose: '5–6 ml Deep IM',
      notes: '5–10 mg/kg. Max 10 ml per injection site.',
      updatedAt: now
    },
    {
      id: 'med-bloatosil',
      name: 'Bloatosil / Tympol',
      form: 'ORAL_LIQUID',
      cause: 'Bloat, gas & drum-like stomach distension',
      usage: 'Mix with 200 ml water and drench orally; repeat after 6h if needed',
      adultDose: '100 ml Oral',
      calfDose: '30–40 ml Oral',
      notes: 'For left-flank gas buildup after heavy green fodder or grain.',
      updatedAt: now
    },
    {
      id: 'med-scours',
      name: 'ORS + Sulpha Bolus',
      form: 'BOLUS',
      cause: 'Calf scours / watery diarrhea',
      usage: 'Reduce milk temporarily and hydrate frequently with oral ORS',
      adultDose: '2–3 Bolus/day',
      calfDose: 'ORS 1–2L + ½–1 Bolus',
      notes: 'Keep calf hydrated to prevent rapid dehydration.',
      updatedAt: now
    },
    {
      id: 'med-exapar',
      name: 'Exapar / Utrovet',
      form: 'ORAL_LIQUID',
      cause: 'Retained placenta & uterine cleansing post-calving',
      usage: 'Give orally once daily for 3 days after calving (vet advised)',
      adultDose: '100 ml/day (3 days)',
      calfDose: 'N/A',
      notes: 'Use if placenta does not drop within 12 hours of calving.',
      updatedAt: now
    },
    {
      id: 'med-avil',
      name: 'Avil / CPM',
      form: 'INJ_IM',
      cause: 'Allergy, hives, itching & insect bites',
      usage: 'IM injection for allergic skin bumps or drug reactions',
      adultDose: '10 ml IM',
      calfDose: '2–4 ml IM',
      notes: 'Fast antihistamine relief for stings or vaccine reactions.',
      updatedAt: now
    },
    {
      id: 'med-enro',
      name: 'Enrofloxacin 10%',
      form: 'INJ_IM',
      cause: 'Cough, nasal discharge & pneumonia',
      usage: 'IM or SC injection once daily for 3–5 days',
      adultDose: '15–20 ml IM/SC',
      calfDose: '3–5 ml IM',
      notes: 'For rapid breathing and respiratory infections.',
      updatedAt: now
    },
    {
      id: 'med-spray',
      name: 'Topicure / D-Mag Spray',
      form: 'TOPICAL',
      cause: 'Open wounds, cuts & maggot infestation',
      usage: 'Clean wound thoroughly and spray twice daily until healed',
      adultDose: 'Spray twice daily',
      calfDose: 'Spray twice daily',
      notes: 'Repels flies and promotes fast tissue healing.',
      updatedAt: now
    },
    {
      id: 'med-brotone',
      name: 'Brotone / Feritas',
      form: 'ORAL_LIQUID',
      cause: 'Anemia, liver tonic & appetite booster',
      usage: 'Give orally for 5–7 days after deworming or calving',
      adultDose: '40–50 ml/day',
      calfDose: '10–15 ml/day',
      notes: 'Improves liver recovery and supports steady milk yield.',
      updatedAt: now
    }
  ];
}

const FIRST_NAMES = [
  'Ravi Kumar', 'Lakshmi Narayana', 'Srinivas Rao', 'Padmavathi', 'Venkata Subbaiah',
  'Anitha Reddy', 'Prasad Babu', 'Satyanarayana', 'Kavitha Devi', 'Ramesh Goud',
  'Suresh Naidu', 'Madhavi Latha', 'Kiran Kumar', 'Sujatha', 'Nageswara Rao',
  'Bhaskar Reddy', 'Swathi', 'Rajeshwari', 'Mohan Krishna', 'Deepika',
  'Harish Chandra', 'Vijaya Lakshmi', 'Praveen Kumar', 'Sandhya Rani', 'Gopal Krishna',
  'Uma Maheswari', 'Chandra Sekhar', 'Rama Devi', 'Siva Prasad', 'Aruna Kumari',
  'Mahesh Babu', 'Nirmala', 'Koteswara Rao', 'Jyothi', 'Subramanyam',
  'Sravani', 'Thirupathi Rao', 'Latha', 'Balaji', 'Sailaja',
  'Naveen Reddy', 'Sarada', 'Venkateswarlu', 'Hemalatha', 'Pavan Kalyan',
  'Bharathi', 'Srinivasa Murthy', 'Anuradha', 'Jagadish', 'Geetha',
  'Raghavendra', 'Sunitha', 'Hanumantha Rao', 'Kalyani', 'Srinivasulu',
  'Renuka', 'Durgaprasad', 'Vasundhara', 'Sridhar', 'Shobha',
  'Mallikarjuna', 'Revathi', 'Ashok Kumar', 'Lavanya', 'Prabhakar',
  'Meenakshi', 'Narayana Murthy', 'Sirisha', 'Vamsi Krishna', 'Satyavathi',
  'Karthik Reddy', 'Indira', 'Kishore Babu', 'Sumathi', 'Ramakrishna'
];

const LANES = ['Gandhi Nagar', 'Temple Street', 'RTC Colony', 'Vidya Nagar', 'Main Bazaar', 'Kothapeta'];

function buildSeedCustomers(): Customer[] {
  return FIRST_NAMES.map((name, i) => {
    const shedId: ShedId = i < 42 ? 'shed1' : 'shed2';
    const milkType = i % 4 === 3 ? 'cow' : 'buffalo';
    const morningRegular = i % 7 === 0 ? 1.5 : i % 3 === 0 ? 1.0 : 0.5;
    const eveningRegular = i % 5 === 4 ? 0 : i % 6 === 0 ? 1.0 : 0.5;
    return {
      id: `cust-${i + 1}`,
      name,
      phone: `98480${String(12000 + i * 73).slice(0, 5)}`,
      lane: LANES[i % LANES.length],
      shedId,
      milkType,
      morningRegular,
      eveningRegular,
      active: true
    };
  });
}

function buildSeedHerd(baseDate: string): Animal[] {
  const buffaloNames = [
    'Ganga', 'Yamuna', 'Kaveri', 'Godavari', 'Krishna', 'Lakshmi', 'Saraswati',
    'Nandi', 'Kalyani', 'Bhavani', 'Durga', 'Tulsi', 'Gauri', 'Radha',
    'Sita', 'Parvati', 'Meera', 'Savitri', 'Annapurna', 'Chamundi'
  ];
  const cowNames = ['Kamadhenu', 'Kapila', 'Nandini', 'Surabhi', 'Gomathi', 'Shyama'];
  const calfNames = [
    { name: 'Chinnu', mother: 'Ganga (MS-01)' },
    { name: 'Bujji', mother: 'Yamuna (MS-02)' },
    { name: 'Munna', mother: 'Kamadhenu (MS-21)' },
    { name: 'Ladoo', mother: 'Kaveri (MS-03)' }
  ];

  const list: Animal[] = [];
  let idx = 1;

  const push = (
    type: 'Buffalo' | 'Cow' | 'Calf',
    name: string,
    shedId: ShedId,
    breed: string,
    yieldL: number,
    birthDate: string | undefined,
    motherTag: string | undefined,
    dewormLastDone: string,
    fmdDueOffset: number,
    calvingStatus: string
  ) => {
    const isCalf = type === 'Calf';
    const dewormNext = addMonthsISO(dewormLastDone, isCalf ? 1 : 3);
    const fmdNext = addDaysISO(baseDate, fmdDueOffset);

    const schedules: AnimalSchedule[] = [
      {
        id: `sch-deworm-${idx}`,
        protocol: 'Deworming',
        lastDoneDate: dewormLastDone,
        nextDueDate: dewormNext,
        adultIntervalMonths: 3,
        calfIntervalMonths: 1,
        medicineId: isCalf ? 'med-fentas' : 'med-deworm',
        history: [{ date: dewormLastDone, doseGiven: isCalf ? '20 ml Oral' : '90 ml Oral' }]
      },
      {
        id: `sch-fmd-${idx}`,
        protocol: 'FMD Booster',
        lastDoneDate: addMonthsISO(fmdNext, -6),
        nextDueDate: fmdNext,
        adultIntervalMonths: 6,
        calfIntervalMonths: 6,
        history: [{ date: addMonthsISO(fmdNext, -6) }]
      }
    ];

    const sparkline = Array.from({ length: 7 }, (_, d) =>
      yieldL === 0 ? 0 : Math.max(1, +(yieldL + Math.sin((idx + d) * 1.1) * 0.45).toFixed(1))
    );

    const animal: Animal = syncAnimalEarliestVaccine({
      id: `animal-${idx}`,
      tag: isCalf ? `CF-${String(idx - 26).padStart(2, '0')}` : `MS-${String(idx).padStart(2, '0')}`,
      name,
      shedId,
      type,
      breed,
      birthDate,
      motherTag,
      dailyYieldL: yieldL,
      sparkline,
      calvingStatus,
      nextVaccineName: 'Deworming',
      nextVaccineDue: dewormNext,
      vaccinations: [
        { id: `vac-init-${idx}`, name: 'Deworming', date: dewormLastDone, notes: 'Scheduled cycle' }
      ],
      schedules
    });

    list.push(animal);
    idx++;
  };

  buffaloNames.forEach((n, i) => {
    const num = i + 1;
    const shedId: ShedId = i < 12 ? 'shed1' : 'shed2';
    const dewormLast =
      num <= 5 ? addDaysISO(baseDate, -45) : num === 14 ? addDaysISO(baseDate, -93) : addDaysISO(baseDate, -60);
    const fmdOffset = num === 7 ? -2 : num === 14 ? 4 : num === 3 ? 6 : 65 + (i % 25);
    const y = num === 19 ? 0 : +(3.6 + (i % 5) * 0.55).toFixed(1);
    const calving = num === 19 ? 'Near Calving · Due in 16d' : num === 1 ? 'Pregnant · 2m left' : num === 5 ? 'AI Done · PD Pending' : num % 5 === 0 ? 'Dry-off in 24d' : 'Milking · Peak';
    push('Buffalo', n, shedId, i % 3 === 0 ? 'Murrah' : 'Graded Murrah', y, undefined, undefined, dewormLast, fmdOffset, calving);
    const added = list[list.length - 1];
    if (num === 19) {
      const aiDate = addDaysISO(baseDate, -292);
      added.breeding = {
        aiDate,
        pdStatus: 'near_calving',
        expectedCalvingDate: addDaysISO(baseDate, 8),
        dryOffDoneDate: addDaysISO(baseDate, -80),
        notes: 'Murrah Bull Semen · Delivery within 10d — Keep Calcium Gel & Exapar ready'
      };
    } else if (num === 1) {
      const aiDate = addDaysISO(baseDate, -206);
      added.breeding = {
        aiDate,
        pdStatus: 'pregnant',
        expectedCalvingDate: addMonthsISO(aiDate, 10),
        notes: 'PD Confirmed · 7 months complete — Stop milking (Dry-Off) now'
      };
    } else if (num === 5) {
      const aiDate = addDaysISO(baseDate, -54);
      added.breeding = {
        aiDate,
        pdStatus: 'waiting_pd',
        expectedCalvingDate: addMonthsISO(aiDate, 10),
        notes: 'Morning AI done · 60-day PD check upcoming'
      };
    }
  });

  cowNames.forEach((n, i) => {
    const shedId: ShedId = i < 3 ? 'shed1' : 'shed2';
    const dewormLast = addDaysISO(baseDate, -50);
    push(
      'Cow',
      n,
      shedId,
      i % 2 === 0 ? 'Ongole Cross' : 'Gir',
      +(4.2 + (i % 3) * 0.7).toFixed(1),
      undefined,
      undefined,
      dewormLast,
      i === 2 ? 5 : 75,
      'Milking · Healthy'
    );
  });

  calfNames.forEach((c, i) => {
    const shedId: ShedId = i < 2 ? 'shed1' : 'shed2';
    const birthDate = addMonthsISO(baseDate, -(4 + i * 2));
    const dewormLast = i < 2 ? addDaysISO(baseDate, -31) : addDaysISO(baseDate, -27);
    push(
      'Calf',
      c.name,
      shedId,
      i % 2 === 0 ? 'Buffalo Calf' : 'Cow Calf',
      0,
      birthDate,
      c.mother,
      dewormLast,
      90,
      `${4 + i * 2} months old`
    );
  });

  return list;
}

export function createSeedFarmData(): FarmData {
  const today = todayISO();
  const yesterday = addDaysISO(today, -1);
  const month = currentMonthISO();
  const customers = buildSeedCustomers();
  const herd = buildSeedHerd(today);
  const medicines = buildSeedMedicines();

  const payments: Payment[] = [];
  customers.forEach((c, i) => {
    if (i < 42) {
      const rate = c.milkType === 'buffalo' ? 80 : 60;
      const approx = Math.round((c.morningRegular + c.eveningRegular) * 28 * rate);
      payments.push({
        id: `pay-seed-${c.id}`,
        customerId: c.id,
        month,
        amount: approx,
        date: addDaysISO(today, -2),
        method: i % 2 === 0 ? 'UPI' : 'Cash',
        note: 'Monthly settlement'
      });
    } else if (i < 58) {
      const rate = c.milkType === 'buffalo' ? 80 : 60;
      const half = Math.round((c.morningRegular + c.eveningRegular) * 14 * rate);
      payments.push({
        id: `pay-seed-${c.id}`,
        customerId: c.id,
        month,
        amount: half,
        date: addDaysISO(today, -5),
        method: 'UPI',
        note: 'Partial payment'
      });
    }
  });

  const expenses: Expense[] = [
    { id: 'exp-1', date: today, shedId: 'shed1', category: 'Feed', amount: 2400, note: '2 bags cattle feed + cottonseed cake' },
    { id: 'exp-2', date: today, shedId: 'shed1', category: 'Labour', amount: 800, note: 'Daily farm helper wages' },
    { id: 'exp-3', date: yesterday, shedId: 'shed1', category: 'Medicine & Vet', amount: 450, note: 'Melonex & syringes' },
    { id: 'exp-4', date: addDaysISO(today, -4), shedId: 'both', category: 'Fodder', amount: 6500, note: 'Tractor load green grass + paddy straw' },
    { id: 'exp-5', date: addDaysISO(today, -8), shedId: 'shed1', category: 'Power & Water', amount: 1650, note: 'Chaff cutter & borewell motor bill' }
  ];

  const extraIncomes: IncomeEntry[] = [
    { id: 'inc-1', date: yesterday, category: 'Ghee / Curd', amount: 1200, note: 'Fresh buffalo ghee & curd sale' }
  ];

  const savedSheets: SavedSessionSheet[] = [
    {
      id: `sheet-${yesterday}-evening`,
      date: yesterday,
      session: 'evening',
      closedAt: `${yesterday}, 07:45 PM`,
      yieldBuff: 33.0,
      yieldCow: 11.0,
      deliveredBuff: 27.5,
      deliveredCow: 8.5,
      salesAmount: 2710,
      offCount: 1,
      rows: customers.slice(0, 12).map((c) => {
        const rate = c.milkType === 'buffalo' ? 80 : 60;
        const qty = c.eveningRegular;
        return {
          customerId: c.id,
          name: c.name,
          phone: c.phone,
          milkType: c.milkType,
          qty,
          off: qty === 0,
          amount: Math.round(qty * rate)
        };
      })
    }
  ];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    customers,
    deliveryOverrides: {
      [`${today}_morning_cust-7`]: { off: true, qty: 0 }
    },
    dailyYields: {
      [today]: {
        shed1: { morning: 35.5, evening: 25.0 },
        shed2: { morning: 26.0, evening: 19.0 },
        buffalo: { morning: 46.0, evening: 33.0 },
        cow: { morning: 15.5, evening: 11.0 }
      }
    },
    closedSessions: {},
    savedSheets,
    herd,
    medicines,
    expenses,
    extraIncomes,
    payments,
    billSent: {},
    audit: [
      {
        id: 'aud-seed-2',
        timestamp: new Date().toISOString(),
        timeLabel: '06:18 AM',
        source: 'voice',
        engineUsed: 'Decision-2 (0 out)',
        shedContext: 'all',
        utterance: 'ప్రసాద్ బాబు గారికి ఈరోజు మార్నింగ్ పాలు వద్దు',
        summary: 'Marked Prasad Babu OFF (Morning)',
        diff: '0.5 L → 0 L',
        undone: false
      },
      {
        id: 'aud-seed-1',
        timestamp: new Date().toISOString(),
        timeLabel: 'Yesterday',
        source: 'camera',
        engineUsed: 'Gemini Vision',
        shedContext: 'all',
        utterance: 'Scanned Sri Sai Agro Feed Bill',
        summary: 'Logged Feed expense',
        diff: '+₹2,400',
        undone: false
      }
    ],
    settings: {
      farmName: 'MS Farms',
      upiId: 'msfarms@ybl',
      googleSheetUrl: '',
      googleSheetLastSync: '',
      sheds: {
        shed1: { id: 'shed1', name: 'MS Farms', subtitle: 'Main Farm' },
        shed2: { id: 'shed2', name: 'MS Farms', subtitle: 'Farm Unit 2' }
      },
      rates: { buffalo: 80, cow: 60 },
      voiceEngine: 'hybrid',
      geminiApiKey: '',
      tinyAsrModelUrl: 'https://huggingface.co/TelegramMessenger/TinyASR',
      toggles: {
        voiceEnabled: true,
        cameraEnabled: true,
        alwaysConfirm: true,
        useDecisionsRouter: true,
        aiReplyEnabled: false
      },
      firebaseConfigJson: ''
    },
    apiCostToday: 0.04,
    lastUpdatedAt: new Date().toISOString()
  };
}

export function createCleanEmptyFarmData(existingSettings?: FarmData['settings']): FarmData {
  const seed = createSeedFarmData();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    customers: [],
    deliveryOverrides: {},
    dailyYields: {},
    closedSessions: {},
    savedSheets: [],
    herd: [],
    medicines: buildSeedMedicines(),
    expenses: [],
    extraIncomes: [],
    payments: [],
    billSent: {},
    audit: [],
    settings: existingSettings ?? seed.settings,
    apiCostToday: 0,
    lastUpdatedAt: new Date().toISOString()
  };
}

/**
 * Backward-compatible v1/v2 -> v3 migrator. Preserves all user data safely.
 */
export function migrateFarmData(raw: Partial<FarmData>): FarmData {
  const base = createSeedFarmData();
  const migratedHerd: Animal[] = (raw.herd ?? base.herd).map((a) => {
    const hasSchedules = Array.isArray(a.schedules) && a.schedules.length > 0;
    const isCalf = a.type === 'Calf';
    const schedules: AnimalSchedule[] = hasSchedules
      ? a.schedules
      : [
          {
            id: `sch-migrated-${a.id}`,
            protocol: a.nextVaccineName || 'Deworming',
            lastDoneDate: a.vaccinations?.[0]?.date,
            nextDueDate: a.nextVaccineDue || addMonthsISO(todayISO(), isCalf ? 1 : 3),
            adultIntervalMonths: a.nextVaccineName === 'Deworming' ? 3 : 6,
            calfIntervalMonths: a.nextVaccineName === 'Deworming' ? 1 : 6,
            medicineId: /deworm/i.test(a.nextVaccineName || '') ? 'med-deworm' : undefined,
            history: (a.vaccinations || []).map((v) => ({ date: v.date, notes: v.notes }))
          }
        ];

    return syncAnimalEarliestVaccine({
      ...a,
      schedules
    });
  });

  // If upgrading from v1/v2 with only the initial 6 medicines, merge in any missing medicines from the 16-item handbook!
  const seedMeds = buildSeedMedicines();
  let mergedMeds: Medicine[];
  if (Array.isArray(raw.medicines) && raw.medicines.length > 0) {
    const existingIds = new Set(raw.medicines.map((m) => m.id));
    const existingNames = new Set(raw.medicines.map((m) => m.name.toLowerCase().split(' ')[0]));
    const extras =
      (raw.schemaVersion ?? 1) < CURRENT_SCHEMA_VERSION
        ? seedMeds.filter(
            (sm) => !existingIds.has(sm.id) && !existingNames.has(sm.name.toLowerCase().split(' ')[0])
          )
        : [];
    mergedMeds = [...raw.medicines, ...extras];
  } else {
    mergedMeds = seedMeds;
  }

  return {
    ...base,
    ...raw,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    herd: migratedHerd,
    medicines: mergedMeds,
    savedSheets: Array.isArray(raw.savedSheets) ? raw.savedSheets : base.savedSheets,
    extraIncomes: Array.isArray(raw.extraIncomes) ? raw.extraIncomes : [],
    billSent: raw.billSent ?? {},
    settings: {
      ...base.settings,
      ...(raw.settings || {}),
      farmName: raw.settings?.farmName || 'MS Farms',
      upiId: raw.settings?.upiId ?? base.settings.upiId,
      toggles: {
        ...base.settings.toggles,
        ...(raw.settings?.toggles || {})
      }
    }
  };
}
