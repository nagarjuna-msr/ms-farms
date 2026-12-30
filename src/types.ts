export type ShedId = 'shed1' | 'shed2';
export type ShedFilter = 'all' | ShedId;
export type ExpenseShed = ShedId | 'both';
export type SessionType = 'morning' | 'evening';
export type MilkType = 'buffalo' | 'cow';
export type AnimalType = 'Buffalo' | 'Cow' | 'Calf';
export type VoiceEngine = 'gemini' | 'tinyasr' | 'hybrid';
export type TabId = 'today' | 'deliveries' | 'herd' | 'money';
export type InputSource = 'voice' | 'text' | 'camera' | 'manual';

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
  dailyYieldL: number;
  sparkline: number[];
  calvingStatus: string;
  nextVaccineName: string;
  nextVaccineDue: string; // YYYY-MM-DD
  vaccinations: VaccinationRecord[];
}

export type ExpenseCategory =
  | 'Feed (దాణా)'
  | 'Green & Dry Fodder'
  | 'Vet & Vaccines'
  | 'Power & Water'
  | 'Misc & Maintenance';

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  shedId: ExpenseShed;
  category: ExpenseCategory;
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
    animalPrev?: Animal[];
    paymentsAddedIds?: string[];
    closedSessions?: Record<string, { morning: boolean; evening: boolean }>;
  };
}

export interface FarmSettings {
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
  customers: Customer[];
  deliveryOverrides: Record<string, DeliveryOverride>; // key: `${date}_${session}_${customerId}`
  dailyYields: Record<string, DailyShedYield>; // key: YYYY-MM-DD
  closedSessions: Record<string, { morning: boolean; evening: boolean }>;
  herd: Animal[];
  expenses: Expense[];
  payments: Payment[];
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
