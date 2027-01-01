import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CalendarClock,
  Check,
  Edit3,
  FileSpreadsheet,
  Pill,
  Plus,
  Search,
  ShieldAlert,
  Trash2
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
import { ModalSheet } from './ModalSheet';
import { ChipRail, UnderlineTabs, type ChipItem } from './UIPrimitives';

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

const CALVING_STEPS = [
  {
    stage: '24h Before – 48h After Calving',
    detail: 'Give Oral Calcium Gel (40–50g Ca/dose) + Exapar 100 ml/day for 2–3 days. Provide soft green fodder and lukewarm water.'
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
    detail: 'Watch for heat signs and perform AI within 12–18 hours of standing heat. Continue daily mineral mixture.'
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

  const [filter, setFilter] = useState<'all' | 'overdue' | 'due' | 'adult' | 'calf'>('all');

  // Add Animal modal
  const [addOpen, setAddOpen] = useState(false);
  const [tag, setTag] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AnimalType>('Buffalo');
  const [breed, setBreed] = useState('Murrah');
  const [birthDate, setBirthDate] = useState('');
  const [motherTag, setMotherTag] = useState('');
  const [dailyYieldL, setDailyYieldL] = useState('6.0');
  const [nextDue, setNextDue] = useState(addMonthsISO(todayISO(), 3));

  // Easy Reschedule modal
  const [rescheduleAnimalId, setRescheduleAnimalId] = useState<string | null>(null);
  const [resProtocol, setResProtocol] = useState('Deworming');
  const [resNextDate, setResNextDate] = useState(todayISO());
  const [resIntervalM, setResIntervalM] = useState(3);
  const [resMedId, setResMedId] = useState('');

  // Batch Log modal
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchProtocol, setBatchProtocol] = useState('Deworming');
  const [batchDoneDate, setBatchDoneDate] = useState(todayISO());
  const [batchAdultM, setBatchAdultM] = useState('3');
  const [batchCalfM, setBatchCalfM] = useState('1');
  const [batchMedId, setBatchMedId] = useState('med-deworm');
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

  const summary = useMemo(() => getHerdVaccineSummary(data, 'all'), [data]);

  const cattleFilterChips = useMemo<ChipItem<'all' | 'overdue' | 'due' | 'adult' | 'calf'>[]>(() => {
    const chips: ChipItem<'all' | 'overdue' | 'due' | 'adult' | 'calf'>[] = [];
    if (summary.overdue > 0) {
      chips.push({ id: 'overdue', label: 'Overdue', count: summary.overdue, tone: 'danger' });
    }
    if (summary.alertTotal > 0) {
      chips.push({ id: 'due', label: 'Due Soon', count: summary.alertTotal, tone: 'warn' });
    }
    chips.push(
      { id: 'all', label: 'All Cattle', count: summary.totalCattle },
      { id: 'adult', label: 'Adults' },
      { id: 'calf', label: 'Calves' }
    );
    return chips;
  }, [summary]);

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

  const openAddAnimalModal = (presetType: AnimalType = 'Buffalo') => {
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
      first ? (calf ? first.calfIntervalMonths : first.adultIntervalMonths) : calf ? 1 : 3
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
    <div className="space-y-3.5 anim-in">
      {/* Sleek Sliding Underline Tabs */}
      <div data-tour="herd-tabs">
        <UnderlineTabs
          items={[
            { id: 'cattle', label: 'Cattle', count: summary.totalCattle },
            { id: 'medicines', label: 'Meds', count: data.medicines.length },
            { id: 'deworm', label: 'Deworm' },
            { id: 'calving', label: 'Calving' }
          ]}
          activeId={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: CATTLE (COMPACT CONTROLS + FLAT 1-TAP CARDS)           */}
      {/* ================================================================= */}
      {subTab === 'cattle' && (
        <div className="space-y-3">
          {/* Compact Single Control Row: Scrollable Chips (with Overdue first!) */}
          <ChipRail items={cattleFilterChips} activeId={filter} onChange={setFilter} />

          {/* Clean 2-Button Action Row */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              data-tour="herd-batch-btn"
              onClick={openBatchLog}
              className="h-10 rounded-[12px] text-[13px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--emerald)' }}
            >
              <CalendarClock className="w-4 h-4" />
              Batch Deworm / Vac
            </button>
            <button
              onClick={() => openAddAnimalModal('Buffalo')}
              className="h-10 rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
            >
              <Plus className="w-4 h-4" />
              Add Cattle / Calf
            </button>
          </div>

          {/* Flat 1-Tap Cattle Cards */}
          <div className="space-y-2.5">
            {filteredCattle.length === 0 ? (
              <div className="s-card p-6 text-center text-[14px] text-[var(--ink-soft)]">
                No cattle match this filter.
              </div>
            ) : (
              filteredCattle.map(({ animal: a, vac }, cardIdx) => {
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
                    data-tour={cardIdx === 0 ? 'herd-first-card' : undefined}
                    className="s-card p-4 space-y-3"
                    style={{
                      borderLeft: vac.status !== 'clear' ? `3.5px solid ${statusColor}` : undefined,
                      contentVisibility: 'auto',
                      containIntrinsicSize: '0 154px'
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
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
                              Calf · 1m
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--ink-soft)] mt-0.5">
                          {a.breed}
                          {a.motherTag ? ` · Mother: ${a.motherTag}` : ''}
                          {!calf && a.dailyYieldL > 0 ? ` · ${a.dailyYieldL} L/day` : ''}
                        </div>
                      </div>

                      <span
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0"
                        style={{ background: statusBg, color: statusColor }}
                      >
                        {vac.label}
                      </span>
                    </div>

                    {/* Next Schedule Inset Row */}
                    <div
                      className="rounded-[12px] px-3 py-2.5 flex items-center justify-between gap-2"
                      style={{ background: 'var(--canvas)' }}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--ink)]">
                          Next {nextSch?.protocol || a.nextVaccineName} ·{' '}
                          {formatDateShort(nextSch?.nextDueDate || a.nextVaccineDue)}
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
                        onClick={() => openReschedule(a)}
                        className="flex-1 h-9 rounded-[10px] text-[13px] font-semibold press"
                        style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                      >
                        Reschedule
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
      {/* SUB-TAB 4: CALVING CARE GUIDE                                     */}
      {/* ================================================================= */}
      {subTab === 'calving' && (
        <div className="space-y-3">
          <div className="s-hero p-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FFFDF9]/60">
              Care Protocol
            </div>
            <div className="font-serif-display text-[20px] font-semibold text-[#FFFDF9] mt-0.5">
              Calving to Next Pregnancy
            </div>
            <div className="text-[12px] text-[#FFFDF9]/70 mt-1">
              5-stage routine from delivery day through PD check
            </div>
          </div>

          {CALVING_STEPS.map((st, idx) => (
            <div key={st.stage} className="s-card p-4 flex gap-3.5 items-start">
              <span
                className="w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-semibold shrink-0"
                style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
              >
                {idx + 1}
              </span>
              <div className="space-y-1">
                <div className="text-[14px] font-semibold text-[var(--ink)]">{st.stage}</div>
                <p className="text-[13px] text-[var(--ink-soft)] leading-relaxed">{st.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ================================================================= */}
      {/* PORTAL MODAL 1: EASY RESCHEDULE & REMINDER                        */}
      {/* ================================================================= */}
      <ModalSheet
        open={Boolean(rescheduleAnimal)}
        onClose={() => setRescheduleAnimalId(null)}
        title="Reschedule & Reminder"
        subtitle={
          rescheduleAnimal
            ? `${rescheduleAnimal.tag} · ${rescheduleAnimal.name} (${
                isCalfOn(rescheduleAnimal) ? 'Calf' : rescheduleAnimal.type
              })`
            : ''
        }
        footer={
          rescheduleAnimal && (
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
                  const isCalf = isCalfOn(rescheduleAnimal);
                  const fallbackAdult = existingSch?.adultIntervalMonths ?? protoDef?.adultIntervalMonths ?? 3;
                  const fallbackCalf = existingSch?.calfIntervalMonths ?? protoDef?.calfIntervalMonths ?? 1;
                  onLogBatchSchedule({
                    animalIds: [rescheduleAnimal.id],
                    protocol: resProtocol,
                    doneDate: todayISO(),
                    adultIntervalMonths: isCalf ? fallbackAdult : resIntervalM,
                    calfIntervalMonths: isCalf ? resIntervalM : fallbackCalf,
                    medicineId: resMedId || undefined
                  });
                  setRescheduleAnimalId(null);
                }}
                className="w-full h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--emerald)' }}
              >
                <Check className="w-4 h-4" />
                Done Today → Next {formatDateShort(addMonthsISO(todayISO(), resIntervalM))}
              </button>
              <button
                type="submit"
                form="reschedule-form"
                className="w-full h-10 rounded-[12px] text-[14px] font-semibold press"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
              >
                Save Reminder Date Only
              </button>
            </div>
          )
        }
      >
        {rescheduleAnimal && (
          <form id="reschedule-form" onSubmit={handleSaveReschedule} className="space-y-4">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)] block mb-2">
                Schedule Type
              </label>
              <div className="flex flex-wrap gap-2">
                {PROTOCOL_DEFAULTS.map((p) => {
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

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)] block mb-2">
                Repeat Every (Calendar Months)
              </label>
              <div className="grid grid-cols-5 gap-2">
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
                      className="h-10 rounded-[12px] text-[14px] font-semibold press"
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

            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Next Reminder Date
              </label>
              <input
                type="date"
                required
                value={resNextDate}
                onChange={(e) => setResNextDate(e.target.value)}
                className="ms-input"
              />
            </div>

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
              {resMed && (
                <div className="mt-2 s-tint-gold px-3.5 py-2.5 text-[13px] flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--gold-deep)]">
                    <Pill className="w-4 h-4" />
                    {isCalfOn(rescheduleAnimal) ? 'Calf Dose' : 'Adult Dose'}
                  </span>
                  <strong className="text-[var(--ink)]">
                    {isCalfOn(rescheduleAnimal) ? resMed.calfDose : resMed.adultDose}
                  </strong>
                </div>
              )}
            </div>
          </form>
        )}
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
      {/* PORTAL MODAL 3: ADD CATTLE / CALF                                 */}
      {/* ================================================================= */}
      <ModalSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`Add ${type === 'Calf' ? 'Calf' : 'Cattle'}`}
        subtitle="Deworming reminder is set automatically"
        footer={
          <button
            type="submit"
            form="add-animal-form"
            className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
            style={{ background: 'var(--emerald)' }}
          >
            Save to Herd
          </button>
        }
      >
        <form id="add-animal-form" onSubmit={handleSaveAnimal} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-2">
            {(['Buffalo', 'Cow', 'Calf'] as AnimalType[]).map((t) => {
              const on = type === t;
              return (
                <button
                  type="button"
                  key={t}
                  onClick={() => {
                    setType(t);
                    setNextDue(addMonthsISO(todayISO(), t === 'Calf' ? 1 : 3));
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
                  step="0.5"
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
