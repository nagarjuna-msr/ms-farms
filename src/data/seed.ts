import type { Animal, Customer, Expense, FarmData, Payment, ShedId } from '../types';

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
  const vaccines = ['FMD Booster', 'HS + BQ', 'Deworming', 'Brucellosis'];

  const list: Animal[] = [];
  let idx = 1;

  const push = (
    type: 'Buffalo' | 'Cow' | 'Calf',
    name: string,
    shedId: ShedId,
    breed: string,
    yieldL: number,
    dueOffsetDays: number,
    nextVaccineName: string,
    lastVacName: string,
    calvingStatus: string
  ) => {
    const sparkline = Array.from({ length: 7 }, (_, d) =>
      yieldL === 0 ? 0 : Math.max(1, +(yieldL + Math.sin((idx + d) * 1.1) * 0.45).toFixed(1))
    );
    list.push({
      id: `animal-${idx}`,
      tag: `MS-${String(idx).padStart(2, '0')}`,
      name,
      shedId,
      type,
      breed,
      dailyYieldL: yieldL,
      sparkline,
      calvingStatus,
      nextVaccineName,
      nextVaccineDue: addDaysISO(baseDate, dueOffsetDays),
      vaccinations: [
        {
          id: `vac-init-${idx}`,
          name: lastVacName,
          date: addDaysISO(baseDate, -92),
          notes: 'Scheduled herd immunization'
        }
      ]
    });
    idx++;
  };

  buffaloNames.forEach((n, i) => {
    const num = i + 1;
    const shedId: ShedId = i < 12 ? 'shed1' : 'shed2';
    let dueOffset = 48 + (i % 20);
    let nextV = vaccines[i % 4];
    if (num === 14) { dueOffset = -3; nextV = 'FMD Booster'; }
    else if (num === 7) { dueOffset = -1; nextV = 'HS + BQ'; }
    else if (num === 3) { dueOffset = 4; }
    else if (num === 11) { dueOffset = 6; }
    else if (num === 18) { dueOffset = 9; }

    const y = num === 19 ? 0 : +(3.6 + (i % 5) * 0.55).toFixed(1);
    const calving = num === 19 ? 'Pregnant · Due in 18d' : num % 5 === 0 ? 'Dry-off in 24d' : 'Milking · Peak';
    push('Buffalo', n, shedId, i % 3 === 0 ? 'Murrah' : 'Graded Murrah', y, dueOffset, nextV, vaccines[(i + 2) % 4], calving);
  });

  cowNames.forEach((n, i) => {
    const shedId: ShedId = i < 3 ? 'shed1' : 'shed2';
    push(
      'Cow',
      n,
      shedId,
      i % 2 === 0 ? 'Ongole Cross' : 'Gir',
      +(4.2 + (i % 3) * 0.7).toFixed(1),
      i === 2 ? 5 : 58,
      vaccines[i % 4],
      'Deworming',
      'Milking · Healthy'
    );
  });

  calfNames.forEach((n, i) => {
    const shedId: ShedId = i < 2 ? 'shed1' : 'shed2';
    push('Calf', n, shedId, i % 2 === 0 ? 'Murrah Calf' : 'Gir Calf', 0, i === 1 ? 2 : 34, 'Calf Deworming', 'First Dose', `${4 + i * 2} months old`);
  });

  return list;
}

export function createSeedFarmData(): FarmData {
  const today = todayISO();
  const month = currentMonthISO();
  const customers = buildSeedCustomers();
  const herd = buildSeedHerd(today);

  // Seed realistic initial payments for current month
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
    { id: 'exp-4', date: addDaysISO(today, -7), shedId: 'shed1', category: 'Vet & Vaccines', amount: 2400, note: 'Doctor visit + calcium mineral mix' },
    { id: 'exp-5', date: addDaysISO(today, -10), shedId: 'shed2', category: 'Power & Water', amount: 1850, note: 'Chaff cutter & borewell motor bill' }
  ];

  return {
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
    expenses,
    payments,
    audit: [
      {
        id: 'aud-seed-2',
        timestamp: new Date().toISOString(),
        timeLabel: '06:18 AM',
        source: 'voice',
        engineUsed: 'Gemini Audio',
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
    customers: [],
    deliveryOverrides: {},
    dailyYields: {},
    closedSessions: {},
    herd: [],
    expenses: [],
    payments: [],
    audit: [],
    settings: existingSettings ?? seed.settings,
    apiCostToday: 0,
    lastUpdatedAt: new Date().toISOString()
  };
}
