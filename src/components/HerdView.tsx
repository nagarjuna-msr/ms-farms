import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Calculator,
  CalendarClock,
  Check,
  Edit3,
  FileSpreadsheet,
  Pill,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X
} from 'lucide-react';
import {
  PROTOCOL_DEFAULTS,
  type Animal,
  type AnimalSchedule,
  type AnimalType,
  type FarmData,
  type Medicine,
  type MedicineForm
} from '../types';
import { todayISO } from '../data/seed';
import {
  addMonthsISO,
  formatDateShort,
  formatMedicineForm,
  getAnimalVaccineStatus,
  getHerdVaccineSummary,
  isCalfOn
} from '../utils/farmMath';

export type HerdSubTab = 'cattle' | 'medicines' | 'deworm' | 'calving';

interface HerdViewProps {
  data: FarmData;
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
    notes?: string;
  }) => void;
  onRescheduleAnimal: (params: {
    animalId: string;
    protocol: string;
    nextDueDate: string;
    intervalMonths: number;
    medicineId?: string;
  }) => void;
  onAddAnimal: (
    animal: Omit<Animal, 'id' | 'sparkline' | 'vaccinations' | 'schedules'> & {
      schedules?: AnimalSchedule[];
    }
  ) => void;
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
    tip: 'Give first dose at 10–14 days of age, then monthly.'
  },
  {
    age: '6 – 12 Months',
    when: 'Every 1–3 Months',
    med: 'Fentas or Albomar',
    qty: '1 ml per 4 kg (~25 ml)',
    tip: 'Rotate dewormer molecule periodically to avoid resistance.'
  },
  {
    age: '1 – 2 Years',
    when: 'Every 1–3 Months',
    med: 'Fentas · Ivermectin SC',
    qty: 'Oral: 35–50 ml · SC: 3–4 ml',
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

const CALVING_STEPS = [
  {
    stage: '24h Before – 48h After Calving',
    detail: 'Give Oral Calcium Gel (40–50g Ca/dose) + Exapar 100 ml/day for 2–3 days. Provide soft green fodder and clean lukewarm water.'
  },
  {
    stage: 'Day 3 – Day 15',
    detail: 'Start Liquid Calcium 100 ml/day + Brotone Liver Tonic 40–50 ml/day + Mineral Mixture 50g/day.'
  },
  {
    stage: 'Day 15 – Day 45',
    detail: 'Mineral Mixture 100–200g/day (Adult), 50g (Growing Calf), 20–25g (Young Calf). Vitamin AD3EH as vet advised.'
  },
  {
    stage: 'Day 45 – Day 90 (AI Window)',
    detail: 'Watch for heat signs and do AI within 12–18 hours of standing heat. Continue daily mineral mixture without gaps.'
  },
  {
    stage: '60 – 90 Days Post-AI (PD Check)',
    detail: 'Confirm pregnancy (PD) with vet. Avoid Albendazole during the first 3 months of pregnancy — use Fenbendazole only.'
  }
];

export const HerdView: React.FC<HerdViewProps> = ({
  data,
  initialSubTab,
  onSubTabHandled,
  onLogVaccine,
  onLogBatchSchedule,
  onRescheduleAnimal,
  onAddAnimal,
  onAddMedicine,
  onUpdateMedicine,
  onDeleteMedicine,
  onOpenSheetSync
}) => {
  const [subTab, setSubTab] = useState<HerdSubTab>(initialSubTab || 'cattle');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onSubTabHandled?.();
    }
  }, [initialSubTab, onSubTabHandled]);

  // Cattle filters
  const [filter, setFilter] = useState<'all' | 'overdue' | 'due' | 'adult' | 'calf'>('all');

  // Add Animal Modal state
  const [addOpen, setAddOpen] = useState(false);
  const [tag, setTag] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AnimalType>('Buffalo');
  const [breed, setBreed] = useState('Murrah');
  const [birthDate, setBirthDate] = useState('');
  const [motherTag, setMotherTag] = useState('');
  const [dailyYieldL, setDailyYieldL] = useState('6.0');
  const [nextDue, setNextDue] = useState(addMonthsISO(todayISO(), 3));

  // Easy Reschedule Modal state (single animal)
  const [rescheduleAnimalId, setRescheduleAnimalId] = useState<string | null>(null);
  const [resProtocol, setResProtocol] = useState('Deworming');
  const [resNextDate, setResNextDate] = useState(todayISO());
  const [resIntervalM, setResIntervalM] = useState(3);
  const [resMedId, setResMedId] = useState('');

  // Batch Log Modal state (multiple animals at once)
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchProtocol, setBatchProtocol] = useState('Deworming');
  const [batchDoneDate, setBatchDoneDate] = useState(todayISO());
  const [batchAdultM, setBatchAdultM] = useState('3');
  const [batchCalfM, setBatchCalfM] = useState('1');
  const [batchMedId, setBatchMedId] = useState('med-deworm');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Medicines sub-tab state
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

  // Deworm Guide state
  const [dewormGroup, setDewormGroup] = useState<'calf' | 'adult'>('calf');
  const [weightKg, setWeightKg] = useState('150');

  const summary = useMemo(() => getHerdVaccineSummary(data, 'all'), [data]);

  const filteredCattle = useMemo(() => {
    return data.herd
      .map((a) => ({ animal: a, vac: getAnimalVaccineStatus(a) }))
      .filter(({ animal, vac }) => {
        if (filter === 'overdue') return vac.status === 'overdue';
        if (filter === 'due') return vac.status === 'overdue' || vac.status === 'due';
        if (filter === 'calf') return isCalfOn(animal);
        if (filter === 'adult') return !isCalfOn(animal);
        return true;
      })
      .sort((a, b) => a.vac.daysDiff - b.vac.daysDiff);
  }, [data.herd, filter]);

  const filteredMedicines = useMemo(() => {
    const q = medSearch.trim().toLowerCase();
    if (!q) return data.medicines;
    return data.medicines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.cause.toLowerCase().includes(q) ||
        m.usage.toLowerCase().includes(q) ||
        (m.notes || '').toLowerCase().includes(q)
    );
  }, [data.medicines, medSearch]);

  // ==================== HANDLERS ====================
  const openAddAnimalModal = (presetType: AnimalType) => {
    const isCalf = presetType === 'Calf';
    const nextNum = data.herd.length + 1;
    setType(presetType);
    setTag(isCalf ? `CF-${String(nextNum).padStart(2, '0')}` : `MS-${String(nextNum).padStart(2, '0')}`);
    setName('');
    setBreed(isCalf ? 'Buffalo Calf' : 'Murrah');
    setBirthDate('');
    setMotherTag('');
    setDailyYieldL(isCalf ? '0' : '6.0');
    setNextDue(addMonthsISO(todayISO(), isCalf ? 1 : 3));
    setAddOpen(true);
  };

  const handleSaveAnimal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const isCalf = type === 'Calf';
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
    setAddOpen(false);
  };

  const openReschedule = (animal: Animal) => {
    const sorted = [...(animal.schedules || [])].sort((a, b) =>
      a.nextDueDate.localeCompare(b.nextDueDate)
    );
    const first = sorted[0];
    const calf = isCalfOn(animal);
    setRescheduleAnimalId(animal.id);
    setResProtocol(first?.protocol || 'Deworming');
    setResNextDate(first?.nextDueDate || animal.nextVaccineDue || addMonthsISO(todayISO(), calf ? 1 : 3));
    setResIntervalM(
      first
        ? calf
          ? first.calfIntervalMonths
          : first.adultIntervalMonths
        : calf
          ? 1
          : 3
    );
    setResMedId(first?.medicineId || (calf ? 'med-fentas' : 'med-deworm'));
  };

  const switchRescheduleProtocol = (animal: Animal, proto: string) => {
    setResProtocol(proto);
    const calf = isCalfOn(animal);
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
    setResNextDate(existing?.nextDueDate || addMonthsISO(todayISO(), nextInterval));
    setResMedId(existing?.medicineId || '');
  };

  const handleSaveReschedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleAnimalId) return;
    onRescheduleAnimal({
      animalId: rescheduleAnimalId,
      protocol: resProtocol.trim() || 'Deworming',
      nextDueDate: resNextDate,
      intervalMonths: resIntervalM,
      medicineId: resMedId || undefined
    });
    setRescheduleAnimalId(null);
  };

  const openBatchLog = () => {
    setBatchProtocol('Deworming');
    setBatchDoneDate(todayISO());
    setBatchAdultM('3');
    setBatchCalfM('1');
    setBatchMedId('med-deworm');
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
    <div className="space-y-3 anim-in">
      {/* 4-Segment Sub-Tab Switcher: Cattle | Medicines | Deworm | Calving */}
      <div className="ms-well grid grid-cols-4 p-1 rounded-[15px]">
        {(
          [
            { id: 'cattle', label: `Cattle (${summary.totalCattle})` },
            { id: 'medicines', label: `Meds (${data.medicines.length})` },
            { id: 'deworm', label: 'Deworm' },
            { id: 'calving', label: 'Calving' }
          ] as Array<{ id: HerdSubTab; label: string }>
        ).map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className="py-1.5 px-1 rounded-[11px] text-[11px] font-bold transition-all truncate"
              style={{
                background: active ? 'var(--porcelain)' : 'transparent',
                color: active ? 'var(--ink)' : 'var(--ink-soft)',
                boxShadow: active ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: FLAT CATTLE CARDS + EASY RESCHEDULE & BATCH LOG        */}
      {/* ================================================================= */}
      {subTab === 'cattle' && (
        <div className="space-y-3">
          {/* Quick Actions: + Add Cattle | + Add Calf | Batch Log */}
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => openAddAnimalModal('Buffalo')}
              className="py-2.5 px-2 rounded-2xl text-[11px] font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1 active:scale-95 transition-transform"
              style={{ background: 'var(--ink)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              Add Cattle
            </button>
            <button
              onClick={() => openAddAnimalModal('Calf')}
              className="py-2.5 px-2 rounded-2xl text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-transform"
              style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)', border: '1px solid rgba(229,163,43,0.35)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              Add Calf
            </button>
            <button
              onClick={openBatchLog}
              className="py-2.5 px-2 rounded-2xl text-[11px] font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1 active:scale-95 transition-transform"
              style={{ background: 'var(--emerald)' }}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              Batch Log
            </button>
          </div>

          {/* Overdue / Due Banner */}
          {summary.alertTotal > 0 && (
            <button
              onClick={() => setFilter(filter === 'overdue' ? 'all' : summary.overdue > 0 ? 'overdue' : 'due')}
              className="w-full rounded-2xl p-3 flex items-center justify-between gap-2 text-left"
              style={{ background: 'var(--clay-wash)', border: '1px solid rgba(192,73,47,0.28)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
                  style={{ background: 'var(--clay)' }}
                >
                  <BellRing className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--clay)]">
                    {summary.overdue} Overdue · {summary.due} Due Soon
                  </div>
                  <div className="text-[11px] text-[var(--ink-soft)] truncate">
                    Tap Reschedule or Mark Done on any animal card
                  </div>
                </div>
              </div>
              <span
                className="px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0"
                style={{ background: 'var(--porcelain)', color: 'var(--clay)' }}
              >
                {filter === 'overdue' ? 'Show All' : 'Filter'}
              </span>
            </button>
          )}

          {/* Filter Pills */}
          <div className="ms-well grid grid-cols-5 p-1 rounded-[14px]">
            {(
              [
                { id: 'all', label: `All (${summary.totalCattle})` },
                { id: 'overdue', label: `Over (${summary.overdue})` },
                { id: 'due', label: `Due (${summary.alertTotal})` },
                { id: 'adult', label: 'Adults' },
                { id: 'calf', label: 'Calves' }
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className="py-1.5 px-1 rounded-[10px] text-[10.5px] font-bold transition-all truncate"
                style={{
                  background: filter === f.id ? 'var(--porcelain)' : 'transparent',
                  color:
                    filter === f.id && f.id === 'overdue'
                      ? 'var(--clay)'
                      : filter === f.id
                        ? 'var(--ink)'
                        : 'var(--ink-soft)',
                  boxShadow: filter === f.id ? '0 1px 2px rgba(60,46,20,0.12)' : 'none'
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Flat 1-Tap Cattle List (Zero Flipping Needed!) */}
          <div className="space-y-2.5">
            {filteredCattle.length === 0 ? (
              <div className="ms-card p-6 text-center text-xs text-[var(--ink-soft)]">
                No cattle match this filter.
              </div>
            ) : (
              filteredCattle.map(({ animal: a, vac }) => {
                const calf = isCalfOn(a);
                const sortedSch = [...(a.schedules || [])].sort((x, y) =>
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
                    className="ms-card p-3.5 space-y-2.5"
                    style={{
                      borderLeft: `3.5px solid ${statusColor}`
                    }}
                  >
                    {/* Top Row: Tag, Name, Type, Status Pill */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                            style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                          >
                            {a.tag}
                          </span>
                          <span className="font-serif-display text-sm font-bold text-[var(--ink)]">
                            {a.name}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold"
                            style={{
                              background: calf ? 'var(--gold-wash)' : 'var(--emerald-wash)',
                              color: calf ? 'var(--gold-deep)' : 'var(--emerald)'
                            }}
                          >
                            {calf ? 'Calf · 1m' : a.type}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">
                          {a.breed}
                          {a.motherTag ? ` · Mother: ${a.motherTag}` : ''}
                          {!calf && a.dailyYieldL > 0 ? ` · ${a.dailyYieldL} L/day` : ''}
                        </div>
                      </div>

                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                        style={{ background: statusBg, color: statusColor }}
                      >
                        {vac.label}
                      </span>
                    </div>

                    {/* Next Schedule Info Box */}
                    <div
                      className="rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                      style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[var(--ink)]">
                          Next {nextSch?.protocol || a.nextVaccineName}: {formatDateShort(nextSch?.nextDueDate || a.nextVaccineDue)}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-soft)] truncate">
                          {linkedMed
                            ? `${linkedMed.name} (${calf ? linkedMed.calfDose : linkedMed.adultDose})`
                            : `Every ${calf ? nextSch?.calfIntervalMonths ?? 1 : nextSch?.adultIntervalMonths ?? 3} month(s)`}
                        </div>
                      </div>
                      {sortedSch.length > 1 && (
                        <span className="text-[10px] font-semibold text-[var(--ink-faint)] shrink-0">
                          +{sortedSch.length - 1} more
                        </span>
                      )}
                    </div>

                    {/* Direct 1-Tap Action Row */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openReschedule(a)}
                        className="flex-1 py-2 rounded-xl text-[11px] font-bold transition-transform active:scale-95"
                        style={{
                          background: 'var(--canvas-deep)',
                          color: 'var(--ink)'
                        }}
                      >
                        Reschedule / Reminder
                      </button>
                      <button
                        onClick={() => onLogVaccine(a.id, nextSch?.protocol || a.nextVaccineName)}
                        className="px-3.5 py-2 rounded-xl text-[11px] font-bold text-[#FFFDF9] inline-flex items-center gap-1 transition-transform active:scale-95"
                        style={{ background: 'var(--emerald)' }}
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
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
      {/* SUB-TAB 2: 16 VET MEDICINES (CLEAN ENGLISH + SHEETS SYNC)         */}
      {/* ================================================================= */}
      {subTab === 'medicines' && (
        <div className="space-y-2.5">
          <div
            className="rounded-2xl px-3 py-2 text-[11px] flex items-center gap-2"
            style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Reference kit only — confirm with your local vet before giving injections.</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
              <input
                type="text"
                value={medSearch}
                onChange={(e) => setMedSearch(e.target.value)}
                placeholder="Search medicine or symptom (Fever, Bloat...)"
                className="w-full pl-9 pr-3 py-2.5 rounded-2xl text-xs font-medium outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />
            </div>
            <button
              onClick={openAddMedicine}
              className="h-10 px-3 rounded-2xl text-xs font-bold inline-flex items-center gap-1 shrink-0"
              style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
            <button
              onClick={onOpenSheetSync}
              className="h-10 px-2.5 rounded-2xl flex items-center gap-1 text-[11px] font-bold shrink-0"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Sync</span>
            </button>
          </div>

          <div className="space-y-2">
            {filteredMedicines.map((med) => (
              <div
                key={med.id}
                onClick={() => openEditMedicine(med)}
                className="ms-card p-3.5 space-y-2 cursor-pointer transition-transform active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-serif-display text-sm font-bold text-[var(--ink)]">{med.name}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[9.5px] font-bold"
                        style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                      >
                        {formatMedicineForm(med.form)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--gold-deep)] mt-0.5">{med.cause}</div>
                  </div>
                  <Edit3 className="w-3.5 h-3.5 text-[var(--ink-faint)] shrink-0 mt-1" />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div
                    className="rounded-xl px-2.5 py-1.5"
                    style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                  >
                    <div className="text-[9.5px] font-bold uppercase text-[var(--ink-faint)]">Adult Dose</div>
                    <div className="text-xs font-bold text-[var(--ink)]">{med.adultDose}</div>
                  </div>
                  <div
                    className="rounded-xl px-2.5 py-1.5"
                    style={{ background: 'var(--gold-wash)', border: '1px solid rgba(229,163,43,0.25)' }}
                  >
                    <div className="text-[9.5px] font-bold uppercase text-[var(--gold-deep)]">Calf Dose</div>
                    <div className="text-xs font-bold text-[var(--ink)]">{med.calfDose}</div>
                  </div>
                </div>

                <div className="text-[11px] text-[var(--ink-soft)] leading-relaxed">
                  <strong className="text-[var(--ink)]">Usage:</strong> {med.usage}
                  {med.notes && <div className="text-[10.5px] text-[var(--ink-faint)] mt-0.5">{med.notes}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: DEWORMING DOSE CALCULATOR & SCHEDULE GUIDE             */}
      {/* ================================================================= */}
      {subTab === 'deworm' && (
        <div className="space-y-3">
          {/* Calf vs Adult Switcher */}
          <div className="ms-well grid grid-cols-2 p-1 rounded-[14px]">
            <button
              onClick={() => {
                setDewormGroup('calf');
                setWeightKg('150');
              }}
              className="py-2 rounded-[11px] text-xs font-bold transition-all"
              style={{
                background: dewormGroup === 'calf' ? 'var(--emerald)' : 'transparent',
                color: dewormGroup === 'calf' ? '#FFFDF9' : 'var(--ink-soft)'
              }}
            >
              Calf (0–3 Yrs)
            </button>
            <button
              onClick={() => {
                setDewormGroup('adult');
                setWeightKg('350');
              }}
              className="py-2 rounded-[11px] text-xs font-bold transition-all"
              style={{
                background: dewormGroup === 'adult' ? 'var(--ink)' : 'transparent',
                color: dewormGroup === 'adult' ? '#FFFDF9' : 'var(--ink-soft)'
              }}
            >
              Adult Buffalo / Cow
            </button>
          </div>

          {/* Easy Weight-Based Dose Calculator */}
          <div
            className="ms-card p-3.5 space-y-2.5"
            style={{ borderColor: 'rgba(31,122,82,0.3)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center"
                  style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                >
                  <Calculator className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-[10px] font-bold uppercase text-[var(--emerald)]">Dose Calculator</div>
                  <div className="text-xs font-bold text-[var(--ink)]">Enter body weight (kg)</div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="15"
                  max="800"
                  step="5"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-16 px-2 py-1.5 rounded-xl font-serif-display text-base font-bold text-center tabular outline-none"
                  style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                />
                <span className="text-xs font-bold text-[var(--ink-soft)]">kg</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl p-2.5" style={{ background: 'var(--emerald-wash)' }}>
                <div className="text-[10px] font-bold text-[var(--emerald)]">Oral Liquid (1ml / 4kg)</div>
                <div className="font-serif-display text-lg font-bold tabular text-[var(--ink)]">{oralMl} ml</div>
                <div className="text-[10px] text-[var(--ink-soft)]">Fentas / Albomar</div>
              </div>
              <div className="rounded-xl p-2.5" style={{ background: 'var(--gold-wash)' }}>
                <div className="text-[10px] font-bold text-[var(--gold-deep)]">SC Injection (1ml / 50kg)</div>
                <div className="font-serif-display text-lg font-bold tabular text-[var(--ink)]">{iverMl} ml</div>
                <div className="text-[10px] text-[var(--ink-soft)]">Ivermectin 1%</div>
              </div>
            </div>
          </div>

          {/* Step Cards */}
          <div className="space-y-2">
            {(dewormGroup === 'calf' ? CALF_DEWORM_CARDS : ADULT_DEWORM_CARDS).map((c) => (
              <div key={c.age} className="ms-card p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--ink)]">{c.age}</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                  >
                    {c.when}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl p-2" style={{ background: 'var(--canvas)' }}>
                    <span className="text-[9.5px] font-bold text-[var(--ink-faint)] block">Medicine</span>
                    <strong className="text-[var(--ink)]">{c.med}</strong>
                  </div>
                  <div className="rounded-xl p-2" style={{ background: 'var(--emerald-wash)' }}>
                    <span className="text-[9.5px] font-bold text-[var(--emerald)] block">Dose</span>
                    <strong className="text-[var(--ink)]">{c.qty}</strong>
                  </div>
                </div>
                <div className="text-[10.5px] text-[var(--ink-soft)]">{c.tip}</div>
              </div>
            ))}
          </div>

          {/* 3 Golden Rules */}
          <div
            className="rounded-2xl p-3.5 space-y-1 text-[11px]"
            style={{ background: 'var(--clay-wash)', border: '1px solid rgba(192,73,47,0.28)', color: 'var(--ink)' }}
          >
            <div className="text-xs font-bold text-[var(--clay)]">3 Golden Deworming Rules</div>
            <div>1. Always dose early morning on an empty stomach.</div>
            <div>2. Weigh or estimate carefully using the calculator above.</div>
            <div>3. Never give Albomar in the first 3 months of pregnancy (use Fentas).</div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 4: CALVING TO PREGNANCY CARE GUIDE                        */}
      {/* ================================================================= */}
      {subTab === 'calving' && (
        <div className="space-y-2.5">
          <div className="rounded-2xl p-3.5 text-[#FFFDF9]" style={{ background: 'var(--ink)' }}>
            <div className="font-serif-display text-base font-bold">Calving to Next Pregnancy Care</div>
            <div className="text-[11px] opacity-80">5-stage routine from delivery day through PD check</div>
          </div>
          {CALVING_STEPS.map((st, idx) => (
            <div key={st.stage} className="ms-card p-3.5 flex gap-3 items-start">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
              >
                {idx + 1}
              </span>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[var(--ink)]">{st.stage}</div>
                <p className="text-[11px] text-[var(--ink-soft)] leading-relaxed">{st.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 1: EASY RESCHEDULE & REMINDER SHEET (SINGLE ANIMAL)         */}
      {/* ================================================================= */}
      {rescheduleAnimal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setRescheduleAnimalId(null)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
              <div>
                <h3 className="font-serif-display text-base font-bold text-[var(--ink)]">
                  Reschedule &amp; Reminder
                </h3>
                <div className="text-[11px] text-[var(--ink-soft)]">
                  {rescheduleAnimal.tag} · {rescheduleAnimal.name} (
                  {isCalfOn(rescheduleAnimal) ? 'Calf' : rescheduleAnimal.type})
                </div>
              </div>
              <button
                onClick={() => setRescheduleAnimalId(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveReschedule} className="p-4 overflow-y-auto space-y-3.5">
              {/* Protocol Selector Pills */}
              <div>
                <label className="text-[10.5px] font-bold uppercase text-[var(--ink-faint)] block mb-1.5">
                  Schedule Type
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PROTOCOL_DEFAULTS.map((p) => {
                    const active = resProtocol === p.protocol;
                    return (
                      <button
                        type="button"
                        key={p.protocol}
                        onClick={() => switchRescheduleProtocol(rescheduleAnimal, p.protocol)}
                        className="px-3 py-1.5 rounded-full text-[11px] font-bold transition-all"
                        style={{
                          background: active ? 'var(--ink)' : 'var(--porcelain)',
                          color: active ? 'var(--porcelain)' : 'var(--ink-soft)',
                          border: '1px solid var(--hairline)'
                        }}
                      >
                        {p.protocol}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Repeat Interval Quick Chips */}
              <div>
                <label className="text-[10.5px] font-bold uppercase text-[var(--ink-faint)] block mb-1.5">
                  Repeat Every (Exact Calendar Months)
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 6, 12].map((m) => {
                    const active = resIntervalM === m;
                    return (
                      <button
                        type="button"
                        key={m}
                        onClick={() => {
                          setResIntervalM(m);
                          setResNextDate(addMonthsISO(todayISO(), m));
                        }}
                        className="py-2 rounded-xl text-xs font-bold transition-all"
                        style={{
                          background: active ? 'var(--emerald)' : 'var(--porcelain)',
                          color: active ? '#FFFDF9' : 'var(--ink)',
                          border: active ? '1px solid var(--emerald)' : '1px solid var(--hairline)'
                        }}
                      >
                        {m}m
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Next Due Date */}
              <div>
                <label className="text-[10.5px] font-bold uppercase text-[var(--ink-faint)] block mb-1">
                  Next Reminder Date
                </label>
                <input
                  type="date"
                  required
                  value={resNextDate}
                  onChange={(e) => setResNextDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-bold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              {/* Linked Medicine */}
              <div>
                <label className="text-[10.5px] font-bold uppercase text-[var(--ink-faint)] block mb-1">
                  Medicine &amp; Dose
                </label>
                <select
                  value={resMedId}
                  onChange={(e) => setResMedId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="">-- Optional: Pick Medicine --</option>
                  {data.medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatMedicineForm(m.form)})
                    </option>
                  ))}
                </select>
                {resMed && (
                  <div
                    className="mt-1.5 rounded-xl px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                    style={{ background: 'var(--gold-wash)', color: 'var(--ink)' }}
                  >
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Pill className="w-3.5 h-3.5 text-[var(--gold-deep)]" />
                      {isCalfOn(rescheduleAnimal) ? 'Calf Dose:' : 'Adult Dose:'}
                    </span>
                    <strong>{isCalfOn(rescheduleAnimal) ? resMed.calfDose : resMed.adultDose}</strong>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onLogBatchSchedule({
                      animalIds: [rescheduleAnimal.id],
                      protocol: resProtocol,
                      doneDate: todayISO(),
                      adultIntervalMonths: isCalfOn(rescheduleAnimal) ? 3 : resIntervalM,
                      calfIntervalMonths: isCalfOn(rescheduleAnimal) ? resIntervalM : 1,
                      medicineId: resMedId || undefined
                    });
                    setRescheduleAnimalId(null);
                  }}
                  className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5"
                  style={{ background: 'var(--emerald)' }}
                >
                  <Check className="w-4 h-4" />
                  Mark Done Today &amp; Set Next ({formatDateShort(addMonthsISO(todayISO(), resIntervalM))})
                </button>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-2xl text-xs font-bold"
                  style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
                >
                  Save Reminder Date Only
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2: BATCH PROTOCOL LOG (CALVES + MOTHERS AT ONCE)            */}
      {/* ================================================================= */}
      {batchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setBatchOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
              <div>
                <h3 className="font-serif-display text-base font-bold text-[var(--ink)]">
                  Batch Deworming / Vaccination
                </h3>
                <div className="text-[11px] text-[var(--ink-soft)]">
                  Mothers auto-schedule +3m · Calves (&lt;2 yrs) auto-schedule +1m
                </div>
              </div>
              <button
                onClick={() => setBatchOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBatch} className="p-4 overflow-y-auto space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {PROTOCOL_DEFAULTS.map((p) => (
                  <button
                    type="button"
                    key={p.protocol}
                    onClick={() => {
                      setBatchProtocol(p.protocol);
                      setBatchAdultM(String(p.adultIntervalMonths));
                      setBatchCalfM(String(p.calfIntervalMonths));
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                    style={{
                      background: batchProtocol === p.protocol ? 'var(--ink)' : 'var(--porcelain)',
                      color: batchProtocol === p.protocol ? 'var(--porcelain)' : 'var(--ink-soft)',
                      border: '1px solid var(--hairline)'
                    }}
                  >
                    {p.protocol}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Date Done (backdate OK)
                  </label>
                  <input
                    type="date"
                    required
                    value={batchDoneDate}
                    onChange={(e) => setBatchDoneDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Medicine Used
                  </label>
                  <select
                    value={batchMedId}
                    onChange={(e) => setBatchMedId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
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
                <div
                  className="rounded-xl px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                  style={{ background: 'var(--gold-wash)', color: 'var(--ink)' }}
                >
                  <span>Adult: <strong>{batchMed.adultDose}</strong></span>
                  <span>Calf: <strong>{batchMed.calfDose}</strong></span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="ms-card p-2">
                  <div className="text-[10px] font-semibold text-[var(--ink-soft)]">Mother Cycle (months)</div>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={batchAdultM}
                    onChange={(e) => setBatchAdultM(e.target.value)}
                    className="w-full font-serif-display text-base font-bold bg-transparent outline-none tabular"
                  />
                </label>
                <label className="ms-card p-2">
                  <div className="text-[10px] font-semibold text-[var(--gold-deep)]">Calf Cycle (months)</div>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={batchCalfM}
                    onChange={(e) => setBatchCalfM(e.target.value)}
                    className="w-full font-serif-display text-base font-bold bg-transparent outline-none tabular"
                  />
                </label>
              </div>

              {/* Quick Select Groups */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[var(--ink)]">
                    Select Animals ({selectedIds.length})
                  </span>
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="text-[10.5px] font-bold text-[var(--clay)] underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(data.herd.filter((a) => isCalfOn(a, batchDoneDate)).map((a) => a.id))
                    }
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                  >
                    All Calves
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(data.herd.filter((a) => !isCalfOn(a, batchDoneDate)).map((a) => a.id))
                    }
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                  >
                    All Mothers
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(data.herd.map((a) => a.id))}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                  >
                    All ({data.herd.length})
                  </button>
                </div>

                <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-2xl border border-[var(--hairline)] bg-[var(--porcelain)]">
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
                        className="px-2 py-1 rounded-xl text-[10.5px] font-bold transition-all"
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
                <div
                  className="rounded-2xl p-3 space-y-1 text-[11px]"
                  style={{ background: 'var(--emerald-wash)', border: '1px solid rgba(31,122,82,0.22)' }}
                >
                  <div className="font-bold text-[var(--emerald)]">Next Reminders Auto-Calculated:</div>
                  {batchPreview.mothersCount > 0 && (
                    <div>
                      • <strong>{batchPreview.mothersCount} Mother(s)</strong> (+{batchPreview.aM}m) →{' '}
                      <strong>{formatDateShort(batchPreview.motherNext)}</strong> ({batchPreview.motherNext})
                    </div>
                  )}
                  {batchPreview.calvesCount > 0 && (
                    <div>
                      • <strong>{batchPreview.calvesCount} Calf(s)</strong> (+{batchPreview.cM}m) →{' '}
                      <strong>{formatDateShort(batchPreview.calfNext)}</strong> ({batchPreview.calfNext})
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={selectedIds.length === 0}
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9] disabled:opacity-40"
                style={{ background: 'var(--emerald)' }}
              >
                Save {batchProtocol} for {selectedIds.length || ''} Cattle
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 3: ADD CATTLE / CALF                                        */}
      {/* ================================================================= */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setAddOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-lg font-bold">
                Add {type === 'Calf' ? 'Calf' : 'Cattle'}
              </h3>
              <button
                onClick={() => setAddOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAnimal} className="space-y-3">
              <div className="ms-well grid grid-cols-3 p-1 rounded-xl">
                {(['Buffalo', 'Cow', 'Calf'] as AnimalType[]).map((t) => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => {
                      setType(t);
                      setNextDue(addMonthsISO(todayISO(), t === 'Calf' ? 1 : 3));
                    }}
                    className="py-1.5 rounded-lg text-xs font-bold"
                    style={{
                      background: type === t ? 'var(--porcelain)' : 'transparent',
                      color: type === t ? 'var(--ink)' : 'var(--ink-soft)'
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  placeholder="Tag ID (e.g. MS-31)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-bold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name (e.g. Ganga)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={breed}
                  onChange={(e) => setBreed(e.target.value)}
                  placeholder="Breed (e.g. Murrah)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                {type === 'Calf' ? (
                  <input
                    value={motherTag}
                    onChange={(e) => setMotherTag(e.target.value)}
                    placeholder="Mother (e.g. Ganga MS-01)"
                    className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                ) : (
                  <input
                    type="number"
                    step="0.5"
                    value={dailyYieldL}
                    onChange={(e) => setDailyYieldL(e.target.value)}
                    placeholder="Avg Milk (L/day)"
                    className="px-3.5 py-2.5 rounded-2xl text-xs font-bold tabular outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Birth Date (optional)
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-2xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Next Deworm Date
                  </label>
                  <input
                    type="date"
                    value={nextDue}
                    onChange={(e) => setNextDue(e.target.value)}
                    className="w-full px-3 py-2 rounded-2xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                Save to Herd
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 4: ADD / EDIT MEDICINE                                      */}
      {/* ================================================================= */}
      {medModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setMedModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
              <h3 className="font-serif-display text-base font-bold text-[var(--ink)]">
                {editingMedId ? 'Edit Medicine' : 'Add Medicine'}
              </h3>
              <div className="flex items-center gap-1.5">
                {editingMedId && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteMedicine(editingMedId);
                      setMedModalOpen(false);
                    }}
                    className="w-8 h-8 rounded-full flex items-center justify-center"
                    style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setMedModalOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveMedicine} className="p-4 overflow-y-auto space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Medicine Name *
                  </label>
                  <input
                    required
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    placeholder="e.g. Melonex"
                    className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Route / Form
                  </label>
                  <select
                    value={medForm}
                    onChange={(e) => setMedForm(e.target.value as MedicineForm)}
                    className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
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
                <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Cause / When to Use *
                </label>
                <input
                  required
                  value={medCause}
                  onChange={(e) => setMedCause(e.target.value)}
                  placeholder="e.g. Fever, body pain, udder swelling"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Adult Dose *
                  </label>
                  <input
                    required
                    value={medAdultDose}
                    onChange={(e) => setMedAdultDose(e.target.value)}
                    placeholder="e.g. 15-20 ml IM"
                    className="w-full px-3 py-2.5 rounded-2xl text-xs font-bold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--gold-deep)] block mb-1">
                    Calf Dose *
                  </label>
                  <input
                    required
                    value={medCalfDose}
                    onChange={(e) => setMedCalfDose(e.target.value)}
                    placeholder="e.g. 3-5 ml IM"
                    className="w-full px-3 py-2.5 rounded-2xl text-xs font-bold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
              </div>

              <div>
                <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                  How to Use *
                </label>
                <textarea
                  required
                  rows={2}
                  value={medUsage}
                  onChange={(e) => setMedUsage(e.target.value)}
                  placeholder="e.g. Deep IM injection once daily for 2–3 days"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none resize-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div>
                <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Notes (optional)
                </label>
                <input
                  value={medNotes}
                  onChange={(e) => setMedNotes(e.target.value)}
                  placeholder="Precautions or vet note"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                {editingMedId ? 'Save Changes' : 'Add Medicine'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
