import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  BellRing,
  CalendarDays,
  CalendarPlus,
  Check,
  Edit3,
  FileSpreadsheet,
  MessageCircle,
  Pill,
  Plus,
  Search,
  Syringe,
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
  type MedicineForm,
  type ShedFilter,
  type ShedId
} from '../types';
import { addDaysISO, todayISO } from '../data/seed';
import {
  addMonthsISO,
  buildBatchReminderWhatsAppText,
  buildIcsForBatches,
  buildWhatsAppUrl,
  formatDateShort,
  formatMedicineForm,
  getAnimalVaccineStatus,
  getGroupedReminderBatches,
  getHerdVaccineSummary,
  getShedName,
  isCalfOn,
  type GroupedReminderBatch
} from '../utils/farmMath';
import { PasteImportSheet } from './PasteImportSheet';

export type HerdSubTab = 'cattle' | 'reminders' | 'medicines';

interface HerdViewProps {
  data: FarmData;
  shedFilter: ShedFilter;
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
  onAddAnimal: (
    animal: Omit<Animal, 'id' | 'sparkline' | 'vaccinations' | 'schedules'> & {
      schedules?: AnimalSchedule[];
    }
  ) => void;
  onMoveAnimalShed: (animalId: string, newShed: ShedId) => void;
  onAddMedicine: (med: Omit<Medicine, 'id' | 'updatedAt'>) => void;
  onUpdateMedicine: (id: string, patch: Partial<Medicine>) => void;
  onDeleteMedicine: (id: string) => void;
  onUpsertMedicinesBatch: (items: Array<Omit<Medicine, 'id' | 'updatedAt'>>, mode: 'add' | 'update') => void;
  onShowToast: (msg: string) => void;
}

const Sparkline: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
  if (!values || values.every((v) => v === 0)) {
    return <div className="text-[11px] font-medium text-[var(--ink-faint)]">Non-milking / Calf</div>;
  }
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 0.8);
  const pts = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * 100 : 50;
      const y = 24 - ((v - min) / span) * 18;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox="0 0 100 28" className="w-full h-7 overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={pts} />
    </svg>
  );
};

const MEDICINE_FORMS: Array<{ value: MedicineForm; label: string }> = [
  { value: 'INJ_IM', label: 'Injection (IM)' },
  { value: 'INJ_IV', label: 'Injection (IV)' },
  { value: 'ORAL_LIQUID', label: 'Oral Liquid / Drench' },
  { value: 'BOLUS', label: 'Bolus / Tablet' },
  { value: 'TOPICAL', label: 'Topical / Spray' },
  { value: 'OTHER', label: 'Other' }
];

