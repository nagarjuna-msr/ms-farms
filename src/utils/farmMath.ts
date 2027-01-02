import type {
  Animal,
  AnimalSchedule,
  Customer,
  Expense,
  FarmData,
  IncomeEntry,
  MedicineForm,
  SessionType,
  ShedFilter,
  ShedId
} from '../types';
import { addDaysISO, todayISO } from '../data/seed';

export function formatINR(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}₹${Math.abs(Math.round(amount)).toLocaleString('en-IN')}`;
}

export function formatDateShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatMonthLabel(monthISO: string): string {
  const [y, m] = monthISO.split('-').map(Number);
  if (!y || !m) return monthISO;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function formatExpenseCategory(cat: string): string {
  if (cat === 'Feed (దాణా)') return 'Feed';
  if (cat === 'Green & Dry Fodder') return 'Fodder';
  if (cat === 'Vet & Vaccines') return 'Medicine & Vet';
  if (cat === 'Misc & Maintenance') return 'Misc';
  return cat;
}

export function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// =============================================================================
// EXACT CALENDAR MONTH MATH & AGE-BASED CALF (<24 MONTHS) DERIVATION
// =============================================================================
export function addMonthsISO(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const totalMonths = y * 12 + (m - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
  const clampedDay = Math.min(d, lastDayOfTargetMonth);
  return `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function monthsBetweenISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  if (!y1 || !y2) return 99;
  let months = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) months -= 1;
  return Math.max(0, months);
}

export function isCalfOn(animal: Animal, refDate = todayISO()): boolean {
  if (animal.birthDate) {
    return monthsBetweenISO(animal.birthDate, refDate) < 24;
  }
  return animal.type === 'Calf';
}

export function getScheduleIntervalMonths(
  schedule: Pick<AnimalSchedule, 'adultIntervalMonths' | 'calfIntervalMonths'>,
  animal: Animal,
  refDate = todayISO()
): number {
  return isCalfOn(animal, refDate) ? schedule.calfIntervalMonths : schedule.adultIntervalMonths;
}

export function syncAnimalEarliestVaccine(animal: Animal): Animal {
  if (!animal.schedules || animal.schedules.length === 0) return animal;
  const activeSchedules = animal.schedules.filter((s) => s.reminderEnabled !== false);
  const pool = activeSchedules.length > 0 ? activeSchedules : animal.schedules;
  const sorted = [...pool].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  return {
    ...animal,
    nextVaccineName: sorted[0].protocol,
    nextVaccineDue: sorted[0].nextDueDate
  };
}

export function getGestationMonths(animalType: Animal['type']): number {
  return animalType === 'Cow' ? 9 : 10;
}

export function getExpectedCalvingDate(aiDate: string, animalType: Animal['type']): string {
  return addMonthsISO(aiDate, getGestationMonths(animalType));
}

export type BreedingAlertStage = 'none' | 'pd_due' | 'dry_off' | 'pre_delivery';

