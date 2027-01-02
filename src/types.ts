export type ShedId = 'shed1' | 'shed2';
export type ShedFilter = 'all' | ShedId;
export type ExpenseShed = ShedId | 'both';
export type SessionType = 'morning' | 'evening';
export type MilkType = 'buffalo' | 'cow';
export type AnimalType = 'Buffalo' | 'Cow' | 'Calf';
export type VoiceEngine = 'gemini' | 'tinyasr' | 'hybrid';
export type TabId = 'today' | 'deliveries' | 'herd' | 'money';
export type InputSource = 'voice' | 'text' | 'camera' | 'manual';

export type MedicineForm =
  | 'INJ_IM'
  | 'INJ_IV'
  | 'ORAL_LIQUID'
  | 'BOLUS'
  | 'TOPICAL'
  | 'OTHER';

export interface Medicine {
  id: string;
  name: string;
  form: MedicineForm;
  cause: string;      // Clean English symptom / when to use
  usage: string;      // How to administer
  adultDose: string;  // Adult buffalo / cow dose
  calfDose: string;   // Calf (<2 yrs) dose
  notes?: string;
  updatedAt: string;
}

export interface ScheduleHistoryItem {
  date: string;       // YYYY-MM-DD
  doseGiven?: string;
  notes?: string;
}

export interface AnimalSchedule {
  id: string;
  protocol: string;            // e.g. 'Deworming' | 'FMD Booster' | 'HS + BQ' | 'Brucellosis'
  lastDoneDate?: string;       // YYYY-MM-DD
  nextDueDate: string;         // YYYY-MM-DD
  adultIntervalMonths: number; // e.g. 3 for Deworming, 6 for FMD
  calfIntervalMonths: number;  // e.g. 1 for Deworming (<24mo calves), 6 for FMD
  medicineId?: string;         // optional link to Medicine.id
  reminderEnabled?: boolean;   // default true; false silences alerts for this schedule
  history: ScheduleHistoryItem[];
}

export type BreedingPdStatus = 'waiting_pd' | 'pregnant' | 'near_calving' | 'delivered';

export interface AnimalBreeding {
  aiDate: string;              // YYYY-MM-DD when Semen / AI was done
  pdStatus: BreedingPdStatus;  // waiting_pd -> pregnant -> near_calving -> delivered
  expectedCalvingDate: string; // YYYY-MM-DD (+10m Buffalo, +9m Cow, editable)
  dryOffDoneDate?: string;     // YYYY-MM-DD when milking stopped (7m dry-off)
  deliveredDate?: string;      // YYYY-MM-DD when calf was delivered
  notes?: string;
}

export interface ShedInfo {
  id: ShedId;
  name: string;
  subtitle: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  lane: string;
  shedId: ShedId;
  milkType: MilkType;
  morningRegular: number;
  eveningRegular: number;
  customRate?: number;
  active: boolean;
}

export interface DeliveryOverride {
  off: boolean;
  qty: number;
}

export interface DailyShedYield {
  shed1: { morning: number; evening: number };
  shed2: { morning: number; evening: number };
  buffalo?: { morning: number; evening: number };
  cow?: { morning: number; evening: number };
}

export interface SavedSessionRow {
  customerId: string;
  name: string;
  phone: string;
  milkType: MilkType;
  qty: number;
  off: boolean;
  amount: number;
}

export interface SavedSessionSheet {
  id: string;
  date: string;
  session: SessionType;
  closedAt: string;
  yieldBuff: number;
  yieldCow: number;
  deliveredBuff: number;
  deliveredCow: number;
  salesAmount: number;
  offCount: number;
  rows: SavedSessionRow[];
}

export interface VaccinationRecord {
  id: string;
  name: string;
  date: string;
  notes?: string;
}