export const HerdView: React.FC<HerdViewProps> = ({
  data,
  shedFilter,
  initialSubTab,
  onSubTabHandled,
  onLogVaccine,
  onLogBatchSchedule,
  onAddAnimal,
  onMoveAnimalShed,
  onAddMedicine,
  onUpdateMedicine,
  onDeleteMedicine,
  onUpsertMedicinesBatch,
  onShowToast
}) => {
  const [subTab, setSubTab] = useState<HerdSubTab>(initialSubTab || 'cattle');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onSubTabHandled?.();
    }
  }, [initialSubTab, onSubTabHandled]);

  // Cattle sub-tab state
  const [filter, setFilter] = useState<'all' | 'Buffalo' | 'Cow' | 'Calf' | 'due'>('all');
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [addOpen, setAddOpen] = useState(false);

  // Add cattle form state
  const [tag, setTag] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AnimalType>('Buffalo');
  const [shedId, setShedId] = useState<ShedId>(shedFilter === 'shed2' ? 'shed2' : 'shed1');
  const [breed, setBreed] = useState('Murrah');
  const [birthDate, setBirthDate] = useState('');
  const [dailyYieldL, setDailyYieldL] = useState('4.5');
  const [nextVaccineName, setNextVaccineName] = useState('Deworming');
  const [nextVaccineDue, setNextVaccineDue] = useState(addDaysISO(todayISO(), 30));

  // Reminders & Batch Protocol Modal state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchProtocol, setBatchProtocol] = useState('Deworming');
  const [batchDoneDate, setBatchDoneDate] = useState(todayISO());
  const [batchAdultMonths, setBatchAdultMonths] = useState('3');
  const [batchCalfMonths, setBatchCalfMonths] = useState('1');
  const [batchMedicineId, setBatchMedicineId] = useState<string>('');
  const [batchNotes, setBatchNotes] = useState('');
  const [selectedAnimalIds, setSelectedAnimalIds] = useState<string[]>([]);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  // Medicines sub-tab state
  const [medSearch, setMedSearch] = useState('');
  const [medImportOpen, setMedImportOpen] = useState(false);
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medName, setMedName] = useState('');
  const [medForm, setMedForm] = useState<MedicineForm>('INJ_IM');
  const [medCause, setMedCause] = useState('');
  const [medUsage, setMedUsage] = useState('');
  const [medAdultDose, setMedAdultDose] = useState('');
  const [medCalfDose, setMedCalfDose] = useState('');
  const [medNotes, setMedNotes] = useState('');

  const summary = useMemo(() => getHerdVaccineSummary(data, shedFilter), [data, shedFilter]);
  const batches = useMemo(() => getGroupedReminderBatches(data, shedFilter), [data, shedFilter]);
  const urgentBatchCount = useMemo(
    () => batches.filter((b) => b.status === 'overdue' || b.status === 'due').length,
    [batches]
  );

  const visibleHerd = useMemo(
    () => data.herd.filter((a) => shedFilter === 'all' || a.shedId === shedFilter),
    [data.herd, shedFilter]
  );

  const filteredCattle = useMemo(() => {
    return visibleHerd.filter((a) => {
      if (filter === 'due') return getAnimalVaccineStatus(a).status !== 'clear';
      if (filter === 'Calf') return isCalfOn(a);
      if (filter !== 'all' && a.type !== filter) return false;
      return true;
    });
  }, [visibleHerd, filter]);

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

  const toggleFlip = (id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // ==================== CATTLE HANDLERS ====================
  const handleSaveAnimal = (e: React.FormEvent) => {
    e.preventDefault();
    const nextNum = data.herd.length + 1;
    onAddAnimal({
      tag: tag.trim() || `MS-${String(nextNum).padStart(2, '0')}`,
      name: name.trim() || `Animal ${nextNum}`,
      shedId,
      type,
      breed: breed.trim() || type,
      birthDate: birthDate || undefined,
      dailyYieldL: type === 'Calf' ? 0 : Math.max(0, parseFloat(dailyYieldL) || 0),
      calvingStatus: type === 'Calf' ? 'Growing Calf' : 'Milking · Healthy',
      nextVaccineName: nextVaccineName.trim() || 'Deworming',
      nextVaccineDue
    });
    setTag('');
    setName('');
    setBirthDate('');
    setAddOpen(false);
  };

  // ==================== BATCH REMINDER HANDLERS ====================
  const openBatchModal = (presetProtocol = 'Deworming') => {
    const def = PROTOCOL_DEFAULTS.find((p) => p.protocol === presetProtocol) || PROTOCOL_DEFAULTS[0];
    setBatchProtocol(def.protocol);
    setBatchAdultMonths(String(def.adultIntervalMonths));
    setBatchCalfMonths(String(def.calfIntervalMonths));
    setBatchDoneDate(todayISO());
    const matchedMed = data.medicines.find(
      (m) =>
        m.name.toLowerCase().includes(def.defaultMedicineKeyword) ||
        m.cause.toLowerCase().includes(def.defaultMedicineKeyword)
    );
    setBatchMedicineId(matchedMed?.id || '');
    setBatchNotes('');
    setSelectedAnimalIds([]);
    setBatchModalOpen(true);
  };

  const applyProtocolPreset = (proto: string) => {
    setBatchProtocol(proto);
    const def = PROTOCOL_DEFAULTS.find((p) => p.protocol === proto);
    if (def) {
      setBatchAdultMonths(String(def.adultIntervalMonths));
      setBatchCalfMonths(String(def.calfIntervalMonths));
      const matchedMed = data.medicines.find(
        (m) =>
          m.name.toLowerCase().includes(def.defaultMedicineKeyword) ||
          m.cause.toLowerCase().includes(def.defaultMedicineKeyword)
      );
      if (matchedMed) setBatchMedicineId(matchedMed.id);
    }
  };

  const toggleSelectAnimal = (id: string) => {
    setSelectedAnimalIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectPresetAnimals = (preset: 'calves' | 'mothers' | 'shed1' | 'shed2' | 'all' | 'clear') => {
    if (preset === 'clear') {
      setSelectedAnimalIds([]);
      return;
    }
    if (preset === 'all') {
      setSelectedAnimalIds(visibleHerd.map((a) => a.id));
      return;
    }
    if (preset === 'calves') {
      setSelectedAnimalIds(visibleHerd.filter((a) => isCalfOn(a, batchDoneDate)).map((a) => a.id));
      return;
    }
    if (preset === 'mothers') {
      setSelectedAnimalIds(visibleHerd.filter((a) => !isCalfOn(a, batchDoneDate)).map((a) => a.id));
      return;
    }
    setSelectedAnimalIds(data.herd.filter((a) => a.shedId === preset).map((a) => a.id));
  };

  const batchPreview = useMemo(() => {
    const selected = data.herd.filter((a) => selectedAnimalIds.includes(a.id));
    const calves = selected.filter((a) => isCalfOn(a, batchDoneDate));
    const mothers = selected.filter((a) => !isCalfOn(a, batchDoneDate));
    const aM = Math.max(1, parseInt(batchAdultMonths, 10) || 3);
    const cM = Math.max(1, parseInt(batchCalfMonths, 10) || 1);
    return {
      calvesCount: calves.length,
      mothersCount: mothers.length,
      calfNextDue: addMonthsISO(batchDoneDate, cM),
      motherNextDue: addMonthsISO(batchDoneDate, aM),
      adultMonths: aM,
      calfMonths: cM
    };
  }, [data.herd, selectedAnimalIds, batchDoneDate, batchAdultMonths, batchCalfMonths]);

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAnimalIds.length === 0 || !batchProtocol.trim()) return;
    onLogBatchSchedule({
      animalIds: selectedAnimalIds,
      protocol: batchProtocol.trim(),
      doneDate: batchDoneDate,
      adultIntervalMonths: batchPreview.adultMonths,
      calfIntervalMonths: batchPreview.calfMonths,
      medicineId: batchMedicineId || undefined,
      notes: batchNotes.trim() || undefined
    });
    setBatchModalOpen(false);
  };

  const handleMarkBatchDone = (batch: GroupedReminderBatch) => {
    const firstSch = batch.items[0]?.schedule;
    const isDeworm = /deworm/i.test(batch.protocol);
    onLogBatchSchedule({
      animalIds: batch.items.map((x) => x.animal.id),
      protocol: batch.protocol,
      doneDate: todayISO(),
      adultIntervalMonths: firstSch?.adultIntervalMonths ?? (isDeworm ? 3 : 6),
      calfIntervalMonths: firstSch?.calfIntervalMonths ?? (isDeworm ? 1 : 6),
      medicineId: batch.medicineId
    });
  };

  const handleDownloadIcs = () => {
    if (batches.length === 0) {
      onShowToast('No scheduled reminders to export yet.');
      return;
    }
    const ics = buildIcsForBatches(batches, data);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ms-farms-reminders-${todayISO()}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onShowToast(`Exported ${batches.length} reminder events (.ics) — open to add to Phone Calendar ✓`);
  };

  const handleEnableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      onShowToast('Use Calendar (.ics) or WhatsApp reminder on this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      const dueCount = batches.filter((b) => b.status === 'overdue' || b.status === 'due').length;
      new Notification('MS Farms Health Alerts Active', {
        body:
          dueCount > 0
            ? `${dueCount} vaccination/deworming batch(es) need attention right now.`
            : 'All cattle schedules are up to date. We will alert you when any dose is due.'
      });
      onShowToast('Phone alerts enabled ✓');
    } else {
      onShowToast('Notifications blocked — use Calendar (.ics) export instead.');
    }
  };

  // ==================== MEDICINE HANDLERS ====================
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
      usage: medUsage.trim() || 'As advised by vet',
      adultDose: medAdultDose.trim() || 'Check label',
      calfDose: medCalfDose.trim() || 'Check vet dose',
      notes: medNotes.trim() || undefined
    };
    if (editingMedId) onUpdateMedicine(editingMedId, payload);
    else onAddMedicine(payload);
    setMedModalOpen(false);
  };

  const selectedBatchMed = batchMedicineId
    ? data.medicines.find((m) => m.id === batchMedicineId)
    : undefined;

  return (
    <div className="space-y-3 anim-in">
      {/* Top 3-Segment Sub-Tab Switcher: Cattle | Reminders | Medicines */}
      <div className="ms-well grid grid-cols-3 p-1 rounded-[16px]">
        {(
          [
            { id: 'cattle', label: `Cattle (${summary.totalCattle})` },
            {
              id: 'reminders',
              label: urgentBatchCount > 0 ? `Reminders (${urgentBatchCount})` : 'Reminders'
            },
            { id: 'medicines', label: `Medicines (${data.medicines.length})` }
          ] as Array<{ id: HerdSubTab; label: string }>
        ).map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className="py-2 px-1.5 rounded-[12px] text-[11px] font-bold transition-all truncate flex items-center justify-center gap-1"
              style={{
                background: active ? 'var(--porcelain)' : 'transparent',
                color:
                  active && t.id === 'reminders' && urgentBatchCount > 0
                    ? 'var(--clay)'
                    : active
                      ? 'var(--ink)'
                      : 'var(--ink-soft)',
                boxShadow: active ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
              }}
            >
              {t.id === 'reminders' && urgentBatchCount > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--clay)] shrink-0" />
              )}
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: CATTLE CARDS (3D FLIP)                                 */}
      {/* ================================================================= */}
      {subTab === 'cattle' && (
        <div className="space-y-3">
          {/* Vaccine Alert Header */}
          {summary.alertTotal > 0 ? (
            <div
              className="rounded-2xl p-3 flex items-center justify-between gap-2"
              style={{ background: 'var(--clay-wash)', border: '1px solid rgba(192,73,47,0.28)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
                  style={{ background: 'var(--clay)' }}
                >
                  <Syringe className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--clay)]">
                    {summary.overdue} Overdue · {summary.due} Due Soon
                  </div>
                  <div className="text-[11px] text-[var(--ink-soft)] truncate">
                    {getShedName(data, shedFilter)} · Open Reminders for batch logging
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSubTab('reminders')}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-bold shrink-0"
                style={{ background: 'var(--porcelain)', color: 'var(--clay)' }}
              >
                Reminders
              </button>
            </div>
          ) : (
            <div
              className="rounded-2xl p-3 flex items-center justify-between"
              style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Check className="w-4 h-4" />
                All {summary.totalCattle} cattle schedules up to date!
              </div>
              <button
                onClick={() => openBatchModal('Deworming')}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                style={{ background: 'var(--porcelain)', color: 'var(--emerald)' }}
              >
                + Batch Log
              </button>
            </div>
          )}

          {/* Filter Bar + Add Animal */}
          <div className="flex items-center gap-2">
            <div className="ms-well grid grid-cols-5 p-1 rounded-[14px] flex-1">
              {(
                [
                  { id: 'all', label: `All ${summary.totalCattle}` },
                  { id: 'Buffalo', label: 'Buff' },
                  { id: 'Cow', label: 'Cow' },
                  { id: 'Calf', label: 'Calf' },
                  { id: 'due', label: `Due (${summary.alertTotal})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id)}
                  className="py-1.5 px-1 rounded-[11px] text-[11px] font-semibold transition-all"
                  style={{
                    background: filter === tab.id ? 'var(--porcelain)' : 'transparent',
                    color: filter === tab.id ? 'var(--ink)' : 'var(--ink-soft)',
                    boxShadow: filter === tab.id ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                setShedId(shedFilter === 'shed2' ? 'shed2' : 'shed1');
                setAddOpen(true);
              }}
              className="h-9 px-3 rounded-[14px] text-xs font-bold inline-flex items-center gap-1 shrink-0"
              style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>

          {/* 2-Column 3D Flip Grid */}
          {filteredCattle.length === 0 ? (
            <div className="ms-card p-6 text-center text-xs text-[var(--ink-soft)]">
              No animals match this filter.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {filteredCattle.map((a) => {
                const vac = getAnimalVaccineStatus(a);
                const ringColor =
                  vac.status === 'overdue'
                    ? 'var(--clay)'
                    : vac.status === 'due'
                      ? 'var(--gold)'
                      : 'var(--emerald)';
                const chipBg =
                  vac.status === 'overdue'
                    ? 'var(--clay-wash)'
                    : vac.status === 'due'
                      ? 'var(--gold-wash)'
                      : 'var(--emerald-wash)';
                const isS1 = a.shedId === 'shed1';
                const isFlipped = !!flippedIds[a.id];
                const calfNow = isCalfOn(a);
                const sortedSchedules = [...(a.schedules || [])].sort((x, y) =>
                  x.nextDueDate.localeCompare(y.nextDueDate)
                );

                return (
                  <div key={a.id} className="flip-scene cursor-pointer" onClick={() => toggleFlip(a.id)}>
                    <div className={`flip-card ${isFlipped ? 'flipped' : ''}`}>
                      {/* FRONT FACE */}
                      <div className="flip-face ms-card p-3 flex flex-col justify-between">
                        <div className="flex items-start justify-between gap-1">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="font-serif-display text-sm font-bold leading-none text-[var(--ink)]">
                                {a.tag}
                              </span>
                              <span
                                className="px-1.5 py-0.2 rounded text-[9px] font-bold"
                                style={{
                                  background: isS1 ? 'var(--shed1-wash)' : 'var(--shed2-wash)',
                                  color: isS1 ? 'var(--shed1)' : 'var(--shed2)'
                                }}
                              >
                                {isS1 ? 'S1' : 'S2'}
                              </span>
                              {calfNow && (
                                <span
                                  className="px-1 py-0.2 rounded text-[8px] font-bold"
                                  style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                                >
                                  1m
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold text-[var(--ink-soft)] truncate mt-1">
                              {a.name}
                            </div>
                          </div>

                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                            style={{
                              border: `2.5px solid ${ringColor}`,
                              background: 'var(--canvas)',
                              color: 'var(--ink)'
                            }}
                          >
                            {a.type[0]}
                          </div>
                        </div>

                        <div className="my-1">
                          <div className="flex items-baseline justify-between mb-0.5">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                              {a.dailyYieldL > 0 ? '7d Yield' : 'Schedule'}
                            </span>
                            <span className="text-xs font-bold tabular text-[var(--ink)]">
                              {a.dailyYieldL > 0 ? `${a.dailyYieldL} L/d` : calfNow ? 'Calf (<2y)' : a.type}
                            </span>
                          </div>
                          <Sparkline values={a.sparkline} color={a.type === 'Buffalo' ? '#4A4458' : '#E5A32B'} />
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold truncate"
                            style={{ background: chipBg, color: ringColor }}
                          >
                            {vac.label}
                          </span>
                          <span className="text-[10px] font-medium text-[var(--ink-faint)]">Flip ↻</span>
                        </div>
                      </div>

                      {/* BACK FACE */}
                      <div className="flip-face flip-back p-3 flex flex-col justify-between">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-serif-display text-xs font-bold truncate">
                            {a.tag} · {a.name}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveAnimalShed(a.id, isS1 ? 'shed2' : 'shed1');
                            }}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0"
                            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                            title="Move to other shed"
                          >
                            <ArrowLeftRight className="w-2.5 h-2.5" />
                            {isS1 ? '→S2' : '→S1'}
                          </button>
                        </div>

                        <div className="space-y-1 my-1 text-[10px]">
                          {sortedSchedules.slice(0, 3).map((sch) => (
                            <div key={sch.id} className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-[var(--ink)] truncate">{sch.protocol}</span>
                              <span className="tabular font-bold text-[var(--ink-soft)] shrink-0">
                                {formatDateShort(sch.nextDueDate)}
                              </span>
                            </div>
                          ))}
                          <div className="text-[9.5px] text-[var(--ink-faint)] truncate pt-0.5">
                            {a.breed} · {calfNow ? 'Calf cycle (1m deworm)' : 'Mother cycle (3m deworm)'}
                          </div>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onLogVaccine(a.id, sortedSchedules[0]?.protocol || a.nextVaccineName);
                            toggleFlip(a.id);
                          }}
                          className="w-full py-1.5 rounded-xl text-[10.5px] font-bold transition-transform active:scale-95"
                          style={{
                            background: vac.status === 'clear' ? 'var(--emerald-wash)' : 'var(--emerald)',
                            color: vac.status === 'clear' ? 'var(--emerald)' : '#FFFDF9'
                          }}
                        >
                          Mark {sortedSchedules[0]?.protocol || a.nextVaccineName} Done
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: REMINDERS & AGE-BASED BATCH SCHEDULER                  */}
      {/* ================================================================= */}
      {subTab === 'reminders' && (
        <div className="space-y-3">
          {/* Action Strip: Log Batch | Phone Calendar (.ics) | Alerts */}
          <div className="ms-card p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[var(--ink)]">Vaccination &amp; Deworming Reminders</div>
                <div className="text-[11px] text-[var(--ink-soft)]">
                  Auto-calculates 3 months for Mothers · 1 month for Calves (&lt;2 yrs)
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => openBatchModal('Deworming')}
                className="py-2 px-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 text-[#FFFDF9] active:scale-95 transition-transform"
                style={{ background: 'var(--ink)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Log Batch
              </button>
              <button
                onClick={handleDownloadIcs}
                className="py-2 px-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-transform"
                style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                Calendar .ics
              </button>
              <button
                onClick={handleEnableNotifications}
                className="py-2 px-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-transform"
                style={{
                  background: notifPerm === 'granted' ? 'var(--emerald-wash)' : 'var(--porcelain)',
                  color: notifPerm === 'granted' ? 'var(--emerald)' : 'var(--ink-soft)',
                  border: '1px solid var(--hairline)'
                }}
              >
                {notifPerm === 'granted' ? (
                  <BellRing className="w-3.5 h-3.5" />
                ) : (
                  <Bell className="w-3.5 h-3.5" />
                )}
                {notifPerm === 'granted' ? 'Alerts On' : 'Alerts'}
              </button>
            </div>
          </div>

          {/* Grouped Reminder Batches */}
          {batches.length === 0 ? (
            <div className="ms-card p-6 text-center space-y-2.5">
              <div className="text-xs font-semibold text-[var(--ink-soft)]">
                No vaccination or deworming schedules yet.
              </div>
              <button
                onClick={() => openBatchModal('Deworming')}
                className="px-4 py-2 rounded-full text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                + Log First Deworming / Vaccine Batch
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {batches.map((batch) => {
                const isOverdue = batch.status === 'overdue';
                const isDue = batch.status === 'due';
                const accent = isOverdue
                  ? 'var(--clay)'
                  : isDue
                    ? 'var(--gold-deep)'
                    : 'var(--emerald)';
                const badgeBg = isOverdue
                  ? 'var(--clay-wash)'
                  : isDue
                    ? 'var(--gold-wash)'
                    : 'var(--emerald-wash)';
                const med = batch.medicineId
                  ? data.medicines.find((m) => m.id === batch.medicineId)
                  : undefined;

                const statusText =
                  batch.daysDiff < 0
                    ? `Overdue · ${Math.abs(batch.daysDiff)}d`
                    : batch.daysDiff === 0
                      ? 'Due Today'
                      : `In ${batch.daysDiff}d`;

                return (
                  <div
                    key={batch.key}
                    className="ms-card p-3.5 space-y-2.5"
                    style={{
                      borderLeft: `3.5px solid ${accent}`
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-serif-display text-sm font-bold text-[var(--ink)]">
                            {batch.protocol}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                            style={{ background: badgeBg, color: accent }}
                          >
                            {statusText}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--ink-soft)] flex items-center gap-1.5 mt-0.5">
                          <CalendarDays className="w-3 h-3" />
                          <span>
                            {formatDateShort(batch.dueDate)} ({batch.dueDate})
                          </span>
                          <span>·</span>
                          <span>
                            {batch.adultsCount > 0 ? `${batch.adultsCount} Mother${batch.adultsCount > 1 ? 's' : ''}` : ''}
                            {batch.adultsCount > 0 && batch.calvesCount > 0 ? ' · ' : ''}
                            {batch.calvesCount > 0 ? `${batch.calvesCount} Calf${batch.calvesCount > 1 ? 's' : ''}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Animal Tag Chips */}
                    <div className="flex flex-wrap gap-1">
                      {batch.items.map(({ animal }) => (
                        <span
                          key={animal.id}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-bold"
                          style={{
                            background: 'var(--canvas)',
                            border: '1px solid var(--hairline)',
                            color: 'var(--ink)'
                          }}
                        >
                          {animal.tag} {animal.name}
                          {isCalfOn(animal) ? ' (Calf)' : ''}
                        </span>
                      ))}
                    </div>

                    {/* Linked Medicine Dose Strip */}
                    {med && (
                      <div
                        className="rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                        style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Pill className="w-3.5 h-3.5 text-[var(--emerald)] shrink-0" />
                          <span className="font-bold text-[var(--ink)] truncate">{med.name}</span>
                        </div>
                        <span className="font-semibold text-[var(--ink-soft)] shrink-0">
                          Adult: <strong className="text-[var(--ink)]">{med.adultDose}</strong> · Calf:{' '}
                          <strong className="text-[var(--ink)]">{med.calfDose}</strong>
                        </span>
                      </div>
                    )}

                    {/* Action Row: Mark Done (auto-schedules next cycle!) + WhatsApp Share */}
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        onClick={() => handleMarkBatchDone(batch)}
                        className="flex-1 py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 text-[#FFFDF9] active:scale-[0.98] transition-transform"
                        style={{ background: 'var(--emerald)' }}
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
                        Mark Done &amp; Schedule Next
                      </button>
                      <a
                        href={buildWhatsAppUrl('', buildBatchReminderWhatsAppText(batch, data))}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-3 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                        style={{
                          background: 'var(--porcelain)',
                          border: '1px solid var(--hairline)',
                          color: 'var(--emerald)'
                        }}
                        title="Share Reminder on WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Share
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: PERMANENT VET MEDICINE HANDBOOK ("MEDICAL LIST")       */}
      {/* ================================================================= */}
      {subTab === 'medicines' && (
        <div className="space-y-3">
          {/* Search + Add + Paste from Google Sheets */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
              <input
                type="text"
                value={medSearch}
                onChange={(e) => setMedSearch(e.target.value)}
                placeholder="Search medicine or symptom (Fever, Deworm...)"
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
              onClick={() => setMedImportOpen(true)}
              className="h-10 px-2.5 rounded-2xl flex items-center gap-1 text-[11px] font-bold shrink-0"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
              title="Paste Medicine List from Google Sheets"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span className="hidden xs:inline">Sheets</span>
            </button>
          </div>

          {/* Medicine Kit Cards */}
          {filteredMedicines.length === 0 ? (
            <div className="ms-card p-6 text-center space-y-2">
              <div className="text-xs font-semibold text-[var(--ink-soft)]">No medicines found.</div>
              <div className="flex items-center justify-center gap-2">
                <button
                  onClick={openAddMedicine}
                  className="px-4 py-2 rounded-full text-xs font-bold"
                  style={{ background: 'var(--gold)', color: 'var(--ink)' }}
                >
                  + Add Medicine
                </button>
                <button
                  onClick={() => setMedImportOpen(true)}
                  className="px-4 py-2 rounded-full text-xs font-bold"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
                >
                  Paste from Sheets
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMedicines.map((med) => (
                <div
                  key={med.id}
                  onClick={() => openEditMedicine(med)}
                  className="ms-card p-3.5 space-y-2 cursor-pointer transition-transform active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-serif-display text-[15px] font-bold text-[var(--ink)]">
                          {med.name}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                        >
                          {formatMedicineForm(med.form)}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[var(--clay)] mt-0.5">
                        When to use: <span className="text-[var(--ink)] font-medium">{med.cause}</span>
                      </div>
                    </div>
                    <Edit3 className="w-3.5 h-3.5 text-[var(--ink-faint)] shrink-0 mt-1" />
                  </div>

                  {/* Adult vs Calf Dose Grid */}
                  <div className="grid grid-cols-2 gap-2">
                    <div
                      className="rounded-xl px-2.5 py-1.5"
                      style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                    >
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--ink-faint)]">
                        Adult / Mother Dose
                      </div>
                      <div className="text-xs font-bold text-[var(--ink)] mt-0.5">{med.adultDose}</div>
                    </div>
                    <div
                      className="rounded-xl px-2.5 py-1.5"
                      style={{ background: 'var(--gold-wash)', border: '1px solid rgba(229,163,43,0.28)' }}
                    >
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--gold-deep)]">
                        Calf Dose (&lt;2 yrs)
                      </div>
                      <div className="text-xs font-bold text-[var(--ink)] mt-0.5">{med.calfDose}</div>
                    </div>
                  </div>

                  <div className="text-[11px] text-[var(--ink-soft)] leading-relaxed">
                    <strong className="text-[var(--ink)]">How to use:</strong> {med.usage}
                    {med.notes && (
                      <div className="mt-0.5 text-[10.5px] text-[var(--ink-faint)]">Note: {med.notes}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 1: ADD CATTLE (WITH OPTIONAL BIRTH DATE FOR CALF AGE MATH)  */}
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
              <h3 className="font-serif-display text-lg font-bold">Add Buffalo / Cow / Calf</h3>
              <button
                onClick={() => setAddOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAnimal} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  placeholder={`Tag (e.g. MS-${data.herd.length + 1})`}
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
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
                <select
                  value={shedId}
                  onChange={(e) => setShedId(e.target.value as ShedId)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="shed1">{data.settings.sheds.shed1.name}</option>
                  <option value="shed2">{data.settings.sheds.shed2.name}</option>
                </select>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as AnimalType)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="Buffalo">Buffalo (Mother)</option>
                  <option value="Cow">Cow (Mother)</option>
                  <option value="Calf">Calf (&lt;2 yrs · 1m deworm)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={breed}
                  onChange={(e) => setBreed(e.target.value)}
                  placeholder="Breed (e.g. Murrah)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <input
                  type="number"
                  step="0.5"
                  value={dailyYieldL}
                  onChange={(e) => setDailyYieldL(e.target.value)}
                  disabled={type === 'Calf'}
                  placeholder="Daily Milk (L)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-bold tabular outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Birth Date (optional — auto-switches calf 1m → adult 3m at 2 years)
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={nextVaccineName}
                  onChange={(e) => setNextVaccineName(e.target.value)}
                  placeholder="First Schedule (Deworming)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <input
                  type="date"
                  value={nextVaccineDue}
                  onChange={(e) => setNextVaccineDue(e.target.value)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                Save to Herd ✓
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2: BATCH PROTOCOL LOG (DEWORMING / VACCINATION)             */}
      {/* ================================================================= */}
      {batchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setBatchModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
              <div>
                <h3 className="font-serif-display text-base font-bold text-[var(--ink)]">
                  Log Batch Vaccination / Deworming
                </h3>
                <div className="text-[11px] text-[var(--ink-soft)]">
                  Select calves &amp; mothers — exact calendar reminders set automatically
                </div>
              </div>
              <button
                onClick={() => setBatchModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBatch} className="p-4 overflow-y-auto space-y-3">
              {/* Protocol Quick Presets */}
              <div className="flex flex-wrap gap-1.5">
                {PROTOCOL_DEFAULTS.map((p) => {
                  const active = batchProtocol === p.protocol;
                  return (
                    <button
                      type="button"
                      key={p.protocol}
                      onClick={() => applyProtocolPreset(p.protocol)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold transition-all"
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

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Protocol Name
                  </label>
                  <input
                    required
                    value={batchProtocol}
                    onChange={(e) => setBatchProtocol(e.target.value)}
                    placeholder="e.g. Deworming"
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Date Done (backdate OK)
                  </label>
                  <input
                    type="date"
                    required
                    value={batchDoneDate}
                    onChange={(e) => setBatchDoneDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="ms-card p-2">
                  <div className="text-[10px] font-semibold text-[var(--ink-soft)]">Mother Next Reminder (mo)</div>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={batchAdultMonths}
                    onChange={(e) => setBatchAdultMonths(e.target.value)}
                    className="w-full font-serif-display text-base font-bold bg-transparent outline-none tabular"
                  />
                </label>
                <label className="ms-card p-2">
                  <div className="text-[10px] font-semibold text-[var(--gold-deep)]">Calf (&lt;2y) Reminder (mo)</div>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={batchCalfMonths}
                    onChange={(e) => setBatchCalfMonths(e.target.value)}
                    className="w-full font-serif-display text-base font-bold bg-transparent outline-none tabular"
                  />
                </label>
              </div>

              {/* Linked Medicine & Live Dose Preview */}
              <div>
                <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Medicine Used (optional — shows exact dose)
                </label>
                <select
                  value={batchMedicineId}
                  onChange={(e) => setBatchMedicineId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="">-- Select from Medicine Kit (optional) --</option>
                  {data.medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatMedicineForm(m.form)})
                    </option>
                  ))}
                </select>
                {selectedBatchMed && (
                  <div
                    className="mt-1.5 rounded-xl px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                    style={{ background: 'var(--gold-wash)', color: 'var(--ink)' }}
                  >
                    <span>
                      Adult: <strong>{selectedBatchMed.adultDose}</strong>
                    </span>
                    <span>
                      Calf: <strong>{selectedBatchMed.calfDose}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Quick Select Animal Groups */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[var(--ink)]">
                    Select Animals ({selectedAnimalIds.length} selected)
                  </span>
                  {selectedAnimalIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => selectPresetAnimals('clear')}
                      className="text-[10.5px] font-bold text-[var(--clay)] underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectPresetAnimals('calves')}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                  >
                    All Calves
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPresetAnimals('mothers')}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                  >
                    All Mothers
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPresetAnimals('shed1')}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--shed1-wash)', color: 'var(--shed1)' }}
                  >
                    {data.settings.sheds.shed1.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPresetAnimals('shed2')}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--shed2-wash)', color: 'var(--shed2)' }}
                  >
                    {data.settings.sheds.shed2.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPresetAnimals('all')}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                  >
                    All ({visibleHerd.length})
                  </button>
                </div>

                {/* Individual Animal Chips */}
                <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-2xl border border-[var(--hairline)] bg-[var(--porcelain)]">
                  {data.herd.map((a) => {
                    const selected = selectedAnimalIds.includes(a.id);
                    const calf = isCalfOn(a, batchDoneDate);
                    return (
                      <button
                        type="button"
                        key={a.id}
                        onClick={() => toggleSelectAnimal(a.id)}
                        className="px-2 py-1 rounded-xl text-[10.5px] font-bold transition-all"
                        style={{
                          background: selected ? 'var(--emerald)' : 'var(--canvas)',
                          color: selected ? '#FFFDF9' : 'var(--ink)',
                          border: selected ? '1px solid var(--emerald)' : '1px solid var(--hairline)'
                        }}
                      >
                        {a.tag} {a.name} {calf ? '· Calf' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                value={batchNotes}
                onChange={(e) => setBatchNotes(e.target.value)}
                placeholder="Optional note (e.g. Vet Dr. Rao visited)"
                className="w-full px-3 py-2 rounded-xl text-xs font-medium outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />

              {/* Exact Computed Reminder Preview */}
              {selectedAnimalIds.length > 0 && (
                <div
                  className="rounded-2xl p-3 space-y-1 text-[11px]"
                  style={{ background: 'var(--emerald-wash)', border: '1px solid rgba(31,122,82,0.22)' }}
                >
                  <div className="font-bold text-[var(--emerald)]">Exact Next Reminders Calculated:</div>
                  {batchPreview.mothersCount > 0 && (
                    <div className="text-[var(--ink)]">
                      • <strong>{batchPreview.mothersCount} Mother(s)</strong> (+{batchPreview.adultMonths}m) →{' '}
                      <strong>{formatDateShort(batchPreview.motherNextDue)}</strong> ({batchPreview.motherNextDue})
                    </div>
                  )}
                  {batchPreview.calvesCount > 0 && (
                    <div className="text-[var(--ink)]">
                      • <strong>{batchPreview.calvesCount} Calf(s)</strong> (+{batchPreview.calfMonths}m) →{' '}
                      <strong>{formatDateShort(batchPreview.calfNextDue)}</strong> ({batchPreview.calfNextDue})
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={selectedAnimalIds.length === 0}
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9] disabled:opacity-40"
                style={{ background: 'var(--emerald)' }}
              >
                Save {batchProtocol} for {selectedAnimalIds.length || ''} Cattle ✓
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 3: ADD / EDIT MEDICINE                                      */}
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
                {editingMedId ? 'Edit Medicine Details' : 'Add Veterinary Medicine'}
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
                    title="Delete Medicine"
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
                    Form / Route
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
                    Adult / Mother Dose *
                  </label>
                  <input
                    required
                    value={medAdultDose}
                    onChange={(e) => setMedAdultDose(e.target.value)}
                    placeholder="e.g. 20 ml IM"
                    className="w-full px-3 py-2.5 rounded-2xl text-xs font-bold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-semibold text-[var(--gold-deep)] block mb-1">
                    Calf Dose (&lt;2 yrs) *
                  </label>
                  <input
                    required
                    value={medCalfDose}
                    onChange={(e) => setMedCalfDose(e.target.value)}
                    placeholder="e.g. 5 ml IM"
                    className="w-full px-3 py-2.5 rounded-2xl text-xs font-bold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>
              </div>

              <div>
                <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                  How to Use / Instructions *
                </label>
                <textarea
                  required
                  rows={2}
                  value={medUsage}
                  onChange={(e) => setMedUsage(e.target.value)}
                  placeholder="e.g. Deep intramuscular injection in neck muscle once daily for 2-3 days"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none resize-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div>
                <label className="text-[10.5px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Vet Notes / Precautions (optional)
                </label>
                <input
                  value={medNotes}
                  onChange={(e) => setMedNotes(e.target.value)}
                  placeholder="e.g. Do not give on empty stomach"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                {editingMedId ? 'Save Medicine Changes ✓' : 'Add to Medicine Kit ✓'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Shared Google Sheets Paste Importer for Medicines */}
      <PasteImportSheet
        open={medImportOpen}
        kind="medicines"
        onClose={() => setMedImportOpen(false)}
        onImportMedicines={onUpsertMedicinesBatch}
      />
    </div>
  );
};