export function getBreedingSummary(animal: Animal, refDate = todayISO(), leadDays = 14): {
  active: boolean;
  effectiveStatus: 'waiting_pd' | 'pregnant' | 'near_calving' | 'delivered' | 'none';
  alertStage: BreedingAlertStage;
  isUrgentAlert: boolean;
  daysToCalving: number | null;
  pdCheckDueDate: string | null;
  daysToPdCheck: number | null;
  dryOffDate: string | null;
  daysToDryOff: number | null;
  preDeliveryDate: string | null;
  isPdDue: boolean;
  isDryOffDue: boolean;
  isPreDeliveryDue: boolean;
  badgeLabel: string;
} {
  const b = animal.breeding;
  if (!b || !b.aiDate) {
    return {
      active: false,
      effectiveStatus: 'none',
      alertStage: 'none',
      isUrgentAlert: false,
      daysToCalving: null,
      pdCheckDueDate: null,
      daysToPdCheck: null,
      dryOffDate: null,
      daysToDryOff: null,
      preDeliveryDate: null,
      isPdDue: false,
      isDryOffDue: false,
      isPreDeliveryDue: false,
      badgeLabel: ''
    };
  }
  const pdCheckDueDate = addMonthsISO(b.aiDate, 2); // ~60 days post-AI PD check
  const dryOffDate = addMonthsISO(b.aiDate, 7); // 7-month Stop Milking / Dry-Off milestone
  const preDeliveryDate = addDaysISO(b.expectedCalvingDate, -10); // 10-day pre-delivery prep alert
  const daysToPdCheck = daysDiffISO(refDate, pdCheckDueDate);
  const daysToDryOff = daysDiffISO(refDate, dryOffDate);
  const daysToCalving = daysDiffISO(refDate, b.expectedCalvingDate);

  // 1. Delivered -> inactive
  if (b.pdStatus === 'delivered') {
    return {
      active: false,
      effectiveStatus: 'delivered',
      alertStage: 'none',
      isUrgentAlert: false,
      daysToCalving: 0,
      pdCheckDueDate,
      daysToPdCheck,
      dryOffDate,
      daysToDryOff,
      preDeliveryDate,
      isPdDue: false,
      isDryOffDue: false,
      isPreDeliveryDue: false,
      badgeLabel: 'Delivered'
    };
  }

  // 2. Waiting PD -> only emits 60-day PD Check alert (blocks Dry-Off & Pre-Delivery until PD confirmed)
  if (b.pdStatus === 'waiting_pd') {
    const isPdDue = daysToPdCheck <= leadDays;
    return {
      active: true,
      effectiveStatus: 'waiting_pd',
      alertStage: isPdDue ? 'pd_due' : 'none',
      isUrgentAlert: isPdDue,
      daysToCalving,
      pdCheckDueDate,
      daysToPdCheck,
      dryOffDate,
      daysToDryOff,
      preDeliveryDate,
      isPdDue,
      isDryOffDue: false,
      isPreDeliveryDue: false,
      badgeLabel:
        daysToPdCheck < 0
          ? `PD Overdue · ${Math.abs(daysToPdCheck)}d`
          : daysToPdCheck === 0
            ? 'PD Check Today'
            : `PD in ${daysToPdCheck}d`
    };
  }

  // 3. 10-day Pre-Delivery alert (highest priority once confirmed pregnant!)
  if (b.pdStatus === 'near_calving' || daysToCalving <= 10) {
    return {
      active: true,
      effectiveStatus: 'near_calving',
      alertStage: 'pre_delivery',
      isUrgentAlert: true,
      daysToCalving,
      pdCheckDueDate,
      daysToPdCheck,
      dryOffDate,
      daysToDryOff,
      preDeliveryDate,
      isPdDue: false,
      isDryOffDue: false,
      isPreDeliveryDue: true,
      badgeLabel:
        daysToCalving < 0
          ? `Delivery Overdue · ${Math.abs(daysToCalving)}d`
          : daysToCalving === 0
            ? 'Delivery Today!'
            : `Delivery in ${daysToCalving}d`
    };
  }

  // 4. 7-Month Stop Milking / Dry-Off reminder (clears as soon as dryOffDoneDate is logged!)
  if (!b.dryOffDoneDate && daysToDryOff <= leadDays) {
    return {
      active: true,
      effectiveStatus: 'pregnant',
      alertStage: 'dry_off',
      isUrgentAlert: true,
      daysToCalving,
      pdCheckDueDate,
      daysToPdCheck,
      dryOffDate,
      daysToDryOff,
      preDeliveryDate,
      isPdDue: false,
      isDryOffDue: true,
      isPreDeliveryDue: false,
      badgeLabel:
        daysToDryOff <= 0
          ? 'Stop Milking · 7m Due'
          : `Stop Milking in ${daysToDryOff}d`
    };
  }

  // 5. Healthy pregnant / dry period tracking toward EDD
  const badgeLabel = b.dryOffDoneDate
    ? daysToCalving <= 30
      ? `Dry · ${daysToCalving}d to Delivery`
      : `Dry Period · ${Math.max(1, Math.round(daysToCalving / 30))}m left`
    : daysToCalving <= 30
      ? `Calving in ${daysToCalving}d`
      : `Pregnant · ${Math.max(1, Math.round(daysToCalving / 30))}m left`;

  return {
    active: true,
    effectiveStatus: 'pregnant',
    alertStage: 'none',
    isUrgentAlert: false,
    daysToCalving,
    pdCheckDueDate,
    daysToPdCheck,
    dryOffDate,
    daysToDryOff,
    preDeliveryDate,
    isPdDue: false,
    isDryOffDue: false,
    isPreDeliveryDue: false,
    badgeLabel
  };
}

export interface HomeHerdAlert {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  tone: 'clay' | 'gold' | 'emerald';
  priority: number; // 0 = critical/overdue, 1 = due soon
  daysDiff: number;
  targetSubTab: 'cattle' | 'calving';
}