export interface Animal {
  id: string;
  tag: string;
  name: string;
  shedId: ShedId;
  type: AnimalType;
  breed: string;
  birthDate?: string;    // YYYY-MM-DD — calves < 24 months automatically use calfIntervalMonths
  motherTag?: string;    // Optional mother label for calves, e.g. "Ganga (MS-01)"
  dailyYieldL: number;
  sparkline: number[];
  calvingStatus: string;
  nextVaccineName: string; // synced to earliest upcoming schedule
  nextVaccineDue: string;  // YYYY-MM-DD synced to earliest upcoming schedule
  vaccinations: VaccinationRecord[];
  schedules: AnimalSchedule[];
  breeding?: AnimalBreeding;
}

export type ExpenseCategory =
  | 'Feed'
  | 'Fodder'
  | 'Medicine & Vet'
  | 'Labour'
  | 'Power & Water'
  | 'Misc'
  | 'Feed (దాణా)'
  | 'Green & Dry Fodder'
  | 'Vet & Vaccines'
  | 'Misc & Maintenance';

export type IncomeCategory =
  | 'Ghee / Curd'
  | 'Manure'
  | 'Calf Sale'
  | 'Direct Milk Sale'
  | 'Other Income';

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  shedId: ExpenseShed;
  category: ExpenseCategory;
  amount: number;
  note: string;
}

export interface IncomeEntry {
  id: string;
  date: string; // YYYY-MM-DD
  category: IncomeCategory;
  amount: number;
  note: string;
}

export interface Payment {
  id: string;
  customerId: string;
  month: string; // YYYY-MM
  amount: number;
  date: string;
  method: 'Cash' | 'UPI' | 'Other';
  note?: string;
}

export interface BillSentStatus {
  sent: boolean;
  sentAt?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  timeLabel: string;
  source: InputSource;
  engineUsed: string;
  shedContext: ShedFilter;
  utterance: string;
  summary: string;
  diff: string;
  undone: boolean;
  snapshot?: {
    deliveryOverrides?: Record<string, DeliveryOverride | undefined>;
    dailyYields?: Record<string, DailyShedYield | undefined>;
    expensesAddedIds?: string[];
    expensesRemoved?: Expense[];
    incomesAddedIds?: string[];
    incomesRemoved?: IncomeEntry[];
    savedSheetsAddedIds?: string[];
    savedSheetsRemoved?: SavedSessionSheet[];
    customersRemoved?: Customer[];
    animalPrev?: Animal[];
    animalsRemoved?: Animal[];
    paymentsAddedIds?: string[];
    paymentsRemoved?: Payment[];
    closedSessions?: Record<string, Partial<{ morning: boolean; evening: boolean }>>;
  };
}

export interface FarmSettings {
  farmName?: string;
  upiId?: string;
  upiPhone?: string;
  googleSheetUrl?: string;
  googleSheetLastSync?: string;
  alertLeadDays?: number; // days before due date to flag "Due Soon" (default 14)
  sheds: Record<ShedId, ShedInfo>;
  rates: {
    buffalo: number;
    cow: number;
  };
  voiceEngine: VoiceEngine;
  geminiApiKey: string;
  tinyAsrModelUrl: string;
  toggles: {
    voiceEnabled: boolean;
    cameraEnabled: boolean;
    alwaysConfirm: boolean;
    useDecisionsRouter?: boolean;
    aiReplyEnabled?: boolean;
  };
  firebaseConfigJson: string;
}

export interface FarmData {
  schemaVersion?: number;
  customers: Customer[];
  deliveryOverrides: Record<string, DeliveryOverride>;
  dailyYields: Record<string, DailyShedYield>;
  closedSessions: Record<string, { morning: boolean; evening: boolean }>;
  savedSheets?: SavedSessionSheet[];
  herd: Animal[];
  medicines: Medicine[];
  expenses: Expense[];
  extraIncomes?: IncomeEntry[];
  payments: Payment[];
  billSent?: Record<string, BillSentStatus>;
  audit: AuditEntry[];
  settings: FarmSettings;
  apiCostToday: number;
  lastUpdatedAt: string;
}

