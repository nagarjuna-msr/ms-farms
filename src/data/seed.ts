import type { Animal, AnimalSchedule, Customer, Expense, FarmData, Medicine, Payment, ShedId } from '../types';
import { addMonthsISO, syncAnimalEarliestVaccine } from '../utils/farmMath';

export const CURRENT_SCHEMA_VERSION = 2;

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

export function buildSeedMedicines(): Medicine[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'med-melonex',
      name: 'Melonex',
      form: 'INJ_IM',
      cause: 'Fever, body pain & inflammation (జ్వరం, నొప్పి, వాపు)',
      usage: 'Deep intramuscular (IM) injection once daily for 2–3 days',
      adultDose: '20 ml IM',
      calfDose: '5 ml IM',
      notes: 'Meloxicam 5mg/ml. Shake well before drawing.',
      updatedAt: now
    },
    {
      id: 'med-deworm',
      name: 'Albomar / Fentas Plus',
      form: 'ORAL_LIQUID',
      cause: 'Deworming — internal worms (నులిపురుగులు / డివార్మింగ్)',
      usage: 'Oral drench early morning on empty stomach. Mothers every 3 months; Calves (<2 yrs) every 1 month.',
      adultDose: '90 ml Oral (or 1 Bolus)',
      calfDose: '15–30 ml Oral',
      notes: 'Keep drinking water available after 2 hours.',
      updatedAt: now
    },
    {
      id: 'med-tribivet',
      name: 'Tribivet',
      form: 'INJ_IM',
      cause: 'Weakness, low appetite & B-Complex nerve support (నీరసం, మేత తినకపోవడం)',
      usage: 'Intramuscular (IM) injection on alternate days for 3 doses',
      adultDose: '10 ml IM',
      calfDose: '3–5 ml IM',
      notes: 'Vitamin B1 + B6 + B12 supportive injection during fever recovery.',
      updatedAt: now
    },
    {
      id: 'med-calborol',
      name: 'Calborol / Mifex',
      form: 'INJ_IV',
      cause: 'Milk fever & sudden calcium drop after calving (కాల్షియం తగ్గి పడిపోవడం)',
      usage: 'Slow intravenous (IV) infusion warmed to body temperature (vet advised)',
      adultDose: '300–450 ml Slow IV',
      calfDose: 'Not for calves',
      notes: 'Administer very slowly while monitoring heart rate.',
      updatedAt: now
    },
    {
      id: 'med-oxytet',
      name: 'Oxytetracycline LA',
      form: 'INJ_IM',
      cause: 'Bacterial infection, mastitis & respiratory fever (ఇన్ఫెక్షన్ / పొదుగు వాపు)',
      usage: 'Deep IM injection split across 2 sites (max 10 ml per site)',
      adultDose: '20 ml IM (1 ml / 10 kg)',
      calfDose: '5–8 ml IM',
      notes: 'Observe milk withdrawal period as advised by vet.',
      updatedAt: now
    },
    {
      id: 'med-bloatosil',
      name: 'Bloatosil',
      form: 'ORAL_LIQUID',
      cause: 'Bloat, gas & stomach distension (కడుపు ఉబ్బరం)',
      usage: 'Mix with 200 ml water and give orally as drench',
      adultDose: '100 ml Oral',
      calfDose: '30–50 ml Oral',
      notes: 'Repeat after 6 hours if bloat persists.',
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

const LANES_SHED1 = ['Gandhi Nagar', 'Temple Street', 'RTC Colony'];
const LANES_SHED2 = ['Vidya Nagar', 'Main Bazaar', 'Kothapeta'];

function buildSeedCustomers(): Customer[] {
  return FIRST_NAMES.map((name, i) => {
    const shedId: ShedId = i < 42 ? 'shed1' : 'shed2';
    const milkType = i % 4 === 3 ? 'cow' : 'buffalo';
    const morningRegular = i % 7 === 0 ? 1.5 : i % 3 === 0 ? 1.0 : 0.5;
    const eveningRegular = i % 5 === 4 ? 0 : i % 6 === 0 ? 1.0 : 0.5;
    const lanes = shedId === 'shed1' ? LANES_SHED1 : LANES_SHED2;
    return {
      id: `cust-${i + 1}`,
      name,
      phone: `98480${String(12000 + i * 73).slice(0, 5)}`,
      lane: lanes[i % lanes.length],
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
  const calfNames = ['Chinnu', 'Bujji', 'Munna', 'Ladoo'];

  const list: Animal[] = [];
  let idx = 1;

  const push = (
    type: 'Buffalo' | 'Cow' | 'Calf',
    name: string,
    shedId: ShedId,
    breed: string,
    yieldL: number,
    birthDate: string | undefined,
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
        medicineId: 'med-deworm',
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
      tag: `MS-${String(idx).padStart(2, '0')}`,
      name,
      shedId,
      type,
      breed,
      birthDate,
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

  // Seed realistic dates mirroring the owner's Nov 15 example!
  // Mothers done 45 days ago -> due in ~45 days; 2 mothers due soon/overdue for demo visibility
  buffaloNames.forEach((n, i) => {
    const num = i + 1;
    const shedId: ShedId = i < 12 ? 'shed1' : 'shed2';
    const dewormLast =
      num <= 5 ? addDaysISO(baseDate, -45) : num === 14 ? addDaysISO(baseDate, -93) : addDaysISO(baseDate, -60);
    const fmdOffset = num === 7 ? -2 : num === 14 ? 4 : num === 3 ? 6 : 65 + (i % 25);
    const y = num === 19 ? 0 : +(3.6 + (i % 5) * 0.55).toFixed(1);
    const calving = num === 19 ? 'Pregnant · Due in 18d' : num % 5 === 0 ? 'Dry-off in 24d' : 'Milking · Peak';
    push('Buffalo', n, shedId, i % 3 === 0 ? 'Murrah' : 'Graded Murrah', y, undefined, dewormLast, fmdOffset, calving);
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
      dewormLast,
      i === 2 ? 5 : 75,
      'Milking · Healthy'
    );
  });

  // Calves (< 24 months): exact 1-month deworming cycle!
  calfNames.forEach((n, i) => {
    const shedId: ShedId = i < 2 ? 'shed1' : 'shed2';
    const birthDate = addMonthsISO(baseDate, -(4 + i * 2));
    const dewormLast = i < 2 ? addDaysISO(baseDate, -31) : addDaysISO(baseDate, -27);
    push('Calf', n, shedId, i % 2 === 0 ? 'Murrah Calf' : 'Gir Calf', 0, birthDate, dewormLast, 90, `${4 + i * 2} months old`);
  });

  return list;
}

export function createSeedFarmData(): FarmData {
  const today = todayISO();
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
    { id: 'exp-1', date: addDaysISO(today, -1), shedId: 'shed1', category: 'Feed (దాణా)', amount: 11500, note: '7 bags cottonseed cake + bran (MS Farms 1)' },
    { id: 'exp-2', date: addDaysISO(today, -2), shedId: 'shed2', category: 'Feed (దాణా)', amount: 8200, note: '5 bags dairy pellet feed (MS Farms 2)' },
    { id: 'exp-3', date: addDaysISO(today, -4), shedId: 'both', category: 'Green & Dry Fodder', amount: 11200, note: 'Tractor load paddy straw + green grass' },
    { id: 'exp-4', date: addDaysISO(today, -7), shedId: 'shed1', category: 'Vet & Vaccines', amount: 2400, note: 'Doctor visit + Melonex + Tribivet' },
    { id: 'exp-5', date: addDaysISO(today, -10), shedId: 'shed2', category: 'Power & Water', amount: 1850, note: 'Chaff cutter & borewell motor bill' }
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
        shed2: { morning: 26.0, evening: 19.0 }
      }
    },
    closedSessions: {},
    herd,
    medicines,
    expenses,
    payments,
    audit: [
      {
        id: 'aud-seed-2',
        timestamp: new Date().toISOString(),
        timeLabel: '06:18 AM',
        source: 'voice',
        engineUsed: 'Decision-2 (0 out)',
        shedContext: 'shed1',
        utterance: 'ప్రసాద్ బాబు గారికి ఈరోజు మార్నింగ్ పాలు వద్దు',
        summary: 'Marked Prasad Babu OFF (Morning)',
        diff: '0.5 L → 0 L (MS Farms 1)',
        undone: false
      },
      {
        id: 'aud-seed-1',
        timestamp: new Date().toISOString(),
        timeLabel: 'Yesterday',
        source: 'camera',
        engineUsed: 'Gemini Vision',
        shedContext: 'shed1',
        utterance: 'Scanned Sri Sai Agro Feed Bill',
        summary: 'Logged Feed (దాణా) for MS Farms 1',
        diff: '+₹11,500',
        undone: false
      }
    ],
    settings: {
      sheds: {
        shed1: { id: 'shed1', name: 'MS Farms 1', subtitle: 'Main Shed · 17 Cattle' },
        shed2: { id: 'shed2', name: 'MS Farms 2', subtitle: 'Second Shed · 13 Cattle' }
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
    herd: [],
    medicines: buildSeedMedicines(), // Keep standard vet medicine kit even on clean start!
    expenses: [],
    payments: [],
    audit: [],
    settings: existingSettings ?? seed.settings,
    apiCostToday: 0,
    lastUpdatedAt: new Date().toISOString()
  };
}

/**
 * Backward-compatible v1 -> v2 migrator. Never loses existing user records.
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

  return {
    ...base,
    ...raw,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    herd: migratedHerd,
    medicines: Array.isArray(raw.medicines) && raw.medicines.length > 0 ? raw.medicines : buildSeedMedicines(),
    settings: {
      ...base.settings,
      ...(raw.settings || {}),
      toggles: {
        ...base.settings.toggles,
        ...(raw.settings?.toggles || {})
      }
    }
  };
}