export function getHomeHerdAlerts(data: FarmData, refDate = todayISO()): HomeHerdAlert[] {
  const leadDays = data.settings.alertLeadDays ?? 14;
  const alerts: HomeHerdAlert[] = [];

  // 1. Breeding & Calving alerts (Pre-Delivery 10d -> Dry-Off 7m -> 60d PD Check)
  for (const a of data.herd) {
    const b = getBreedingSummary(a, refDate, leadDays);
    if (!b.isUrgentAlert) continue;

    if (b.alertStage === 'pre_delivery') {
      const d = b.daysToCalving ?? 0;
      alerts.push({
        id: `breed-predel-${a.id}`,
        title: `${a.name} (${a.tag}) · Delivery Watch`,
        subtitle: `Expected ${formatDateShort(a.breeding!.expectedCalvingDate)} · Keep Calcium Gel & Exapar ready`,
        badge: b.badgeLabel,
        tone: 'clay',
        priority: 0,
        daysDiff: d,
        targetSubTab: 'calving'
      });
    } else if (b.alertStage === 'dry_off') {
      const d = b.daysToDryOff ?? 0;
      alerts.push({
        id: `breed-dry-${a.id}`,
        title: `${a.name} (${a.tag}) · Stop Milking (7m)`,
        subtitle: `Dry-off due ${formatDateShort(b.dryOffDate!)} · Give 2–3 months rest before calving`,
        badge: b.badgeLabel,
        tone: d <= 0 ? 'clay' : 'gold',
        priority: d <= 0 ? 0 : 1,
        daysDiff: d,
        targetSubTab: 'calving'
      });
    } else if (b.alertStage === 'pd_due') {
      const d = b.daysToPdCheck ?? 0;
      alerts.push({
        id: `breed-pd-${a.id}`,
        title: `${a.name} (${a.tag}) · 60-Day PD Check`,
        subtitle: `AI done ${formatDateShort(a.breeding!.aiDate)} · Confirm pregnancy with vet`,
        badge: b.badgeLabel,
        tone: d < 0 ? 'clay' : 'gold',
        priority: d < 0 ? 0 : 1,
        daysDiff: d,
        targetSubTab: 'calving'
      });
    }
  }

  // 2. Deworming & Vaccination batches due / overdue
  const batches = getGroupedReminderBatches(data, 'all', refDate).filter(
    (x) => x.status === 'overdue' || x.status === 'due'
  );
  for (const batch of batches) {
    alerts.push({
      id: `batch-${batch.key}`,
      title: `${batch.protocol} · ${batch.items.length} ${batch.items.length === 1 ? 'animal' : 'animals'}`,
      subtitle: `${batch.adultsCount ? `${batch.adultsCount} adult` : ''}${batch.adultsCount && batch.calvesCount ? ' · ' : ''}${batch.calvesCount ? `${batch.calvesCount} calf` : ''} · Due ${formatDateShort(batch.dueDate)}`,
      badge:
        batch.daysDiff < 0
          ? `Overdue · ${Math.abs(batch.daysDiff)}d`
          : batch.daysDiff === 0
            ? 'Due Today'
            : `In ${batch.daysDiff}d`,
      tone: batch.status === 'overdue' ? 'clay' : 'gold',
      priority: batch.status === 'overdue' ? 0 : 1,
      daysDiff: batch.daysDiff,
      targetSubTab: 'cattle'
    });
  }

  return alerts.sort((a, b) => a.priority - b.priority || a.daysDiff - b.daysDiff);
}

export function daysDiffISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const t1 = new Date(y1, m1 - 1, d1).getTime();
  const t2 = new Date(y2, m2 - 1, d2).getTime();
  return Math.round((t2 - t1) / 86400000);
}

export function formatMedicineForm(form: MedicineForm): string {
  switch (form) {
    case 'INJ_IM': return 'Injection IM';
    case 'INJ_IV': return 'Injection IV';
    case 'ORAL_LIQUID': return 'Oral Liquid';
    case 'BOLUS': return 'Bolus / Tablet';
    case 'TOPICAL': return 'Topical / Spray';
    default: return 'Other';
  }
}

export interface FlattenedScheduleDue {
  animal: Animal;
  schedule: AnimalSchedule;
  status: 'overdue' | 'due' | 'clear';
  daysDiff: number;
  label: string;
}

