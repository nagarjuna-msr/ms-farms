import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  Bell,
  BellOff,
  Calculator,
  CalendarClock,
  Check,
  ChevronDown,
  Edit3,
  FileSpreadsheet,
  HeartPulse,
  MessageCircle,
  Pill,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2
} from 'lucide-react';
import {
  PROTOCOL_DEFAULTS,
  type Animal,
  type AnimalBreeding,
  type AnimalSchedule,
  type AnimalType,
  type FarmData,
  type Medicine,
  type MedicineForm
} from '../types';
import { addDaysISO, todayISO } from '../data/seed';
import {
  addMonthsISO,
  buildWhatsAppUrl,
  formatDateShort,
  formatMedicineForm,
  getAnimalVaccineStatus,
  getBreedingSummary,
  getExpectedCalvingDate,
  getGestationMonths,
  getHerdVaccineSummary,
  isCalfOn
} from '../utils/farmMath';
import { ModalSheet } from './ModalSheet';
import { UnderlineTabs } from './UIPrimitives';

export type HerdSubTab = 'cattle' | 'medicines' | 'deworm' | 'calving';

interface HerdViewProps {
  data: FarmData;
  activeDate?: string;
  initialSubTab?: HerdSubTab;
  onSubTabHandled?: () => void;
  onLogVaccine: (animalId: string, protocolName?: string) => void;
  onLogBatchSchedule: (params: {
    animalIds: string[];
    protocol: string;
    doneDate: string;
    adultIntervalMonths: number;
    calfIntervalMonths: number;
    medicineId?: string;
    reminderEnabled?: boolean;
    notes?: string;
  }) => void;
  onRescheduleAnimal: (params: {
    animalId: string;
    protocol: string;
    nextDueDate: string;
    intervalMonths: number;
    medicineId?: string;
    reminderEnabled?: boolean;
  }) => void;
  onAddAnimal: (
    animal: Omit<Animal, 'id' | 'sparkline' | 'vaccinations' | 'schedules'> & {
      schedules?: AnimalSchedule[];
    }
  ) => void;
  onUpdateAnimal: (id: string, patch: Partial<Animal>) => void;
  onDeleteAnimal: (id: string) => void;
  onUpdateBreeding: (
    animalId: string,
    breeding: AnimalBreeding | null,
    statusLabel?: string,
    opts?: { setZeroYield?: boolean }
  ) => void;
  onUpdateAlertLeadDays: (days: number) => void;
  onAddMedicine: (med: Omit<Medicine, 'id' | 'updatedAt'>) => void;
  onUpdateMedicine: (id: string, patch: Partial<Medicine>) => void;
  onDeleteMedicine: (id: string) => void;
  onOpenSheetSync: () => void;
}

const MEDICINE_FORMS: Array<{ value: MedicineForm; label: string }> = [
  { value: 'INJ_IM', label: 'Injection IM' },
  { value: 'INJ_IV', label: 'Injection IV' },
  { value: 'ORAL_LIQUID', label: 'Oral Liquid' },
  { value: 'BOLUS', label: 'Bolus / Tablet' },
  { value: 'TOPICAL', label: 'Topical / Spray' },
  { value: 'OTHER', label: 'Other' }
];

const CALF_DEWORM_CARDS = [
  {
    age: '0 – 6 Months',
    when: 'Every Month',
    med: 'Fentas / Pyrantel',
    qty: '1 ml per 4 kg BW',
    tip: 'First dose at 10–14 days of age, then monthly.'
  },
  {
    age: '6 – 12 Months',
    when: 'Every 1–3 Months',
    med: 'Fentas or Albomar',
    qty: '1 ml per 4 kg (~25 ml)',
    tip: 'Rotate dewormer molecule periodically to prevent resistance.'
  },
  {
    age: '1 – 2 Years',
    when: 'Every 1–3 Months',
    med: 'Fentas · Ivermectin SC',
    qty: 'Oral 35–50 ml · SC 3–4 ml',
    tip: 'Use Ivermectin SC post-monsoon if ticks or lice appear.'
  },
  {
    age: '2 – 3 Years (Heifer)',
    when: 'Every 3–4 Months',
    med: 'Fentas (3g Bolus) / Liquid',
    qty: '60–90 ml or 1 Bolus',
    tip: 'Repeat 2–3 weeks before calving using pregnancy-safe Fentas.'
  }
];

const ADULT_DEWORM_CARDS = [
  {
    age: '1. Pre-Monsoon',
    when: 'May / Jun',
    med: 'Fentas Plus / Albomar',
    qty: '1 Bolus (3g) or 60–90 ml',
    tip: 'Follow with liver tonic (40 ml/day) for 5 days.'
  },
  {
    age: '2. Post-Monsoon',
    when: 'Sep / Oct',
    med: 'Ivermectin 1% SC',
    qty: '6–10 ml (Subcutaneous)',
    tip: 'Covers ticks, lice, mange, and internal worms together.'
  },
  {
    age: '3. Winter Cycle',
    when: 'Jan / Feb',
    med: 'Triclabendazole / Flukicide',
    qty: '60–90 ml (vet advised)',
    tip: 'Recommended for herds grazing near ponds or wet fields.'
  },
  {
    age: '4. Pre-Calving',
    when: '2–3 Weeks Before',
    med: 'Fentas Only (Pregnancy Safe)',
    qty: '1 Bolus (3g) or 60–90 ml',
    tip: 'Give Oral Calcium Gel (40–50g) on calving day.'
  }
];

const MOTHER_CARE_STEPS = [
  {
    stage: 'Month 2 (60 Days Post-AI) — PD Check',
    detail: 'Confirm pregnancy (PD) with vet. Avoid Albomar (Albendazole) during pregnancy — use pregnancy-safe Fentas (Fenbendazole) only.'
  },
  {
    stage: 'Month 7 — Stop Milking (Dry-Off Period)',
    detail: 'Gradually stop milking 2–3 months before delivery so the udder recovers & builds rich colostrum. Continue 50–100g Mineral Mixture daily.'
  },
  {
    stage: '10 Days Before Delivery (Pre-Calving Prep)',
    detail: 'Move mother to a clean, dry shed with soft bedding. Stock Oral Calcium Gel (40–50g), Exapar, and keep vet number ready. Give soft green fodder + pregnancy-safe Fentas.'
  },
  {
    stage: 'Delivery Day – 10 Days After (Post-Calving)',
    detail: 'Give Oral Calcium Gel + Exapar 100 ml/day (2–3 days) + lukewarm jaggery/ajwain water. Start Liquid Calcium 100 ml/day & Brotone Liver Tonic 40–50 ml/day.'
  },
  {
    stage: 'Day 45 – Day 90 (Next Heat & AI Window)',
    detail: 'Continue Mineral Mixture 100–200g/day + Vitamin AD3EH. Watch for standing heat signs and perform Semen / AI within 12–18 hours.'
  }
];

const CALF_CARE_STEPS = [
  {
    stage: 'Birth Hour 1–2 — Golden Colostrum (జున్ను పాలు)',
    detail: 'Clean nose & mouth immediately. Dip navel cord in Tincture Iodine. Feed warm Colostrum (10% of body weight) within 1–2 hours for lifelong immunity!'
  },
  {
    stage: 'Day 10 – Day 14 — First Deworming',
    detail: 'Give first gentle oral dewormer (Fentas / Pyrantel, 1 ml per 4 kg body weight) early morning on an empty stomach. Repeat monthly until 6 months.'
  },
  {
    stage: 'Month 1 – Month 3 — Milk & Calf Starter',
    detail: 'Feed 10% body weight milk daily (split Morning/Evening). Introduce clean calf starter pellets & tender green grass from Week 3 with fresh water.'
  },
  {
    stage: 'Month 4 – Month 6 — Core Vaccinations',
    detail: 'Schedule FMD Vaccine (4 months + booster), HS + BQ (before monsoon), and Brucellosis (female calves 4–8 months, one-time vet shot).'
  },
  {
    stage: 'Month 6 – 1 Year — Growth & Mineral Mix',
    detail: 'Deworm every 2–3 months (rotate Fentas / Ivermectin SC for ticks). Give 25–50g Mineral Mixture daily + balanced fodder for healthy weight gain.'
  }
];