export interface AIProposedAction {
  id: string;
  enabled: boolean;
  type: 'delivery_off' | 'delivery_set' | 'delivery_delta' | 'yield_set' | 'vaccine_log' | 'expense_add' | 'payment_add';
  shedId?: ExpenseShed;
  session?: SessionType;
  customerId?: string;
  customerName?: string;
  qty?: number;
  delta?: number;
  animalId?: string;
  animalTag?: string;
  animalName?: string;
  vaccineName?: string;
  category?: ExpenseCategory;
  amount?: number;
  note?: string;
  confidence?: number;
}

export type RouterLane =
  | 'DIRECT_ACTION'
  | 'INSIGHT_OR_CHAT'
  | 'AMBIGUOUS_CLARIFY'
  | 'ENTITY_NOT_FOUND';

export interface QuickChoiceChip {
  id: string;
  label: string;
  sublabel?: string;
  kind: 'resolved_action' | 'create_customer' | 'create_animal' | 'send_prompt';
  action?: AIProposedAction;
  promptText?: string;
  spokenName?: string;
  carriedActionType?: AIProposedAction['type'];
  carriedSession?: SessionType;
  carriedDelta?: number;
  carriedVaccineName?: string;
}

export interface AIDraft {
  lane?: RouterLane;
  source: InputSource;
  utterance: string;
  englishGloss: string;
  assistantReply?: string;
  engineLabel: string;
  confidence: string;
  latencyLabel: string;
  outputTokens?: number;
  actions: AIProposedAction[];
  chips?: QuickChoiceChip[];
}

export interface ProtocolDefault {
  protocol: string;
  adultIntervalMonths: number;
  calfIntervalMonths: number;
  defaultMedicineKeyword: string;
  description: string;
}

export const PROTOCOL_DEFAULTS: ProtocolDefault[] = [
  {
    protocol: 'Deworming',
    adultIntervalMonths: 3,
    calfIntervalMonths: 1,
    defaultMedicineKeyword: 'deworm',
    description: 'Mothers every 3 months · Calves (<2 yrs) every 1 month'
  },
  {
    protocol: 'FMD Booster',
    adultIntervalMonths: 6,
    calfIntervalMonths: 6,
    defaultMedicineKeyword: 'fmd',
    description: 'Foot & Mouth Disease vaccine every 6 months'
  },
  {
    protocol: 'HS + BQ',
    adultIntervalMonths: 6,
    calfIntervalMonths: 6,
    defaultMedicineKeyword: 'hs',
    description: 'Hemorrhagic Septicemia + Black Quarter every 6 months'
  },
  {
    protocol: 'Brucellosis',
    adultIntervalMonths: 12,
    calfIntervalMonths: 12,
    defaultMedicineKeyword: 'brucellosis',
    description: 'Heifer / herd protection schedule'
  }
];

// =============================================================================
// MULTI-TENANT SAAS ACCESS, APPROVAL & VARIABLE PRICING TYPES (v6)
// =============================================================================

export type AccessStatus = 'trial' | 'pending' | 'approved' | 'suspended';
export type AccessPlan = 'trial' | 'monthly' | 'yearly' | 'lifetime';

export interface SaasConfig {
  monthlyPrice: number;
  yearlyPrice: number;
  trialDays: number;
  requirePreApproval: boolean;
  upiId: string;
  upiPayeeName: string;
  supportWhatsApp: string;
  masterSheetCopyUrl: string;
  currency?: string;
  updatedAt: string;
}

export interface AccessRequest {
  uid: string;
  email: string;
  displayName: string;
  farmName: string;
  phone: string;
  status: AccessStatus;
  plan: AccessPlan;
  createdAt: string;
  trialStartedAt?: string;
  expiresAtMs: number;
  paymentUtr?: string;
  paymentNote?: string;
  paymentSubmittedAt?: string;
  assignedSheetUrl?: string;
  adminNote?: string;
  updatedAt: string;
}

export interface AdminRecord {
  email: string;
  role: 'superadmin' | 'admin';
  addedAt: string;
  addedBy?: string;
}