export function getFlattenedSchedules(
  data: FarmData,
  shedFilter: ShedFilter = 'all',
  refDate = todayISO()
): FlattenedScheduleDue[] {
  const leadDays = data.settings.alertLeadDays ?? 14;
  const out: FlattenedScheduleDue[] = [];
  for (const animal of data.herd) {
    if (shedFilter !== 'all' && animal.shedId !== shedFilter) continue;
    const list = animal.schedules?.length ? animal.schedules : [];
    for (const schedule of list) {
      if (schedule.reminderEnabled === false) continue;
      const daysDiff = daysDiffISO(refDate, schedule.nextDueDate);
      const status: 'overdue' | 'due' | 'clear' =
        daysDiff < 0 ? 'overdue' : daysDiff <= leadDays ? 'due' : 'clear';
      const label =
        daysDiff < 0
          ? `Overdue · ${Math.abs(daysDiff)}d`
          : daysDiff === 0
            ? 'Due Today'
            : daysDiff <= leadDays
              ? `Due in ${daysDiff}d`
              : `In ${daysDiff}d`;
      out.push({ animal, schedule, status, daysDiff, label });
    }
  }
  return out.sort((a, b) => a.daysDiff - b.daysDiff);
}

export interface GroupedReminderBatch {
  key: string;
  protocol: string;
  dueDate: string;
  daysDiff: number;
  status: 'overdue' | 'due' | 'clear';
  items: FlattenedScheduleDue[];
  calvesCount: number;
  adultsCount: number;
  medicineId?: string;
}

export function getGroupedReminderBatches(
  data: FarmData,
  shedFilter: ShedFilter = 'all',
  refDate = todayISO()
): GroupedReminderBatch[] {
  const flat = getFlattenedSchedules(data, shedFilter, refDate);
  const map = new Map<string, GroupedReminderBatch>();

  for (const item of flat) {
    const key = `${item.schedule.protocol}__${item.schedule.nextDueDate}`;
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        protocol: item.schedule.protocol,
        dueDate: item.schedule.nextDueDate,
        daysDiff: item.daysDiff,
        status: item.status,
        items: [],
        calvesCount: 0,
        adultsCount: 0,
        medicineId: item.schedule.medicineId
      };
      map.set(key, group);
    }
    group.items.push(item);
    if (isCalfOn(item.animal, refDate)) group.calvesCount++;
    else group.adultsCount++;
    if (!group.medicineId && item.schedule.medicineId) group.medicineId = item.schedule.medicineId;
  }

  return Array.from(map.values()).sort((a, b) => a.daysDiff - b.daysDiff);
}

export function buildBatchReminderWhatsAppText(batch: GroupedReminderBatch, data: FarmData): string {
  const farmName = data.settings.farmName || 'MS Farms';
  const tags = batch.items.map((x) => `${x.animal.tag} ${x.animal.name}`).join(', ');
  const med = batch.medicineId ? data.medicines.find((m) => m.id === batch.medicineId) : undefined;
  return [
    `*${farmName} — Health Reminder*`,
    `Protocol: *${batch.protocol}*`,
    `Due Date: ${formatDateShort(batch.dueDate)} (${batch.dueDate})`,
    `Animals (${batch.items.length}): ${tags}`,
    med ? `Medicine: ${med.name} (${formatMedicineForm(med.form)})` : null,
    med ? `Dose: Adult ${med.adultDose} | Calf ${med.calfDose}` : null
  ]
    .filter(Boolean)
    .join('\n');
}

// =============================================================================
// DELIVERIES, YIELDS, BALANCE & BILLING
// =============================================================================
export function overrideKey(date: string, session: SessionType, customerId: string): string {
  return `${date}_${session}_${customerId}`;
}

export function getCustomerRate(customer: Customer, data: FarmData): number {
  if (customer.customRate && customer.customRate > 0) return customer.customRate;
  return customer.milkType === 'buffalo' ? data.settings.rates.buffalo : data.settings.rates.cow;
}

export function getEffectiveDelivery(
  data: FarmData,
  date: string,
  session: SessionType,
  customer: Customer
): { regular: number; qty: number; off: boolean; isChanged: boolean } {
  const regular = session === 'morning' ? customer.morningRegular : customer.eveningRegular;
  const ov = data.deliveryOverrides[overrideKey(date, session, customer.id)];
  if (!ov) {
    return { regular, qty: regular, off: false, isChanged: false };
  }
  const qty = ov.off ? 0 : ov.qty;
  return {
    regular,
    qty,
    off: ov.off,
    isChanged: ov.off || qty !== regular
  };
}