export const HerdView: React.FC<HerdViewProps> = ({
  data,
  activeDate,
  initialSubTab,
  onSubTabHandled,
  onLogVaccine,
  onLogBatchSchedule,
  onRescheduleAnimal,
  onAddAnimal,
  onUpdateAnimal,
  onDeleteAnimal,
  onUpdateBreeding,
  onUpdateAlertLeadDays,
  onAddMedicine,
  onUpdateMedicine,
  onDeleteMedicine,
  onOpenSheetSync
}) => {
  const refDate = activeDate || todayISO();
  const leadDays = data.settings.alertLeadDays ?? 14;
  const [subTab, setSubTab] = useState<HerdSubTab>(initialSubTab || 'cattle');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onSubTabHandled?.();
    }
  }, [initialSubTab, onSubTabHandled]);

  const [filter, setFilter] = useState<'all' | 'alerts' | 'pregnant' | 'adult' | 'calf'>('all');
  const [cattleSearch, setCattleSearch] = useState('');
  const [careGuideTab, setCareGuideTab] = useState<'mother' | 'calf'>('mother');

  // Add / Edit Animal modal
  const [addOpen, setAddOpen] = useState(false);
  const [editingAnimalId, setEditingAnimalId] = useState<string | null>(null);
  const [confirmDeleteAnimal, setConfirmDeleteAnimal] = useState(false);
  const [tag, setTag] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AnimalType>('Buffalo');
  const [breed, setBreed] = useState('Murrah');
  const [birthDate, setBirthDate] = useState('');
  const [motherTag, setMotherTag] = useState('');
  const [dailyYieldL, setDailyYieldL] = useState('6.0');
  const [nextDue, setNextDue] = useState(addMonthsISO(refDate, 3));

  // Unified Quick Log modal (Deworming | Vaccination | Semen / AI)
  const [rescheduleAnimalId, setRescheduleAnimalId] = useState<string | null>(null);
  const [quickLogTab, setQuickLogTab] = useState<'deworm' | 'vaccine' | 'ai'>('deworm');
  const [resProtocol, setResProtocol] = useState('Deworming');
  const [resDoneDate, setResDoneDate] = useState(refDate);
  const [resNextDate, setResNextDate] = useState(refDate);
  const [resIntervalM, setResIntervalM] = useState(3);
  const [resMedId, setResMedId] = useState('');
  const [resReminderOn, setResReminderOn] = useState(true);

  // Semen / AI fields inside Quick Log
  const [aiDate, setAiDate] = useState(refDate);
  const [aiPdConfirmed, setAiPdConfirmed] = useState(false);
  const [aiExpectedDate, setAiExpectedDate] = useState(addMonthsISO(refDate, 10));
  const [aiNotes, setAiNotes] = useState('');

  // Quick Adult Animal Selector modal for "+ Log Semen / AI" on Calving tab
  const [pickAiAnimalOpen, setPickAiAnimalOpen] = useState(false);
  const [careGuideOpen, setCareGuideOpen] = useState(false);

  // Batch Log modal
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchProtocol, setBatchProtocol] = useState('Deworming');
  const [batchDoneDate, setBatchDoneDate] = useState(refDate);
  const [batchAdultM, setBatchAdultM] = useState('3');
  const [batchCalfM, setBatchCalfM] = useState('1');
  const [batchMedId, setBatchMedId] = useState('med-fentas');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Medicines modal
  const [medSearch, setMedSearch] = useState('');
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medName, setMedName] = useState('');
  const [medForm, setMedForm] = useState<MedicineForm>('INJ_IM');
  const [medCause, setMedCause] = useState('');
  const [medUsage, setMedUsage] = useState('');
  const [medAdultDose, setMedAdultDose] = useState('');
  const [medCalfDose, setMedCalfDose] = useState('');
  const [medNotes, setMedNotes] = useState('');

  // Deworm Guide
  const [dewormGroup, setDewormGroup] = useState<'calf' | 'adult'>('calf');
  const [weightKg, setWeightKg] = useState('150');

  const summary = useMemo(() => getHerdVaccineSummary(data, 'all', refDate), [data, refDate]);

  const herdCounts = useMemo(() => {
    let adults = 0;
    let calves = 0;
    let pregnant = 0;
    let waitingPd = 0;
    for (const a of data.herd) {
      if (isCalfOn(a, refDate)) calves++;
      else adults++;
      const b = getBreedingSummary(a, refDate);
      if (b.active) {
        pregnant++;
        if (b.effectiveStatus === 'waiting_pd') waitingPd++;
      }
    }
    return { adults, calves, pregnant, waitingPd, confirmedPregnant: pregnant - waitingPd };
  }, [data.herd, refDate]);

  const activeCalvingList = useMemo(() => {
    return data.herd
      .map((animal) => ({ animal, breeding: getBreedingSummary(animal, refDate, leadDays) }))
      .filter((x) => x.breeding.active)
      .sort((a, b) => {
        const rank = (s: typeof a.breeding.alertStage) =>
          s === 'pre_delivery' ? 0 : s === 'dry_off' ? 1 : s === 'pd_due' ? 2 : 3;
        const rDiff = rank(a.breeding.alertStage) - rank(b.breeding.alertStage);
        if (rDiff !== 0) return rDiff;
        const aDays = a.breeding.effectiveStatus === 'waiting_pd' ? (a.breeding.daysToPdCheck ?? 999) : (a.breeding.daysToCalving ?? 999);
        const bDays = b.breeding.effectiveStatus === 'waiting_pd' ? (b.breeding.daysToPdCheck ?? 999) : (b.breeding.daysToCalving ?? 999);
        return aDays - bDays;
      });
  }, [data.herd, refDate, leadDays]);

  const adultAnimals = useMemo(
    () => data.herd.filter((a) => !isCalfOn(a, refDate)),
    [data.herd, refDate]
  );

  const filteredCattle = useMemo(() => {
    const q = cattleSearch.trim().toLowerCase();
    return data.herd
      .map((a) => ({
        animal: a,
        vac: getAnimalVaccineStatus(a, refDate, leadDays),
        breeding: getBreedingSummary(a, refDate, leadDays)
      }))
      .filter(({ animal, vac, breeding }) => {
        if (filter === 'alerts' && !(vac.status === 'overdue' || vac.status === 'due' || breeding.isUrgentAlert)) {
          return false;
        }
        if (filter === 'pregnant' && !breeding.active) return false;
        if (filter === 'calf' && !isCalfOn(animal, refDate)) return false;
        if (filter === 'adult' && isCalfOn(animal, refDate)) return false;
        if (q) {
          const hay = `${animal.name} ${animal.tag} ${animal.breed} ${animal.motherTag || ''} ${animal.type}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.vac.daysDiff - b.vac.daysDiff);
  }, [data.herd, filter, cattleSearch, refDate, leadDays]);

  const filteredMedicines = useMemo(() => {
    const q = medSearch.trim().toLowerCase();
    if (!q) return data.medicines;
    return data.medicines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.cause.toLowerCase().includes(q) ||
        m.usage.toLowerCase().includes(q) ||
        formatMedicineForm(m.form).toLowerCase().includes(q) ||
        (m.notes || '').toLowerCase().includes(q)
    );
  }, [data.medicines, medSearch]);

  const openAddAnimalModal = (
    presetType: AnimalType = 'Buffalo',
    prefill?: { motherTag?: string; birthDate?: string; nextDue?: string }
  ) => {
    const isCalf = presetType === 'Calf';
    const nextNum = data.herd.length + 1;
    setEditingAnimalId(null);
    setConfirmDeleteAnimal(false);
    setType(presetType);
    setTag(isCalf ? `CF-${String(nextNum).padStart(2, '0')}` : `MS-${String(nextNum).padStart(2, '0')}`);
    setName('');
    setBreed(isCalf ? 'Buffalo Calf' : presetType === 'Cow' ? 'Gir / Cross' : 'Murrah');
    setBirthDate(prefill?.birthDate || '');
    setMotherTag(prefill?.motherTag || '');
    setDailyYieldL(isCalf ? '0' : '6.0');
    setNextDue(prefill?.nextDue || addMonthsISO(refDate, isCalf ? 1 : 3));
    setAddOpen(true);
  };

  const openEditAnimalModal = (a: Animal) => {
    setEditingAnimalId(a.id);
    setConfirmDeleteAnimal(false);
    setType(a.type);
    setTag(a.tag);
    setName(a.name);
    setBreed(a.breed);
    setBirthDate(a.birthDate || '');
    setMotherTag(a.motherTag || '');
    setDailyYieldL(String(a.dailyYieldL ?? 0));
    setNextDue(a.nextVaccineDue || addMonthsISO(refDate, isCalfOn(a, refDate) ? 1 : 3));
    setAddOpen(true);
  };

  const handleSaveAnimal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const isCalf = type === 'Calf';
    if (editingAnimalId) {
      onUpdateAnimal(editingAnimalId, {
        tag: tag.trim() || 'MS-01',
        name: name.trim(),
        type,
        breed: breed.trim() || type,
        birthDate: birthDate || undefined,
        motherTag: isCalf && motherTag.trim() ? motherTag.trim() : undefined,
        dailyYieldL: isCalf ? 0 : Math.max(0, parseFloat(dailyYieldL) || 0)
      });
    } else {
      onAddAnimal({
        tag: tag.trim() || `MS-${data.herd.length + 1}`,
        name: name.trim(),
        shedId: 'shed1',
        type,
        breed: breed.trim() || type,
        birthDate: birthDate || undefined,
        motherTag: isCalf && motherTag.trim() ? motherTag.trim() : undefined,
        dailyYieldL: isCalf ? 0 : Math.max(0, parseFloat(dailyYieldL) || 0),
        calvingStatus: isCalf ? 'Growing Calf' : 'Milking · Healthy',
        nextVaccineName: 'Deworming',
        nextVaccineDue: nextDue
      });
    }
    setAddOpen(false);
    setEditingAnimalId(null);
  };

  const openQuickLog = (animal: Animal, initialTab?: 'deworm' | 'vaccine' | 'ai') => {
    const sorted = [...(animal.schedules || [])].sort((a, b) =>
      a.nextDueDate.localeCompare(b.nextDueDate)
    );
    const first = sorted[0];
    const calf = isCalfOn(animal, refDate);
    const isPreg = getBreedingSummary(animal, refDate).active;
    const startTab =
      initialTab && !(initialTab === 'ai' && calf)
        ? initialTab
        : first && !/deworm/i.test(first.protocol)
          ? 'vaccine'
          : 'deworm';

    setRescheduleAnimalId(animal.id);
    setQuickLogTab(startTab);
    setResDoneDate(refDate);

    if (startTab === 'vaccine') {
      const vacSch = (animal.schedules || []).find((s) => !/deworm/i.test(s.protocol));
      const proto = vacSch?.protocol || 'FMD Booster';
      const intM = vacSch ? (calf ? vacSch.calfIntervalMonths : vacSch.adultIntervalMonths) : 6;
      setResProtocol(proto);
      setResIntervalM(intM);
      setResNextDate(vacSch?.nextDueDate || addMonthsISO(refDate, intM));
      setResMedId(vacSch?.medicineId || '');
      setResReminderOn(vacSch?.reminderEnabled !== false);
    } else {
      const dewSch = (animal.schedules || []).find((s) => /deworm/i.test(s.protocol));
      const intM = dewSch ? (calf ? dewSch.calfIntervalMonths : dewSch.adultIntervalMonths) : calf ? 1 : 3;
      setResProtocol('Deworming');
      setResIntervalM(intM);
      setResNextDate(dewSch?.nextDueDate || animal.nextVaccineDue || addMonthsISO(refDate, intM));
      setResMedId(
        isPreg
          ? 'med-fentas'
          : dewSch?.medicineId || (calf ? 'med-fentas' : 'med-fentas')
      );
      setResReminderOn(dewSch?.reminderEnabled !== false);
    }

    // Initialize Semen / AI tab fields
    const existingB = animal.breeding;
    const startAi = existingB?.aiDate && existingB.pdStatus !== 'delivered' ? existingB.aiDate : refDate;
    setAiDate(startAi);
    setAiPdConfirmed(existingB?.pdStatus === 'pregnant' || existingB?.pdStatus === 'near_calving');
    setAiExpectedDate(
      existingB?.expectedCalvingDate && existingB.pdStatus !== 'delivered'
        ? existingB.expectedCalvingDate
        : getExpectedCalvingDate(startAi, animal.type)
    );
    setAiNotes(existingB?.notes || '');
  };

  const switchRescheduleProtocol = (animal: Animal, proto: string) => {
    setResProtocol(proto);
    const calf = isCalfOn(animal, refDate);
    const isPreg = getBreedingSummary(animal, refDate).active;
    const existing = (animal.schedules || []).find(
      (s) => s.protocol.toLowerCase() === proto.toLowerCase()
    );
    const def = PROTOCOL_DEFAULTS.find((p) => p.protocol === proto);
    const nextInterval = existing
      ? calf
        ? existing.calfIntervalMonths
        : existing.adultIntervalMonths
      : def
        ? calf
          ? def.calfIntervalMonths
          : def.adultIntervalMonths
        : 3;
    setResIntervalM(nextInterval);
    setResNextDate(existing?.nextDueDate || addMonthsISO(resDoneDate, nextInterval));
    setResMedId(existing?.medicineId || (/deworm/i.test(proto) ? (isPreg || calf ? 'med-fentas' : 'med-fentas') : ''));
    setResReminderOn(existing?.reminderEnabled !== false);
  };

  const handleSaveReschedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleAnimalId) return;
    onRescheduleAnimal({
      animalId: rescheduleAnimalId,
      protocol: resProtocol.trim() || 'Deworming',
      nextDueDate: resNextDate,
      intervalMonths: resIntervalM,
      medicineId: resMedId || undefined,
      reminderEnabled: resReminderOn
    });
    setRescheduleAnimalId(null);
  };

  const handleSaveBreeding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleAnimalId || !rescheduleAnimal) return;
    const edd = aiExpectedDate || getExpectedCalvingDate(aiDate, rescheduleAnimal.type);
    onUpdateBreeding(
      rescheduleAnimalId,
      {
        aiDate,
        pdStatus: aiPdConfirmed ? 'pregnant' : 'waiting_pd',
        expectedCalvingDate: edd,
        notes: aiNotes.trim() || undefined
      },
      aiPdConfirmed
        ? `AI Confirmed Pregnant · Due ${formatDateShort(edd)}`
        : `Semen / AI logged · 60d PD check scheduled`
    );
    setRescheduleAnimalId(null);
  };

  const openBatchLog = () => {
    setBatchProtocol('Deworming');
    setBatchDoneDate(refDate);
    setBatchAdultM('3');
    setBatchCalfM('1');
    setBatchMedId('med-fentas');
    setSelectedIds([]);
    setBatchOpen(true);
  };

  const batchPreview = useMemo(() => {
    const sel = data.herd.filter((a) => selectedIds.includes(a.id));
    const calves = sel.filter((a) => isCalfOn(a, batchDoneDate));
    const mothers = sel.filter((a) => !isCalfOn(a, batchDoneDate));
    const aM = Math.max(1, parseInt(batchAdultM, 10) || 3);
    const cM = Math.max(1, parseInt(batchCalfM, 10) || 1);
    return {
      calvesCount: calves.length,
      mothersCount: mothers.length,
      calfNext: addMonthsISO(batchDoneDate, cM),
      motherNext: addMonthsISO(batchDoneDate, aM),
      aM,
      cM
    };
  }, [data.herd, selectedIds, batchDoneDate, batchAdultM, batchCalfM]);

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    onLogBatchSchedule({
      animalIds: selectedIds,
      protocol: batchProtocol.trim() || 'Deworming',
      doneDate: batchDoneDate,
      adultIntervalMonths: batchPreview.aM,
      calfIntervalMonths: batchPreview.cM,
      medicineId: batchMedId || undefined
    });
    setBatchOpen(false);
  };

  const openAddMedicine = () => {
    setEditingMedId(null);
    setMedName('');
    setMedForm('INJ_IM');
    setMedCause('');
    setMedUsage('');
    setMedAdultDose('');
    setMedCalfDose('');
    setMedNotes('');
    setMedModalOpen(true);
  };

  const openEditMedicine = (m: Medicine) => {
    setEditingMedId(m.id);
    setMedName(m.name);
    setMedForm(m.form);
    setMedCause(m.cause);
    setMedUsage(m.usage);
    setMedAdultDose(m.adultDose);
    setMedCalfDose(m.calfDose);
    setMedNotes(m.notes || '');
    setMedModalOpen(true);
  };

  const handleSaveMedicine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim()) return;
    const payload: Omit<Medicine, 'id' | 'updatedAt'> = {
      name: medName.trim(),
      form: medForm,
      cause: medCause.trim() || 'General veterinary care',
      usage: medUsage.trim() || 'As advised by veterinarian',
      adultDose: medAdultDose.trim() || 'Check label',
      calfDose: medCalfDose.trim() || 'Check vet dose',
      notes: medNotes.trim() || undefined
    };
    if (editingMedId) onUpdateMedicine(editingMedId, payload);
    else onAddMedicine(payload);
    setMedModalOpen(false);
  };

  const rescheduleAnimal = rescheduleAnimalId
    ? data.herd.find((a) => a.id === rescheduleAnimalId) ?? null
    : null;
  const resMed = resMedId ? data.medicines.find((m) => m.id === resMedId) : undefined;
  const batchMed = batchMedId ? data.medicines.find((m) => m.id === batchMedId) : undefined;

  const parsedWt = Math.max(15, Math.min(800, Number(weightKg) || 150));
  const oralMl = Math.round(parsedWt / 4);
  const iverMl = +(parsedWt / 50).toFixed(1);

  return (
    <div className="space-y-3.5 anim-in">
      {/* Sleek Sliding Underline Tabs */}
      <div data-tour="herd-tabs">
        <UnderlineTabs
          items={[
            { id: 'cattle', label: 'Cattle', count: summary.totalCattle },
            { id: 'calving', label: 'Calving', count: activeCalvingList.length },
            { id: 'medicines', label: 'Meds', count: data.medicines.length },
            { id: 'deworm', label: 'Deworm' }
          ]}
          activeId={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: CATTLE (4-TILE KPI FILTER + 1-TAP QUICK LOG)           */}
      {/* ================================================================= */}
      {subTab === 'cattle' && (
        <div className="space-y-3">
          {/* 4-Tile Tappable KPI Filter Strip (Tap active tile again to view All) */}
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { id: 'adult', label: 'Adults', count: herdCounts.adults, tone: 'ink' },
                { id: 'calf', label: 'Calves', count: herdCounts.calves, tone: 'gold' },
                { id: 'pregnant', label: 'Pregnant', count: herdCounts.pregnant, tone: 'emerald' },
                { id: 'alerts', label: 'Alerts', count: summary.alertTotal, tone: summary.overdue > 0 ? 'clay' : 'gold' }
              ] as const
            ).map((tile) => {
              const active = filter === tile.id;
              const accent =
                tile.tone === 'clay'
                  ? 'var(--clay)'
                  : tile.tone === 'emerald'
                    ? 'var(--emerald)'
                    : tile.tone === 'gold'
                      ? 'var(--gold-deep)'
                      : 'var(--ink)';
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => setFilter((cur) => (cur === tile.id ? 'all' : tile.id))}
                  className="s-card px-2 py-2.5 text-center transition-all press"
                  style={{
                    background: active ? 'var(--ink)' : 'var(--porcelain)',
                    borderColor: active ? 'var(--ink)' : undefined,
                    color: active ? '#FFFDF9' : 'var(--ink)'
                  }}
                >
                  <div
                    className="font-serif-display text-[19px] font-bold leading-none tabular"
                    style={{ color: active ? '#F8CB6A' : accent }}
                  >
                    {tile.count}
                  </div>
                  <div
                    className="text-[11px] font-semibold mt-1 truncate"
                    style={{ color: active ? 'rgba(255,253,249,0.86)' : 'var(--ink-soft)' }}
                  >
                    {tile.label}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Clean Action Row + Alert Lead Window Pill */}
          <div className="flex items-center gap-2">
            <button
              data-tour="herd-batch-btn"
              onClick={openBatchLog}
              className="flex-1 h-10 rounded-[12px] text-[12.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--emerald)' }}
            >
              <CalendarClock className="w-4 h-4 shrink-0" />
              Batch Log
            </button>
            <button
              onClick={() => openAddAnimalModal('Buffalo')}
              className="flex-1 h-10 rounded-[12px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
            >
              <Plus className="w-4 h-4 shrink-0" />
              Add Animal
            </button>
            <button
              type="button"
              onClick={() => {
                const cycle = [7, 14, 30];
                const next = cycle[(cycle.indexOf(leadDays) + 1) % cycle.length];
                onUpdateAlertLeadDays(next);
              }}
              className="h-10 px-2.5 rounded-[12px] text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 press"
              style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              title="Tap to change early alert lead window (7d / 14d / 30d)"
            >
              <Bell className="w-3.5 h-3.5 text-[var(--gold-deep)]" />
              <span>{leadDays}d</span>
            </button>
          </div>

          {/* Quick Cattle / Calf Search Pill */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
            <input
              type="text"
              value={cattleSearch}
              onChange={(e) => setCattleSearch(e.target.value)}
              placeholder="Search buffalo, cow, calf name or tag..."
              className="w-full h-10 pl-10 pr-4 rounded-full text-[13.5px] outline-none"
              style={{
                background: 'var(--porcelain)',
                border: '1px solid var(--hairline)',
                color: 'var(--ink)'
              }}
            />
          </div>

          {filter !== 'all' && (
            <div className="flex items-center justify-between px-1 text-[12px] text-[var(--ink-soft)]">
              <span>
                Showing <strong className="text-[var(--ink)]">{filteredCattle.length}</strong> ({filter})
              </span>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="font-semibold text-[var(--emerald)] press"
              >
                Show All ({summary.totalCattle})
              </button>
            </div>
          )}

          {/* Flat 1-Tap Cattle Cards */}
          <div className="space-y-2.5">
            {filteredCattle.length === 0 ? (
              <div className="s-card p-6 text-center text-[14px] text-[var(--ink-soft)]">
                No animals match this filter.
              </div>
            ) : (
              filteredCattle.map(({ animal: a, vac, breeding }, cardIdx) => {
                const calf = isCalfOn(a, refDate);
                const activeSchs = (a.schedules || []).filter((s) => s.reminderEnabled !== false);
                const sortedSch = [...(activeSchs.length ? activeSchs : a.schedules || [])].sort((x, y) =>
                  x.nextDueDate.localeCompare(y.nextDueDate)
                );
                const nextSch = sortedSch[0];
                const linkedMed = nextSch?.medicineId
                  ? data.medicines.find((m) => m.id === nextSch.medicineId)
                  : undefined;

                const statusColor =
                  vac.status === 'overdue'
                    ? 'var(--clay)'
                    : vac.status === 'due'
                      ? 'var(--gold-deep)'
                      : 'var(--emerald)';
                const statusBg =
                  vac.status === 'overdue'
                    ? 'var(--clay-wash)'
                    : vac.status === 'due'
                      ? 'var(--gold-wash)'
                      : 'var(--emerald-wash)';

                return (
                  <div
                    key={a.id}
                    data-tour={cardIdx === 0 ? 'herd-first-card' : undefined}
                    className="s-card p-4 space-y-3"
                    style={{
                      borderLeft:
                        vac.status !== 'clear'
                          ? `3.5px solid ${statusColor}`
                          : breeding.active
                            ? '3.5px solid var(--emerald)'
                            : undefined,
                      contentVisibility: 'auto',
                      containIntrinsicSize: '0 162px'
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[15px] font-semibold text-[var(--ink)]">{a.name}</span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                          >
                            {a.tag}
                          </span>
                          {calf && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                            >
                              Calf
                            </span>
                          )}
                          {breeding.active && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1"
                              style={{
                                background:
                                  breeding.effectiveStatus === 'near_calving'
                                    ? 'var(--clay-wash)'
                                    : breeding.effectiveStatus === 'waiting_pd'
                                      ? 'var(--gold-wash)'
                                      : 'var(--emerald-wash)',
                                color:
                                  breeding.effectiveStatus === 'near_calving'
                                    ? 'var(--clay)'
                                    : breeding.effectiveStatus === 'waiting_pd'
                                      ? 'var(--gold-deep)'
                                      : 'var(--emerald)'
                              }}
                            >
                              <HeartPulse className="w-3 h-3" />
                              {breeding.badgeLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--ink-soft)] mt-0.5">
                          {a.breed}
                          {a.motherTag ? ` · Mother: ${a.motherTag}` : ''}
                          {!calf && a.dailyYieldL > 0 ? ` · ${a.dailyYieldL} L/day` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
                          style={{ background: statusBg, color: statusColor }}
                        >
                          {vac.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditAnimalModal(a)}
                          className="w-7 h-7 rounded-full flex items-center justify-center press"
                          style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                          aria-label={`Edit ${a.name}`}
                          title="Edit or delete animal"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Next Schedule Inset Row */}
                    <div
                      className="rounded-[12px] px-3 py-2.5 flex items-center justify-between gap-2"
                      style={{ background: 'var(--canvas)' }}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--ink)] flex items-center gap-1.5">
                          <span>
                            Next {nextSch?.protocol || a.nextVaccineName} ·{' '}
                            {formatDateShort(nextSch?.nextDueDate || a.nextVaccineDue)}
                          </span>
                          {nextSch?.reminderEnabled === false && (
                            <BellOff className="w-3.5 h-3.5 text-[var(--ink-faint)] shrink-0" />
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--ink-soft)] truncate mt-0.5">
                          {linkedMed
                            ? `${linkedMed.name} (${calf ? linkedMed.calfDose : linkedMed.adultDose})`
                            : `Every ${calf ? nextSch?.calfIntervalMonths ?? 1 : nextSch?.adultIntervalMonths ?? 3} month(s)`}
                        </div>
                      </div>
                    </div>

                    {/* Direct 36px Action Buttons */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openQuickLog(a)}
                        className="flex-1 h-9 rounded-[10px] text-[13px] font-semibold press"
                        style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                      >
                        {calf ? 'Quick Log / Remind' : 'Quick Log · AI'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onLogVaccine(a.id, nextSch?.protocol || a.nextVaccineName)}
                        className="h-9 px-4 rounded-[10px] text-[13px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 press"
                        style={{ background: 'var(--emerald)' }}
                      >
                        <Check className="w-4 h-4" strokeWidth={2.4} />
                        Done
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: 16 VET MEDICINES                                       */}
      {/* ================================================================= */}
      {subTab === 'medicines' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
              <input
                type="text"
                value={medSearch}
                onChange={(e) => setMedSearch(e.target.value)}
                placeholder="Search medicine or symptom..."
                className="w-full h-10 pl-10 pr-3.5 rounded-full text-[14px] outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />
            </div>
            <button
              onClick={openAddMedicine}
              className="h-10 px-3.5 rounded-full text-[13px] font-semibold inline-flex items-center gap-1 shrink-0 press"
              style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
            <button
              onClick={onOpenSheetSync}
              className="h-10 w-10 rounded-full flex items-center justify-center shrink-0 press"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
              title="Sync Medicines from Sheet"
            >
              <FileSpreadsheet className="w-4 h-4" />
            </button>
          </div>

          <div className="s-tint-gold px-3.5 py-2.5 text-[12px] text-[var(--gold-deep)] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Reference kit only — confirm with your local vet before giving injections.</span>
          </div>

          <div className="space-y-2.5">
            {filteredMedicines.map((med) => (
              <div
                key={med.id}
                onClick={() => openEditMedicine(med)}
                className="s-card p-4 space-y-2.5 cursor-pointer press-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[15px] font-semibold text-[var(--ink)]">{med.name}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                      >
                        {formatMedicineForm(med.form)}
                      </span>
                    </div>
                    <div className="text-[13px] font-medium text-[var(--gold-deep)] mt-0.5">
                      {med.cause}
                    </div>
                  </div>
                  <Edit3 className="w-4 h-4 text-[var(--ink-faint)] shrink-0 mt-0.5" />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[12px] px-3 py-2" style={{ background: 'var(--canvas)' }}>
                    <div className="text-[11px] font-semibold uppercase text-[var(--ink-faint)]">Adult Dose</div>
                    <div className="text-[13px] font-semibold text-[var(--ink)] mt-0.5">{med.adultDose}</div>
                  </div>
                  <div className="rounded-[12px] px-3 py-2" style={{ background: 'var(--gold-wash)' }}>
                    <div className="text-[11px] font-semibold uppercase text-[var(--gold-deep)]">Calf Dose</div>
                    <div className="text-[13px] font-semibold text-[var(--ink)] mt-0.5">{med.calfDose}</div>
                  </div>
                </div>

                <div className="text-[12px] text-[var(--ink-soft)] leading-relaxed">
                  <strong className="text-[var(--ink)]">How to use:</strong> {med.usage}
                  {med.notes && <div className="text-[12px] text-[var(--ink-faint)] mt-0.5">{med.notes}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: DEWORMING DOSE CALCULATOR & GUIDE                      */}
      {/* ================================================================= */}
      {subTab === 'deworm' && (
        <div className="space-y-3.5">
          {/* L2 Espresso Dose Calculator Hero */}
          <div data-tour="herd-dose-calc" className="s-hero p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-9 h-9 rounded-full flex items-center justify-center"
                  style={{ background: 'rgba(229,163,43,0.18)', color: '#F8CB6A' }}
                >
                  <Calculator className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FFFDF9]/60">
                    Dose Calculator
                  </div>
                  <div className="text-[14px] font-semibold text-[#FFFDF9]">Body Weight</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min="15"
                  max="800"
                  step="5"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-20 h-10 px-2 rounded-[10px] font-serif-display text-[20px] font-semibold text-center tabular outline-none"
                  style={{ background: 'rgba(255,253,249,0.12)', color: '#FFFDF9', border: '1px solid rgba(255,253,249,0.2)' }}
                />
                <span className="text-[13px] font-semibold text-[#FFFDF9]/70">kg</span>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-white/12 pt-1">
              <div className="pr-3">
                <div className="text-[11px] uppercase text-[#FFFDF9]/60">Oral Liquid (1ml/4kg)</div>
                <div className="font-serif-display text-[26px] font-semibold tabular text-[#7CE0AD]">
                  {oralMl} ml
                </div>
                <div className="text-[12px] text-[#FFFDF9]/60">Fentas / Albomar</div>
              </div>
              <div className="pl-4">
                <div className="text-[11px] uppercase text-[#FFFDF9]/60">SC Injection (1ml/50kg)</div>
                <div className="font-serif-display text-[26px] font-semibold tabular text-[#F8CB6A]">
                  {iverMl} ml
                </div>
                <div className="text-[12px] text-[#FFFDF9]/60">Ivermectin 1%</div>
              </div>
            </div>
          </div>

          {/* Calf vs Adult Switch */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                setDewormGroup('calf');
                setWeightKg('150');
              }}
              className="h-10 rounded-[12px] text-[13px] font-semibold press"
              style={{
                background: dewormGroup === 'calf' ? 'var(--emerald)' : 'var(--porcelain)',
                color: dewormGroup === 'calf' ? '#FFFDF9' : 'var(--ink-soft)',
                border: dewormGroup === 'calf' ? '1px solid var(--emerald)' : '1px solid var(--hairline)'
              }}
            >
              Calf (0–3 Yrs)
            </button>
            <button
              onClick={() => {
                setDewormGroup('adult');
                setWeightKg('350');
              }}
              className="h-10 rounded-[12px] text-[13px] font-semibold press"
              style={{
                background: dewormGroup === 'adult' ? 'var(--ink)' : 'var(--porcelain)',
                color: dewormGroup === 'adult' ? '#FFFDF9' : 'var(--ink-soft)',
                border: dewormGroup === 'adult' ? '1px solid var(--ink)' : '1px solid var(--hairline)'
              }}
            >
              Adult Buffalo / Cow
            </button>
          </div>

          <div className="space-y-2.5">
            {(dewormGroup === 'calf' ? CALF_DEWORM_CARDS : ADULT_DEWORM_CARDS).map((c) => (
              <div key={c.age} className="s-card p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-[var(--ink)]">{c.age}</span>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                  >
                    {c.when}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[13px]">
                  <div className="rounded-[12px] p-2.5" style={{ background: 'var(--canvas)' }}>
                    <span className="text-[11px] font-semibold text-[var(--ink-faint)] block">Medicine</span>
                    <strong className="text-[var(--ink)]">{c.med}</strong>
                  </div>
                  <div className="rounded-[12px] p-2.5" style={{ background: 'var(--emerald-wash)' }}>
                    <span className="text-[11px] font-semibold text-[var(--emerald)] block">Dose</span>
                    <strong className="text-[var(--ink)]">{c.qty}</strong>
                  </div>
                </div>
                <div className="text-[12px] text-[var(--ink-soft)]">{c.tip}</div>
              </div>
            ))}
          </div>

          <div className="s-tint-clay p-4 space-y-1.5 text-[13px] text-[var(--ink)]">
            <div className="text-[13px] font-semibold text-[var(--clay)]">3 Golden Deworming Rules</div>
            <div>1. Always dose early morning on an empty stomach.</div>
            <div>2. Estimate body weight carefully using the calculator above.</div>
            <div>3. Never use Albomar in the first 3 months of pregnancy (use Fentas).</div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 4: LIVE PREGNANCY, AI & CALVING DELIVERY WATCH            */}
      {/* ================================================================= */}
      {subTab === 'calving' && (
        <div className="space-y-3.5">
          {/* Live Calving Hero Strip */}
          <div className="s-hero p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FFFDF9]/60">
                  Semen / AI &amp; Delivery Watch
                </div>
                <div className="font-serif-display text-[21px] font-semibold text-[#FFFDF9] mt-0.5">
                  {activeCalvingList.length > 0
                    ? `${herdCounts.confirmedPregnant} Pregnant · ${herdCounts.waitingPd} PD Pending`
                    : 'No Active Pregnancies Yet'}
                </div>
                <div className="text-[12px] text-[#FFFDF9]/72 mt-0.5">
                  Buffalo auto-schedules +10 months · Cow +9 months from AI date
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPickAiAnimalOpen(true)}
                className="h-9 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 press"
                style={{ background: '#E5A32B', color: '#18241C' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Log AI
              </button>
            </div>
          </div>

          {/* Live Delivery Watch Cards */}
          {activeCalvingList.length === 0 ? (
            <div className="s-card p-5 text-center space-y-2.5">
              <div className="text-[14px] font-semibold text-[var(--ink)]">
                Track Semen / AI &amp; Expected Delivery Dates
              </div>
              <p className="text-[12.5px] text-[var(--ink-soft)] leading-relaxed">
                Log when a buffalo or cow receives Semen / AI. Once PD check passes, MS Farms tracks the 10-month
                (buffalo) or 9-month (cow) delivery countdown automatically.
              </p>
              <button
                type="button"
                onClick={() => setPickAiAnimalOpen(true)}
                className="h-10 px-4 rounded-[11px] text-[13px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 press"
                style={{ background: 'var(--emerald)' }}
              >
                <Sparkles className="w-4 h-4" />
                Log First Semen / AI
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeCalvingList.map(({ animal: a, breeding }) => {
                const b = a.breeding!;
                const stageIdx =
                  breeding.effectiveStatus === 'waiting_pd'
                    ? 0
                    : breeding.isPreDeliveryDue
                      ? 2
                      : b.dryOffDoneDate
                        ? 1
                        : breeding.isDryOffDue
                          ? 1
                          : 0.5;
                const isUrgentTone =
                  breeding.alertStage === 'pre_delivery' ||
                  (breeding.alertStage === 'dry_off' && (breeding.daysToDryOff ?? 1) <= 0);
                const vetMsg = [
                  `*${data.settings.farmName || 'MS Farms'} — Vet / Calving Update*`,
                  `Animal: *${a.name} (${a.tag})* · ${a.type} (${a.breed})`,
                  `Semen / AI Date: ${formatDateShort(b.aiDate)}`,
                  `Status: ${breeding.badgeLabel}`,
                  breeding.dryOffDate ? `7m Dry-Off Date: ${formatDateShort(breeding.dryOffDate)}${b.dryOffDoneDate ? ' (Done ✓)' : ''}` : null,
                  `Expected Calving: ${formatDateShort(b.expectedCalvingDate)}`
                ]
                  .filter(Boolean)
                  .join('\n');

                return (
                  <div
                    key={a.id}
                    className="s-card p-4 space-y-3"
                    style={{
                      borderLeft: `3.5px solid ${
                        isUrgentTone
                          ? 'var(--clay)'
                          : breeding.isUrgentAlert
                            ? 'var(--gold)'
                            : 'var(--emerald)'
                      }`
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[15px] font-semibold text-[var(--ink)]">{a.name}</span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                          >
                            {a.tag}
                          </span>
                          <span className="text-[11px] text-[var(--ink-faint)]">{a.type}</span>
                        </div>
                        <div className="text-[12px] text-[var(--ink-soft)] mt-0.5">
                          AI: <strong>{formatDateShort(b.aiDate)}</strong> · Due:{' '}
                          <strong className="text-[var(--emerald)]">{formatDateShort(b.expectedCalvingDate)}</strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
                          style={{
                            background: isUrgentTone
                              ? 'var(--clay-wash)'
                              : breeding.isUrgentAlert
                                ? 'var(--gold-wash)'
                                : 'var(--emerald-wash)',
                            color: isUrgentTone
                              ? 'var(--clay)'
                              : breeding.isUrgentAlert
                                ? 'var(--gold-deep)'
                                : 'var(--emerald)'
                          }}
                        >
                          {breeding.badgeLabel}
                        </span>
                        <a
                          href={buildWhatsAppUrl('', vetMsg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-7 h-7 rounded-full flex items-center justify-center press"
                          style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                          title="Share calving details on WhatsApp"
                          aria-label={`Share ${a.name} calving details`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>

                    {/* 4-Milestone Dairy Lifecycle Bar: PD (60d) -> Dry-Off (7m) -> Pre-Del (-10d) -> Calving */}
                    <div className="grid grid-cols-4 gap-1.5 text-[10px] font-semibold">
                      {[
                        { lbl: '1. PD 60d', done: breeding.effectiveStatus !== 'waiting_pd', active: breeding.effectiveStatus === 'waiting_pd' },
                        { lbl: '2. Dry 7m', done: Boolean(b.dryOffDoneDate) || breeding.isPreDeliveryDue, active: breeding.isDryOffDue },
                        { lbl: '3. -10d Prep', done: false, active: breeding.isPreDeliveryDue },
                        { lbl: '4. Delivery', done: false, active: false }
                      ].map((step) => (
                        <div key={step.lbl} className="space-y-1">
                          <div
                            className="h-1.5 rounded-full"
                            style={{
                              background: step.done
                                ? 'var(--emerald)'
                                : step.active
                                  ? step.lbl.includes('-10d')
                                    ? 'var(--clay)'
                                    : 'var(--gold)'
                                  : 'var(--canvas-deep)'
                            }}
                          />
                          <div
                            className="truncate"
                            style={{ color: step.done || step.active ? 'var(--ink)' : 'var(--ink-faint)' }}
                          >
                            {step.lbl}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Contextual Alert Callout Banner (7m Dry-Off OR 10-Day Pre-Delivery!) */}
                    {breeding.isDryOffDue && (
                      <div className="s-tint-gold px-3 py-2 text-[12px] text-[var(--gold-deep)] font-medium">
                        <strong>Stop Milking Reminder (7 Months):</strong> Gradually dry off by{' '}
                        <strong>{formatDateShort(breeding.dryOffDate!)}</strong> so mother rebuilds strength &amp;
                        colostrum.
                      </div>
                    )}
                    {breeding.isPreDeliveryDue && (
                      <div className="s-tint-clay px-3 py-2 text-[12px] text-[var(--clay)] font-medium">
                        <strong>10-Day Pre-Delivery Watch:</strong> Keep Oral Calcium Gel, Exapar, lukewarm water &amp;
                        clean dry bedding ready.
                      </div>
                    )}
                    {!breeding.isDryOffDue && !breeding.isPreDeliveryDue && b.notes && (
                      <div
                        className="text-[11.5px] px-3 py-1.5 rounded-[10px] text-[var(--ink-soft)]"
                        style={{ background: 'var(--canvas)' }}
                      >
                        {b.notes}
                      </div>
                    )}

                    {/* Contextual 1-Tap Actions */}
                    {breeding.effectiveStatus === 'waiting_pd' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBreeding(
                              a.id,
                              { ...b, pdStatus: 'pregnant' },
                              `PD Passed! ${a.name} added to Delivery Watch`
                            )
                          }
                          className="h-9 rounded-[10px] text-[12.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1 press"
                          style={{ background: 'var(--emerald)' }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          PD Passed (Pregnant)
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickLog(a, 'ai')}
                          className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                          style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                        >
                          Repeat / Edit AI
                        </button>
                      </div>
                    ) : breeding.isDryOffDue ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBreeding(
                              a.id,
                              { ...b, dryOffDoneDate: refDate },
                              `Marked Dry ✓ ${a.name} milking stopped for delivery rest`,
                              { setZeroYield: true }
                            )
                          }
                          className="h-9 rounded-[10px] text-[12.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1 press"
                          style={{ background: 'var(--gold-deep)' }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          Mark Dry (Stop Milk)
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickLog(a, 'ai')}
                          className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                          style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                        >
                          Edit AI / Date
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateBreeding(
                              a.id,
                              { ...b, pdStatus: 'delivered', deliveredDate: refDate },
                              `${a.name} delivered! Add the newborn calf now`
                            );
                            openAddAnimalModal('Calf', {
                              motherTag: `${a.name} (${a.tag})`,
                              birthDate: refDate,
                              nextDue: addDaysISO(refDate, 14)
                            });
                          }}
                          className="h-9 rounded-[10px] text-[12.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                          style={{ background: stageIdx >= 2 ? 'var(--clay)' : 'var(--emerald)' }}
                        >
                          <Baby className="w-3.5 h-3.5" />
                          Delivered · + Calf
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickLog(a, 'ai')}
                          className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                          style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                        >
                          Edit AI / Date
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Collapsible Complete Care Guide (2-Pill: Mother Pregnancy->Delivery | Newborn Calf Day 1->1 Yr) */}
          <div className="s-card overflow-hidden">
            <button
              type="button"
              onClick={() => setCareGuideOpen((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
            >
              <div>
                <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                  Mother &amp; Calf Care Guide (Pregnancy → 1 Year)
                </div>
                <div className="text-[11.5px] text-[var(--ink-soft)]">
                  7m dry-off, 10d pre/post delivery care &amp; newborn calf routine
                </div>
              </div>
              <ChevronDown
                className="w-4 h-4 text-[var(--ink-soft)] shrink-0 transition-transform duration-200"
                style={{ transform: careGuideOpen || activeCalvingList.length === 0 ? 'rotate(180deg)' : 'rotate(0deg)' }}
              />
            </button>

            {(careGuideOpen || activeCalvingList.length === 0) && (
              <div className="px-4 pb-4 space-y-3 border-t border-[var(--hairline)] pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCareGuideTab('mother')}
                    className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                    style={{
                      background: careGuideTab === 'mother' ? 'var(--emerald)' : 'var(--canvas)',
                      color: careGuideTab === 'mother' ? '#FFFDF9' : 'var(--ink-soft)',
                      border: careGuideTab === 'mother' ? '1px solid var(--emerald)' : '1px solid var(--hairline)'
                    }}
                  >
                    Mother (Preg → Delivery)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCareGuideTab('calf')}
                    className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                    style={{
                      background: careGuideTab === 'calf' ? 'var(--ink)' : 'var(--canvas)',
                      color: careGuideTab === 'calf' ? '#FFFDF9' : 'var(--ink-soft)',
                      border: careGuideTab === 'calf' ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                    }}
                  >
                    Calf (Day 1 → 1 Year)
                  </button>
                </div>

                <div className="space-y-2.5">
                  {(careGuideTab === 'mother' ? MOTHER_CARE_STEPS : CALF_CARE_STEPS).map((st, idx) => (
                    <div key={st.stage} className="flex gap-3 items-start">
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-semibold shrink-0 mt-0.5"
                        style={{
                          background: careGuideTab === 'mother' ? 'var(--emerald-wash)' : 'var(--gold-wash)',
                          color: careGuideTab === 'mother' ? 'var(--emerald)' : 'var(--gold-deep)'
                        }}
                      >
                        {idx + 1}
                      </span>
                      <div className="space-y-0.5">
                        <div className="text-[13px] font-semibold text-[var(--ink)]">{st.stage}</div>
                        <p className="text-[12px] text-[var(--ink-soft)] leading-relaxed">{st.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PORTAL MODAL 1: UNIFIED QUICK LOG (DEWORM / VACCINE / SEMEN AI)   */}
      {/* ================================================================= */}
      <ModalSheet
        open={Boolean(rescheduleAnimal)}
        onClose={() => setRescheduleAnimalId(null)}
        title="Quick Health & AI Log"
        subtitle={
          rescheduleAnimal
            ? `${rescheduleAnimal.tag} · ${rescheduleAnimal.name} (${
                isCalfOn(rescheduleAnimal, refDate) ? 'Calf' : rescheduleAnimal.type
              })`
            : ''
        }
        footer={
          rescheduleAnimal &&
          (quickLogTab === 'ai' ? (
            <div className="space-y-2">
              <button
                type="submit"
                form="breeding-ai-form"
                className="w-full h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--emerald)' }}
              >
                <HeartPulse className="w-4 h-4" />
                {aiPdConfirmed ? 'Save Pregnant → Delivery Watch' : 'Save Semen / AI Record'}
              </button>
              {rescheduleAnimal.breeding && rescheduleAnimal.breeding.pdStatus !== 'delivered' && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateBreeding(rescheduleAnimal.id, null, `Cleared AI / Pregnancy for ${rescheduleAnimal.name}`);
                    setRescheduleAnimalId(null);
                  }}
                  className="w-full h-9 rounded-[10px] text-[12.5px] font-semibold press"
                  style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                >
                  Clear / Reset AI Record
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const existingSch = (rescheduleAnimal.schedules || []).find(
                    (s) => s.protocol.toLowerCase() === resProtocol.toLowerCase()
                  );
                  const protoDef = PROTOCOL_DEFAULTS.find(
                    (p) => p.protocol.toLowerCase() === resProtocol.toLowerCase()
                  );
                  const isCalf = isCalfOn(rescheduleAnimal, resDoneDate);
                  const fallbackAdult = existingSch?.adultIntervalMonths ?? protoDef?.adultIntervalMonths ?? 3;
                  const fallbackCalf = existingSch?.calfIntervalMonths ?? protoDef?.calfIntervalMonths ?? 1;
                  onLogBatchSchedule({
                    animalIds: [rescheduleAnimal.id],
                    protocol: resProtocol,
                    doneDate: resDoneDate,
                    adultIntervalMonths: isCalf ? fallbackAdult : resIntervalM,
                    calfIntervalMonths: isCalf ? resIntervalM : fallbackCalf,
                    medicineId: resMedId || undefined,
                    reminderEnabled: resReminderOn
                  });
                  setRescheduleAnimalId(null);
                }}
                className="w-full h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--emerald)' }}
              >
                <Check className="w-4 h-4" />
                Save Done → Next {formatDateShort(addMonthsISO(resDoneDate, resIntervalM))}
              </button>
              <button
                type="submit"
                form="reschedule-form"
                className="w-full h-10 rounded-[12px] text-[13.5px] font-semibold press"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
              >
                Update Reminder Date Only
              </button>
            </div>
          ))
        }
      >
        {rescheduleAnimal && (
          <div className="space-y-4">
            {/* 3 Crystal-Clear Quick Log Mode Pills (Semen/AI hidden for Calves) */}
            <div
              className={`grid gap-2 ${isCalfOn(rescheduleAnimal, refDate) ? 'grid-cols-2' : 'grid-cols-3'}`}
            >
              {(
                [
                  { id: 'deworm', label: 'Deworming' },
                  { id: 'vaccine', label: 'Vaccination' },
                  ...(!isCalfOn(rescheduleAnimal, refDate) ? [{ id: 'ai' as const, label: 'Semen / AI' }] : [])
                ] as Array<{ id: 'deworm' | 'vaccine' | 'ai'; label: string }>
              ).map((tabOpt) => {
                const on = quickLogTab === tabOpt.id;
                return (
                  <button
                    key={tabOpt.id}
                    type="button"
                    onClick={() => {
                      setQuickLogTab(tabOpt.id);
                      if (tabOpt.id === 'deworm') switchRescheduleProtocol(rescheduleAnimal, 'Deworming');
                      if (tabOpt.id === 'vaccine') {
                        const existingVac = (rescheduleAnimal.schedules || []).find(
                          (s) => !/deworm/i.test(s.protocol)
                        );
                        switchRescheduleProtocol(rescheduleAnimal, existingVac?.protocol || 'FMD Booster');
                      }
                    }}
                    className="h-10 rounded-[12px] text-[13px] font-semibold press"
                    style={{
                      background: on ? 'var(--ink)' : 'var(--porcelain)',
                      color: on ? '#FFFDF9' : 'var(--ink-soft)',
                      border: on ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                    }}
                  >
                    {tabOpt.label}
                  </button>
                );
              })}
            </div>

            {quickLogTab === 'ai' ? (
              <form id="breeding-ai-form" onSubmit={handleSaveBreeding} className="space-y-3.5">
                <div className="s-tint-emerald p-3.5 text-[12.5px] leading-relaxed text-[var(--ink)]">
                  <strong className="text-[var(--emerald)]">
                    {rescheduleAnimal.type === 'Cow' ? '9-Month Cow' : '10-Month Buffalo'} Delivery Watch:
                  </strong>{' '}
                  Log the Semen / AI date. When pregnancy is confirmed (PD check), expected calving date is tracked
                  automatically in the <strong>Calving</strong> tab.
                </div>

                <div>
                  <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Semen / AI Date Done
                  </label>
                  <input
                    type="date"
                    required
                    value={aiDate}
                    onChange={(e) => {
                      const nextAi = e.target.value;
                      setAiDate(nextAi);
                      if (nextAi) setAiExpectedDate(getExpectedCalvingDate(nextAi, rescheduleAnimal.type));
                    }}
                    className="ms-input"
                  />
                </div>

                {/* PD Confirmed Toggle */}
                <label className="s-card p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                      Pregnancy Confirmed (PD Passed)?
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-soft)]">
                      {aiPdConfirmed
                        ? `Added to Calving Watch · Due ${formatDateShort(aiExpectedDate)}`
                        : `We'll remind you for 60-day PD check on ${formatDateShort(addMonthsISO(aiDate, 2))}`}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={aiPdConfirmed}
                    onChange={(e) => setAiPdConfirmed(e.target.checked)}
                    className="w-5 h-5 accent-[#1F7A52] shrink-0"
                  />
                </label>

                <div>
                  <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Expected Delivery Date (+{getGestationMonths(rescheduleAnimal.type)} months)
                  </label>
                  <input
                    type="date"
                    required
                    value={aiExpectedDate}
                    onChange={(e) => setAiExpectedDate(e.target.value)}
                    className="ms-input font-semibold"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Notes (Optional — Bull ID / Vet Name)
                  </label>
                  <input
                    type="text"
                    maxLength={280}
                    value={aiNotes}
                    onChange={(e) => setAiNotes(e.target.value)}
                    placeholder="e.g. Murrah Bull #44 · Dr. Rao"
                    className="ms-input"
                  />
                </div>
              </form>
            ) : (
              <form id="reschedule-form" onSubmit={handleSaveReschedule} className="space-y-4">
                {quickLogTab === 'vaccine' && (
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)] block mb-2">
                      Vaccine Type
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {PROTOCOL_DEFAULTS.filter((p) => !/deworm/i.test(p.protocol)).map((p) => {
                        const active = resProtocol === p.protocol;
                        return (
                          <button
                            type="button"
                            key={p.protocol}
                            onClick={() => switchRescheduleProtocol(rescheduleAnimal, p.protocol)}
                            className="h-9 px-3.5 rounded-full text-[13px] font-semibold press"
                            style={{
                              background: active ? 'var(--ink)' : 'var(--porcelain)',
                              color: active ? 'var(--porcelain)' : 'var(--ink-soft)',
                              border: active ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                            }}
                          >
                            {p.protocol}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Date Done</label>
                    <input
                      type="date"
                      required
                      value={resDoneDate}
                      onChange={(e) => {
                        const d = e.target.value;
                        setResDoneDate(d);
                        if (d) setResNextDate(addMonthsISO(d, resIntervalM));
                      }}
                      className="ms-input"
                    />
                  </div>
                  <div>
                    <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Next Due</label>
                    <input
                      type="date"
                      required
                      value={resNextDate}
                      onChange={(e) => setResNextDate(e.target.value)}
                      className="ms-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)] block mb-2">
                    Schedule Interval
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[
                      { m: 1, lbl: '1m', sub: '30d' },
                      { m: 2, lbl: '2m', sub: '60d' },
                      { m: 3, lbl: '3m', sub: '90d' },
                      { m: 4, lbl: '4m', sub: '120d' },
                      { m: 6, lbl: '6m', sub: '180d' }
                    ].map((opt) => {
                      const active = resIntervalM === opt.m;
                      return (
                        <button
                          type="button"
                          key={opt.m}
                          onClick={() => {
                            setResIntervalM(opt.m);
                            setResNextDate(addMonthsISO(resDoneDate, opt.m));
                          }}
                          className="py-2 rounded-[11px] text-center press"
                          style={{
                            background: active ? 'var(--emerald)' : 'var(--porcelain)',
                            color: active ? '#FFFDF9' : 'var(--ink)',
                            border: active ? '1px solid var(--emerald)' : '1px solid var(--hairline)'
                          }}
                        >
                          <div className="text-[13px] font-bold leading-tight">{opt.lbl}</div>
                          <div className="text-[10px] opacity-75">{opt.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Per-Animal Reminder On / Off */}
                <label className="s-card px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer">
                  <div className="flex items-center gap-2">
                    {resReminderOn ? (
                      <Bell className="w-4 h-4 text-[var(--emerald)]" />
                    ) : (
                      <BellOff className="w-4 h-4 text-[var(--ink-faint)]" />
                    )}
                    <span className="text-[13px] font-semibold text-[var(--ink)]">
                      Reminder Alert ({resReminderOn ? 'On' : 'Off'})
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={resReminderOn}
                    onChange={(e) => setResReminderOn(e.target.checked)}
                    className="w-4 h-4 accent-[#1F7A52]"
                  />
                </label>

                <div>
                  <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Medicine &amp; Dose
                  </label>
                  <select
                    value={resMedId}
                    onChange={(e) => setResMedId(e.target.value)}
                    className="ms-input"
                  >
                    <option value="">Optional: Select from Medicine Kit</option>
                    {data.medicines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatMedicineForm(m.form)})
                      </option>
                    ))}
                  </select>

                  {/* Pregnancy-Safe Deworming Guardrail */}
                  {getBreedingSummary(rescheduleAnimal, refDate).active && resMedId === 'med-deworm' && (
                    <div className="mt-2 s-tint-clay px-3 py-2 text-[12px] flex items-start gap-2 text-[var(--clay)]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        <strong>Pregnancy Safety:</strong> Avoid Albomar (Albendazole) during early pregnancy — switch
                        to <strong>Fentas (Fenbendazole)</strong>.
                      </span>
                    </div>
                  )}

                  {resMed && (
                    <div className="mt-2 s-tint-gold px-3.5 py-2.5 text-[13px] flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--gold-deep)]">
                        <Pill className="w-4 h-4" />
                        {isCalfOn(rescheduleAnimal, refDate) ? 'Calf Dose' : 'Adult Dose'}
                      </span>
                      <strong className="text-[var(--ink)]">
                        {isCalfOn(rescheduleAnimal, refDate) ? resMed.calfDose : resMed.adultDose}
                      </strong>
                    </div>
                  )}
                </div>
              </form>
            )}
          </div>
        )}
      </ModalSheet>

      {/* Quick Adult Animal Picker when tapping "+ Log AI" from Calving Tab */}
      <ModalSheet
        open={pickAiAnimalOpen}
        onClose={() => setPickAiAnimalOpen(false)}
        title="Select Buffalo / Cow for Semen / AI"
        subtitle="Pick an adult animal to log AI date & 10-month / 9-month delivery watch"
      >
        <div className="space-y-2">
          {adultAnimals.length === 0 ? (
            <div className="s-card p-5 text-center text-[13px] text-[var(--ink-soft)]">
              Add an adult Buffalo or Cow first.
            </div>
          ) : (
            adultAnimals.map((a) => {
              const b = getBreedingSummary(a, refDate);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setPickAiAnimalOpen(false);
                    openQuickLog(a, 'ai');
                  }}
                  className="w-full s-card p-3.5 flex items-center justify-between gap-2 text-left press-card"
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[var(--ink)] truncate">
                      {a.name} <span className="text-[12px] text-[var(--ink-faint)]">({a.tag})</span>
                    </div>
                    <div className="text-[12px] text-[var(--ink-soft)]">
                      {a.type} · {a.breed}
                    </div>
                  </div>
                  <span
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0"
                    style={{
                      background: b.active ? 'var(--emerald-wash)' : 'var(--canvas-deep)',
                      color: b.active ? 'var(--emerald)' : 'var(--ink)'
                    }}
                  >
                    {b.active ? b.badgeLabel : 'Log AI →'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </ModalSheet>

      {/* ================================================================= */}
      {/* PORTAL MODAL 2: BATCH PROTOCOL LOG                                */}
      {/* ================================================================= */}
      <ModalSheet
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        title="Batch Deworming / Vaccination"
        subtitle="Mothers schedule +3m · Calves (<2 yrs) schedule +1m"
        footer={
          <button
            type="submit"
            form="batch-log-form"
            disabled={selectedIds.length === 0}
            className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] disabled:opacity-40 press"
            style={{ background: 'var(--emerald)' }}
          >
            Save {batchProtocol} ({selectedIds.length} Selected)
          </button>
        }
      >
        <form id="batch-log-form" onSubmit={handleSaveBatch} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {PROTOCOL_DEFAULTS.map((p) => {
              const on = batchProtocol === p.protocol;
              return (
                <button
                  type="button"
                  key={p.protocol}
                  onClick={() => {
                    setBatchProtocol(p.protocol);
                    setBatchAdultM(String(p.adultIntervalMonths));
                    setBatchCalfM(String(p.calfIntervalMonths));
                    if (/deworm/i.test(p.protocol)) {
                      setBatchMedId('med-fentas');
                    } else {
                      setBatchMedId('');
                    }
                  }}
                  className="h-9 px-3.5 rounded-full text-[13px] font-semibold press"
                  style={{
                    background: on ? 'var(--ink)' : 'var(--porcelain)',
                    color: on ? 'var(--porcelain)' : 'var(--ink-soft)',
                    border: on ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                  }}
                >
                  {p.protocol}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Date Done
              </label>
              <input
                type="date"
                required
                value={batchDoneDate}
                onChange={(e) => setBatchDoneDate(e.target.value)}
                className="ms-input"
              />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Medicine Used
              </label>
              <select
                value={batchMedId}
                onChange={(e) => setBatchMedId(e.target.value)}
                className="ms-input"
              >
                <option value="">Optional</option>
                {data.medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {batchMed && (
            <div className="s-tint-gold px-3.5 py-2.5 text-[12px] flex items-center justify-between gap-2">
              <span>Adult: <strong>{batchMed.adultDose}</strong></span>
              <span>Calf: <strong>{batchMed.calfDose}</strong></span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="s-card p-3 block">
              <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Mother Cycle (mo)</div>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="24"
                value={batchAdultM}
                onChange={(e) => setBatchAdultM(e.target.value)}
                className="w-full font-serif-display text-[22px] font-semibold bg-transparent outline-none tabular mt-1"
              />
            </label>
            <label className="s-card p-3 block">
              <div className="text-[11px] font-semibold text-[var(--gold-deep)]">Calf Cycle (mo)</div>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="24"
                value={batchCalfM}
                onChange={(e) => setBatchCalfM(e.target.value)}
                className="w-full font-serif-display text-[22px] font-semibold bg-transparent outline-none tabular mt-1"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[var(--ink)]">
                Select Animals ({selectedIds.length})
              </span>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-[12px] font-semibold text-[var(--clay)] underline"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(data.herd.filter((a) => isCalfOn(a, batchDoneDate)).map((a) => a.id))
                }
                className="h-9 px-3 rounded-full text-[12px] font-semibold press"
                style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
              >
                All Calves
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(data.herd.filter((a) => !isCalfOn(a, batchDoneDate)).map((a) => a.id))
                }
                className="h-9 px-3 rounded-full text-[12px] font-semibold press"
                style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
              >
                All Mothers
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(data.herd.map((a) => a.id))}
                className="h-9 px-3 rounded-full text-[12px] font-semibold press"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                All ({data.herd.length})
              </button>
            </div>

            <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1.5 p-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--porcelain)]">
              {data.herd.map((a) => {
                const selected = selectedIds.includes(a.id);
                const calf = isCalfOn(a, batchDoneDate);
                return (
                  <button
                    type="button"
                    key={a.id}
                    onClick={() =>
                      setSelectedIds((prev) =>
                        prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id]
                      )
                    }
                    className="h-8 px-2.5 rounded-[10px] text-[12px] font-semibold transition-colors"
                    style={{
                      background: selected ? 'var(--emerald)' : 'var(--canvas)',
                      color: selected ? '#FFFDF9' : 'var(--ink)',
                      border: selected ? '1px solid var(--emerald)' : '1px solid var(--hairline)'
                    }}
                  >
                    {a.tag} {a.name} {calf ? '(Calf)' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="s-tint-emerald p-3.5 space-y-1 text-[13px]">
              <div className="font-semibold text-[var(--emerald)]">Next Reminders Calculated:</div>
              {batchPreview.mothersCount > 0 && (
                <div>
                  • <strong>{batchPreview.mothersCount} Mother(s)</strong> (+{batchPreview.aM}m) →{' '}
                  <strong>{formatDateShort(batchPreview.motherNext)}</strong>
                </div>
              )}
              {batchPreview.calvesCount > 0 && (
                <div>
                  • <strong>{batchPreview.calvesCount} Calf(s)</strong> (+{batchPreview.cM}m) →{' '}
                  <strong>{formatDateShort(batchPreview.calfNext)}</strong>
                </div>
              )}
            </div>
          )}
        </form>
      </ModalSheet>

      {/* ================================================================= */}
      {/* PORTAL MODAL 3: ADD / EDIT / DELETE CATTLE OR CALF                */}
      {/* ================================================================= */}
      <ModalSheet
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setEditingAnimalId(null);
          setConfirmDeleteAnimal(false);
        }}
        title={editingAnimalId ? `Edit ${name || 'Animal'}` : `Add ${type === 'Calf' ? 'Calf' : 'Cattle'}`}
        subtitle={editingAnimalId ? 'Update animal profile or remove from herd' : 'Deworming reminder is set automatically'}
        headerRight={
          editingAnimalId ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteAnimal((v) => !v)}
              className="w-9 h-9 rounded-full flex items-center justify-center press"
              style={{
                background: confirmDeleteAnimal ? 'var(--clay)' : 'var(--clay-wash)',
                color: confirmDeleteAnimal ? '#FFFDF9' : 'var(--clay)'
              }}
              aria-label="Delete animal"
              title="Remove animal from herd"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : null
        }
        footer={
          <button
            type="submit"
            form="add-animal-form"
            className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
            style={{ background: 'var(--emerald)' }}
          >
            {editingAnimalId ? 'Save Changes' : 'Save to Herd'}
          </button>
        }
      >
        <form id="add-animal-form" onSubmit={handleSaveAnimal} className="space-y-3.5">
          {editingAnimalId && confirmDeleteAnimal && (
            <div
              className="rounded-[12px] p-3.5 space-y-2.5 anim-in"
              style={{ background: 'var(--clay-wash)', border: '1px solid rgba(180,68,46,0.25)' }}
            >
              <div className="text-[12.5px] font-semibold text-[var(--clay)]">
                Remove {name} ({tag}) from your herd? You can restore it with 1-tap Undo.
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAnimal(editingAnimalId);
                    setAddOpen(false);
                    setEditingAnimalId(null);
                    setConfirmDeleteAnimal(false);
                  }}
                  className="h-9 rounded-[10px] text-[12.5px] font-semibold text-[#FFFDF9] press"
                  style={{ background: 'var(--clay)' }}
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAnimal(false)}
                  className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                  style={{ background: 'var(--porcelain)', color: 'var(--ink)' }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {(['Buffalo', 'Cow', 'Calf'] as AnimalType[]).map((t) => {
              const on = type === t;
              return (
                <button
                  type="button"
                  key={t}
                  onClick={() => {
                    setType(t);
                    if (!editingAnimalId) {
                      setNextDue(addMonthsISO(refDate, t === 'Calf' ? 1 : 3));
                      setBreed(t === 'Calf' ? 'Buffalo Calf' : t === 'Cow' ? 'Gir / Cross' : 'Murrah');
                      setDailyYieldL(t === 'Calf' ? '0' : '6.0');
                    }
                  }}
                  className="h-10 rounded-[12px] text-[13px] font-semibold press"
                  style={{
                    background: on ? 'var(--ink)' : 'var(--porcelain)',
                    color: on ? 'var(--porcelain)' : 'var(--ink-soft)',
                    border: on ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                  }}
                >
                  {t}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Tag ID</label>
              <input value={tag} onChange={(e) => setTag(e.target.value)} className="ms-input" />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ganga"
                className="ms-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Breed</label>
              <input value={breed} onChange={(e) => setBreed(e.target.value)} className="ms-input" />
            </div>
            {type === 'Calf' ? (
              <div>
                <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Mother Animal
                </label>
                <input
                  value={motherTag}
                  onChange={(e) => setMotherTag(e.target.value)}
                  placeholder="Ganga (MS-01)"
                  className="ms-input"
                />
              </div>
            ) : (
              <div>
                <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Avg Milk (L/day)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={dailyYieldL}
                  onChange={(e) => setDailyYieldL(e.target.value)}
                  className="ms-input tabular"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Birth Date (Optional)
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="ms-input"
              />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Next Deworm Date
              </label>
              <input
                type="date"
                value={nextDue}
                onChange={(e) => setNextDue(e.target.value)}
                className="ms-input"
              />
            </div>
          </div>
        </form>
      </ModalSheet>

      {/* ================================================================= */}
      {/* PORTAL MODAL 4: ADD / EDIT MEDICINE                               */}
      {/* ================================================================= */}
      <ModalSheet
        open={medModalOpen}
        onClose={() => setMedModalOpen(false)}
        title={editingMedId ? 'Edit Medicine' : 'Add Medicine'}
        subtitle="Saved permanently to your veterinary kit"
        headerRight={
          editingMedId ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Delete this medicine from your kit?')) {
                  onDeleteMedicine(editingMedId);
                  setMedModalOpen(false);
                }
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center press"
              style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
              aria-label="Delete medicine"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : null
        }
        footer={
          <button
            type="submit"
            form="med-form"
            className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
            style={{ background: 'var(--emerald)' }}
          >
            {editingMedId ? 'Save Changes' : 'Add Medicine'}
          </button>
        }
      >
        <form id="med-form" onSubmit={handleSaveMedicine} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Medicine Name *
              </label>
              <input
                required
                value={medName}
                onChange={(e) => setMedName(e.target.value)}
                placeholder="Melonex"
                className="ms-input"
              />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Route / Form
              </label>
              <select
                value={medForm}
                onChange={(e) => setMedForm(e.target.value as MedicineForm)}
                className="ms-input"
              >
                {MEDICINE_FORMS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
              Cause / When to Use *
            </label>
            <input
              required
              value={medCause}
              onChange={(e) => setMedCause(e.target.value)}
              placeholder="Fever, pain & swelling"
              className="ms-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Adult Dose *
              </label>
              <input
                required
                value={medAdultDose}
                onChange={(e) => setMedAdultDose(e.target.value)}
                placeholder="15-20 ml IM"
                className="ms-input"
              />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-[var(--gold-deep)] block mb-1">
                Calf Dose *
              </label>
              <input
                required
                value={medCalfDose}
                onChange={(e) => setMedCalfDose(e.target.value)}
                placeholder="3-5 ml IM"
                className="ms-input"
              />
            </div>
          </div>

          <div>
            <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
              How to Use *
            </label>
            <textarea
              required
              rows={2}
              value={medUsage}
              onChange={(e) => setMedUsage(e.target.value)}
              placeholder="Deep IM injection once daily for 2–3 days"
              className="ms-input resize-none min-h-[76px]"
            />
          </div>

          <div>
            <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
              Notes (Optional)
            </label>
            <input
              value={medNotes}
              onChange={(e) => setMedNotes(e.target.value)}
              placeholder="Precautions or vet note"
              className="ms-input"
            />
          </div>
        </form>
      </ModalSheet>
    </div>
  );
};
