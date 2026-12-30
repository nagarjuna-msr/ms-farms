import type {
  Animal,
  Customer,
  FarmData,
  SessionType,
  ShedFilter,
  ShedId
} from '../types';
import { todayISO } from '../data/seed';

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

export function getShedYieldForSession(
  data: FarmData,
  date: string,
  session: SessionType,
  shedFilter: ShedFilter
): number {
  const entry = data.dailyYields[date];
  if (!entry) {
    // Fallback sensible baseline if date not yet logged
    const s1 = session === 'morning' ? 35.5 : 25.0;
    const s2 = session === 'morning' ? 26.0 : 19.0;
    if (shedFilter === 'shed1') return s1;
    if (shedFilter === 'shed2') return s2;
    return +(s1 + s2).toFixed(1);
  }
  if (shedFilter === 'shed1') return entry.shed1[session];
  if (shedFilter === 'shed2') return entry.shed2[session];
  return +(entry.shed1[session] + entry.shed2[session]).toFixed(1);
}

export function getSessionStats(
  data: FarmData,
  date: string,
  session: SessionType,
  shedFilter: ShedFilter
) {
  const customers = data.customers.filter(
    (c) => c.active && (shedFilter === 'all' || c.shedId === shedFilter)
  );

  let scheduled = 0;
  let delivered = 0;
  let buffaloL = 0;
  let cowL = 0;
  let activeHomes = 0;
  let totalAssignedHomes = customers.length;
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

  return {
    daysCount: days.length,
    totalLiters: +totalLiters.toFixed(1),
    offSessions,
    extraLiters: +extraLiters.toFixed(1),
    rate,
    totalAmount,
    paidAmount,
    balanceDue,
    paidPct: totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 100
  };
}

export function getMonthlyFinances(data: FarmData, monthISO: string, shedFilter: ShedFilter) {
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

  const monthExpenses = data.expenses.filter((e) => {
    if (!e.date.startsWith(monthISO)) return false;
    if (shedFilter === 'all') return true;
    return e.shedId === shedFilter || e.shedId === 'both';
  });

  const totalExpenses = monthExpenses.reduce((sum, e) => {
    if (shedFilter !== 'all' && e.shedId === 'both') {
      return sum + Math.round(e.amount / 2); // split shared farm expenses 50/50 in single-shed view
    }
    return sum + e.amount;
  }, 0);

  return {
    totalRevenue,
    totalCollected,
    totalDue,
    totalExpenses,
    totalLiters: +totalLiters.toFixed(1),
    netProfit: totalRevenue - totalExpenses,
    expenses: monthExpenses
  };
}

export function getAnimalVaccineStatus(animal: Animal, refDate = todayISO()): {
  status: 'overdue' | 'due' | 'clear';
  daysDiff: number;
  label: string;
} {
  const [y1, m1, d1] = refDate.split('-').map(Number);
  const [y2, m2, d2] = animal.nextVaccineDue.split('-').map(Number);
  const t1 = new Date(y1, m1 - 1, d1).getTime();
  const t2 = new Date(y2, m2 - 1, d2).getTime();
  const daysDiff = Math.round((t2 - t1) / 86400000);

  if (daysDiff < 0) {
    return { status: 'overdue', daysDiff, label: `Overdue · ${Math.abs(daysDiff)}d` };
  }
  if (daysDiff <= 14) {
    return { status: 'due', daysDiff, label: daysDiff === 0 ? 'Due Today' : `Due in ${daysDiff}d` };
  }
  return { status: 'clear', daysDiff, label: `Clear · ${daysDiff}d` };
}

export function getHerdVaccineSummary(data: FarmData, shedFilter: ShedFilter) {
  const herd = data.herd.filter((a) => shedFilter === 'all' || a.shedId === shedFilter);
  let overdue = 0;
  let due = 0;
  for (const a of herd) {
    const s = getAnimalVaccineStatus(a).status;
    if (s === 'overdue') overdue++;
    else if (s === 'due') due++;
  }
  return { totalCattle: herd.length, overdue, due, alertTotal: overdue + due };
}

export function buildWhatsAppBillText(
  data: FarmData,
  customer: Customer,
  monthISO: string
): string {
  const bill = getCustomerMonthlyBill(data, customer, monthISO);
  const shedName = data.settings.sheds[customer.shedId]?.name ?? 'MS Farms';
  const milkLabel = customer.milkType === 'buffalo' ? 'Pure Buffalo Milk' : 'Fresh Cow Milk';

  return [
    `*MS FARMS — Monthly Milk Bill*`,
    `Shed: ${shedName}`,
    `Month: ${formatMonthLabel(monthISO)}`,
    `Customer: ${customer.name} (${customer.lane})`,
    `Milk: ${milkLabel} (₹${bill.rate}/L)`,
    `Total Delivered: ${bill.totalLiters} L (${bill.daysCount} days)`,
    bill.offSessions > 0 ? `Off Sessions Deducted: ${bill.offSessions}` : null,
    `Monthly Total: ${formatINR(bill.totalAmount)}`,
    `Paid: ${formatINR(bill.paidAmount)}`,
    `*Balance Due: ${formatINR(bill.balanceDue)}*`,
    ``,
    `Thank you for trusting MS Farms!`
  ]
    .filter((x) => x !== null)
    .join('\n');
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function getShedName(data: FarmData, shedId: ShedId | 'both' | 'all'): string {
  if (shedId === 'all') return 'All Farms';
  if (shedId === 'both') return 'Both Sheds';
  return data.settings.sheds[shedId]?.name ?? (shedId === 'shed1' ? 'MS Farms 1' : 'MS Farms 2');
}