export function getSessionMilkYield(
  data: FarmData,
  date: string,
  session: SessionType
): { buffalo: number; cow: number; total: number } {
  const entry = data.dailyYields[date];
  if (entry?.buffalo && entry?.cow) {
    const b = entry.buffalo[session];
    const c = entry.cow[session];
    return { buffalo: +b.toFixed(1), cow: +c.toFixed(1), total: +(b + c).toFixed(1) };
  }
  if (entry) {
    const sum = entry.shed1[session] + entry.shed2[session];
    const b = +(sum * 0.74).toFixed(1);
    const c = +(sum - b).toFixed(1);
    return { buffalo: b, cow: c, total: +sum.toFixed(1) };
  }
  const b = session === 'morning' ? 46.0 : 33.0;
  const c = session === 'morning' ? 15.5 : 11.0;
  return { buffalo: b, cow: c, total: +(b + c).toFixed(1) };
}

export function getShedYieldForSession(
  data: FarmData,
  date: string,
  session: SessionType,
  shedFilter: ShedFilter
): number {
  if (shedFilter === 'all') {
    return getSessionMilkYield(data, date, session).total;
  }
  const entry = data.dailyYields[date];
  if (!entry) {
    const s1 = session === 'morning' ? 35.5 : 25.0;
    const s2 = session === 'morning' ? 26.0 : 19.0;
    return shedFilter === 'shed1' ? s1 : s2;
  }
  return entry[shedFilter][session];
}

export function getSessionStats(
  data: FarmData,
  date: string,
  session: SessionType,
  shedFilter: ShedFilter = 'all'
) {
  const customers = data.customers.filter(
    (c) => c.active && (shedFilter === 'all' || c.shedId === shedFilter)
  );

  let scheduled = 0;
  let delivered = 0;
  let buffaloL = 0;
  let cowL = 0;
  let activeHomes = 0;
  const totalAssignedHomes = customers.length;
  let offCount = 0;
  let revenue = 0;
  const exceptions: Array<{
    customer: Customer;
    kind: 'off' | 'extra' | 'less';
    label: string;
    delta: number;
  }> = [];

  for (const c of customers) {
    const eff = getEffectiveDelivery(data, date, session, c);
    if (eff.regular === 0 && eff.qty === 0 && !eff.off) continue;

    scheduled += eff.regular;
    delivered += eff.qty;
    if (eff.qty > 0) activeHomes++;
    if (c.milkType === 'buffalo') buffaloL += eff.qty;
    else cowL += eff.qty;
    revenue += eff.qty * getCustomerRate(c, data);

    if (eff.off) {
      offCount++;
      exceptions.push({ customer: c, kind: 'off', label: 'Off today', delta: -eff.regular });
    } else if (eff.qty !== eff.regular) {
      const delta = +(eff.qty - eff.regular).toFixed(1);
      exceptions.push({
        customer: c,
        kind: delta > 0 ? 'extra' : 'less',
        label: `${delta > 0 ? '+' : ''}${delta} L`,
        delta
      });
    }
  }

  return {
    scheduled: +scheduled.toFixed(1),
    delivered: +delivered.toFixed(1),
    buffaloL: +buffaloL.toFixed(1),
    cowL: +cowL.toFixed(1),
    activeHomes,
    totalAssignedHomes,
    offCount,
    revenue: Math.round(revenue),
    exceptions
  };
}

export function getBalanceSummary(
  data: FarmData,
  dateFilter: 'ALL' | string,
  activeDate: string,
  activeSession: SessionType
): {
  milkSales: number;
  extraIncome: number;
  totalIncome: number;
  totalExpense: number;
  net: number;
  expByCat: Record<string, number>;
  expenses: Expense[];
  incomes: IncomeEntry[];
} {
  const saved = data.savedSheets || [];
  const live = getSessionStats(data, activeDate, activeSession, 'all');
  const activeClosed = data.closedSessions[activeDate]?.[activeSession] ?? false;

  let milkSales = 0;
  if (dateFilter === 'ALL') {
    milkSales = saved.reduce((s, sh) => s + sh.salesAmount, 0) + (activeClosed ? 0 : live.revenue);
  } else {
    const savedForDate = saved.filter((sh) => sh.date === dateFilter);
    milkSales = savedForDate.reduce((s, sh) => s + sh.salesAmount, 0);
    if (dateFilter === activeDate && !activeClosed) {
      milkSales += live.revenue;
    } else if (savedForDate.length === 0 && dateFilter === activeDate) {
      milkSales = live.revenue;
    }
  }

  const incomes = (data.extraIncomes || []).filter((i) =>
    dateFilter === 'ALL' ? true : i.date === dateFilter
  );
  const expenses = data.expenses.filter((e) =>
    dateFilter === 'ALL' ? true : e.date === dateFilter
  );

  const extraIncome = incomes.reduce((s, i) => s + i.amount, 0);
  let totalExpense = 0;
  const expByCat: Record<string, number> = {};
  for (const e of expenses) {
    totalExpense += e.amount;
    const cat = formatExpenseCategory(e.category);
    expByCat[cat] = (expByCat[cat] || 0) + e.amount;
  }

  const totalIncome = milkSales + extraIncome;
  return {
    milkSales,
    extraIncome,
    totalIncome,
    totalExpense,
    net: totalIncome - totalExpense,
    expByCat,
    expenses,
    incomes
  };
}

export function getDaysInMonth(monthISO: string): string[] {
  const [y, m] = monthISO.split('-').map(Number);
  const totalDays = new Date(y, m, 0).getDate();
  const today = todayISO();
  const maxDay = monthISO === today.slice(0, 7) ? Math.min(totalDays, Number(today.slice(8, 10))) : totalDays;
  const days: string[] = [];
  for (let d = 1; d <= maxDay; d++) {
    days.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return days;
}

export function getCustomerMonthlyBill(data: FarmData, customer: Customer, monthISO: string) {
  const days = getDaysInMonth(monthISO);
  let totalLiters = 0;
  let offSessions = 0;
  let extraLiters = 0;

  for (const d of days) {
    const m = getEffectiveDelivery(data, d, 'morning', customer);
    const e = getEffectiveDelivery(data, d, 'evening', customer);
    totalLiters += m.qty + e.qty;
    if (m.off && m.regular > 0) offSessions++;
    if (e.off && e.regular > 0) offSessions++;
    if (!m.off && m.qty > m.regular) extraLiters += m.qty - m.regular;
    if (!e.off && e.qty > e.regular) extraLiters += e.qty - e.regular;
  }

  const rate = getCustomerRate(customer, data);
  const totalAmount = Math.round(totalLiters * rate);
  const paidAmount = data.payments
    .filter((p) => p.customerId === customer.id && p.month === monthISO)
    .reduce((sum, p) => sum + p.amount, 0);
  const balanceDue = Math.max(0, totalAmount - paidAmount);
  const sentInfo = data.billSent?.[`${monthISO}_${customer.id}`];

  return {
    daysCount: days.length,
    totalLiters: +totalLiters.toFixed(1),
    offSessions,
    extraLiters: +extraLiters.toFixed(1),
    rate,
    totalAmount,
    paidAmount,
    balanceDue,
    paidPct: totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 100,
    sent: Boolean(sentInfo?.sent),
    sentAt: sentInfo?.sentAt || ''
  };
}

export function getMonthlyFinances(data: FarmData, monthISO: string, shedFilter: ShedFilter = 'all') {
  const customers = data.customers.filter(
    (c) => c.active && (shedFilter === 'all' || c.shedId === shedFilter)
  );

  let totalRevenue = 0;
  let totalCollected = 0;
  let totalDue = 0;
  let totalLiters = 0;

  for (const c of customers) {
    const bill = getCustomerMonthlyBill(data, c, monthISO);
    totalRevenue += bill.totalAmount;
    totalCollected += Math.min(bill.paidAmount, bill.totalAmount);
    totalDue += bill.balanceDue;
    totalLiters += bill.totalLiters;
  }

  const monthExtraIncomes = (data.extraIncomes || []).filter((i) => i.date.startsWith(monthISO));
  const extraIncomeTotal = monthExtraIncomes.reduce((s, i) => s + i.amount, 0);

  const monthExpenses = data.expenses.filter((e) => {
    if (!e.date.startsWith(monthISO)) return false;
    if (shedFilter === 'all') return true;
    return e.shedId === shedFilter || e.shedId === 'both';
  });

  const totalExpenses = monthExpenses.reduce((sum, e) => {
    if (shedFilter !== 'all' && e.shedId === 'both') {
      return sum + Math.round(e.amount / 2);
    }
    return sum + e.amount;
  }, 0);

  return {
    totalRevenue: totalRevenue + extraIncomeTotal,
    milkRevenue: totalRevenue,
    extraIncomeTotal,
    totalCollected,
    totalDue,
    totalExpenses,
    totalLiters: +totalLiters.toFixed(1),
    netProfit: totalRevenue + extraIncomeTotal - totalExpenses,
    expenses: monthExpenses
  };
}

export function getAnimalVaccineStatus(
  animal: Animal,
  refDate = todayISO(),
  leadDays = 14
): {
  status: 'overdue' | 'due' | 'clear';
  daysDiff: number;
  label: string;
} {
  const activeSchedules = (animal.schedules || []).filter((s) => s.reminderEnabled !== false);
  let earliestDue = animal.nextVaccineDue;
  if (activeSchedules.length > 0) {
    const sorted = [...activeSchedules].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    earliestDue = sorted[0].nextDueDate;
  } else if (animal.schedules && animal.schedules.length > 0) {
    // All schedules have reminders paused
    return { status: 'clear', daysDiff: 999, label: 'Reminder Off' };
  }
  const daysDiff = daysDiffISO(refDate, earliestDue);

  if (daysDiff < 0) {
    return { status: 'overdue', daysDiff, label: `Overdue · ${Math.abs(daysDiff)}d` };
  }
  if (daysDiff <= leadDays) {
    return { status: 'due', daysDiff, label: daysDiff === 0 ? 'Due Today' : `Due in ${daysDiff}d` };
  }
  return { status: 'clear', daysDiff, label: `Clear · ${daysDiff}d` };
}

export function getHerdVaccineSummary(
  data: FarmData,
  shedFilter: ShedFilter = 'all',
  refDate = todayISO()
) {
  const leadDays = data.settings.alertLeadDays ?? 14;
  const herd = data.herd.filter((a) => shedFilter === 'all' || a.shedId === shedFilter);
  let overdue = 0;
  let due = 0;
  let activePregnant = 0;
  let breedingAlerts = 0;
  for (const a of herd) {
    const s = getAnimalVaccineStatus(a, refDate, leadDays).status;
    if (s === 'overdue') overdue++;
    else if (s === 'due') due++;
    const b = getBreedingSummary(a, refDate, leadDays);
    if (b.active) activePregnant++;
    if (b.isUrgentAlert) breedingAlerts++;
  }
  return {
    totalCattle: herd.length,
    overdue,
    due,
    breedingAlerts,
    alertTotal: overdue + due + breedingAlerts,
    activePregnant
  };
}

export function formatMonthShortLabel(monthISO: string): string {
  const [y, m] = monthISO.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function buildWhatsAppBillText(
  data: FarmData,
  customer: Customer,
  monthISO: string
): string {
  const bill = getCustomerMonthlyBill(data, customer, monthISO);
  const farmName = (data.settings.farmName || 'MS Farms').trim();
  const milkLabel = customer.milkType === 'buffalo' ? 'Buffalo Milk' : 'Cow Milk';
  const upi = data.settings.upiId?.trim() || '';
  const upiPhone = data.settings.upiPhone?.trim() || '';
  const paymentLine = [upi, upiPhone].filter(Boolean).join(' , ');

  return [
    `${farmName}`,
    `Month : ${formatMonthShortLabel(monthISO)}`,
    `Customer : ${customer.name}`,
    `Milk : ${milkLabel}`,
    `Total Delivered : ${bill.totalLiters} Liters`,
    `Monthly Total : ${bill.totalAmount}`,
    bill.paidAmount > 0 && bill.balanceDue > 0 ? `Paid : ${bill.paidAmount}` : null,
    bill.paidAmount > 0 && bill.balanceDue > 0 ? `Balance Due : ${bill.balanceDue}` : null,
    bill.paidAmount > 0 && bill.balanceDue === 0 ? `Status : PAID ✓` : null,
    paymentLine ? `UPI / PhonePe : ${paymentLine}` : null,
    ``,
    `THANK YOU ! - ${farmName.toUpperCase()}`
  ]
    .filter((x) => x !== null)
    .join('\n');
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return `https://wa.me/?text=${encodeURIComponent(text)}`;
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function getShedName(data: FarmData, _shedId?: ShedId | 'both' | 'all'): string {
  return data.settings.farmName || 'MS Farms';
}
