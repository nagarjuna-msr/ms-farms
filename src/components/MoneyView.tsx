import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Copy,
  ExternalLink,
  MessageCircle,
  Plus,
  X
} from 'lucide-react';
import type { ExpenseCategory, ExpenseShed, FarmData, ShedFilter } from '../types';
import { currentMonthISO } from '../data/seed';
import {
  buildWhatsAppBillText,
  buildWhatsAppUrl,
  formatINR,
  formatMonthLabel,
  getCustomerMonthlyBill,
  getMonthlyFinances,
  getShedName
} from '../utils/farmMath';

interface MoneyViewProps {
  data: FarmData;
  shedFilter: ShedFilter;
  onAddExpense: (exp: { shedId: ExpenseShed; category: ExpenseCategory; amount: number; note: string }) => void;
  onRecordPayment: (customerId: string, month: string, amount: number, method?: 'Cash' | 'UPI' | 'Other') => void;
  onShowToast: (msg: string) => void;
}

export const MoneyView: React.FC<MoneyViewProps> = ({
  data,
  shedFilter,
  onAddExpense,
  onRecordPayment,
  onShowToast
}) => {
  const [monthISO, setMonthISO] = useState(currentMonthISO());
  const [subTab, setSubTab] = useState<'dues' | 'expenses'>('dues');
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billIdx, setBillIdx] = useState(0);
  const [expModalOpen, setExpModalOpen] = useState(false);

  // Add Expense form
  const [expShed, setExpShed] = useState<ExpenseShed>(shedFilter === 'all' ? 'shed1' : shedFilter);
  const [expCat, setExpCat] = useState<ExpenseCategory>('Feed (దాణా)');
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');

  const fin = useMemo(
    () => getMonthlyFinances(data, monthISO, shedFilter),
    [data, monthISO, shedFilter]
  );

  const visibleCustomers = useMemo(() => {
    return data.customers
      .filter((c) => c.active && (shedFilter === 'all' || c.shedId === shedFilter))
      .map((c) => ({ customer: c, bill: getCustomerMonthlyBill(data, c, monthISO) }))
      .sort((a, b) => b.bill.balanceDue - a.bill.balanceDue);
  }, [data, monthISO, shedFilter]);

  const totalFlow = Math.max(1, fin.totalRevenue + fin.totalExpenses);
  const revPct = Math.max(8, Math.round((fin.totalRevenue / totalFlow) * 100));

  const currentBillItem = visibleCustomers[billIdx] ?? visibleCustomers[0];

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseInt(expAmt, 10);
    if (!amt || amt <= 0) return;
    onAddExpense({ shedId: expShed, category: expCat, amount: amt, note: expNote.trim() || expCat });
    setExpAmt('');
    setExpNote('');
    setExpModalOpen(false);
  };

  const handleCopyBill = () => {
    if (!currentBillItem) return;
    const text = buildWhatsAppBillText(data, currentBillItem.customer, monthISO);
    navigator.clipboard?.writeText(text).catch(() => {});
    onShowToast(`Copied WhatsApp bill for ${currentBillItem.customer.name}`);
  };

  return (
    <div className="space-y-3.5 anim-in">
      {/* Month-to-Date Net Profit Hero */}
      <section className="ms-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                {getShedName(data, shedFilter)} Net Profit
              </span>
              <input
                type="month"
                value={monthISO}
                onChange={(e) => e.target.value && setMonthISO(e.target.value)}
                className="text-[11px] font-bold px-2 py-0.5 rounded-full outline-none"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
              />
            </div>
            <div
              className="font-serif-display text-[36px] font-bold leading-tight tabular mt-1"
              style={{ color: fin.netProfit >= 0 ? 'var(--gold-deep)' : 'var(--clay)' }}
            >
              {formatINR(fin.netProfit)}
            </div>
          </div>

          <button
            onClick={() => {
              setExpShed(shedFilter === 'all' ? 'shed1' : shedFilter);
              setExpModalOpen(true);
            }}
            className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-transform active:scale-95"
            style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Expense
          </button>
        </div>

        {/* Stacked Revenue vs Expenses Bar */}
        <div className="space-y-1.5">
          <div className="h-3 w-full rounded-full overflow-hidden flex gap-1" style={{ background: 'var(--canvas-deep)' }}>
            <div style={{ width: `${revPct}%`, background: 'var(--emerald)', borderRadius: 999 }} />
            <div style={{ width: `${100 - revPct}%`, background: 'var(--clay)', borderRadius: 999 }} />
          </div>
          <div className="flex items-center justify-between text-xs tabular">
            <span className="font-semibold text-[var(--emerald)]">
              Income: {formatINR(fin.totalRevenue)} ({fin.totalLiters} L)
            </span>
            <span className="font-semibold text-[var(--clay)]">
              Expenses: {formatINR(fin.totalExpenses)}
            </span>
          </div>
        </div>

        {/* Collected vs Pending Dues */}
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--hairline)]">
          <div className="rounded-xl p-2.5" style={{ background: 'var(--emerald-wash)' }}>
            <div className="text-[11px] font-medium text-[var(--emerald)]">Collected</div>
            <div className="font-serif-display text-base font-bold tabular text-[var(--ink)]">
              {formatINR(fin.totalCollected)}
            </div>
          </div>
          <div className="rounded-xl p-2.5" style={{ background: 'var(--gold-wash)' }}>
            <div className="text-[11px] font-medium text-[var(--gold-deep)]">Pending Dues</div>
            <div className="font-serif-display text-base font-bold tabular text-[var(--ink)]">
              {formatINR(fin.totalDue)}
            </div>
          </div>
        </div>
      </section>

      {/* Hero CTA: WhatsApp Bills */}
      {visibleCustomers.length > 0 && (
        <button
          onClick={() => {
            setBillIdx(0);
            setBillModalOpen(true);
          }}
          className="w-full p-3.5 rounded-2xl flex items-center justify-between gap-3 text-[#FFFDF9] transition-transform active:scale-[0.98]"
          style={{
            background: 'linear-gradient(135deg, #1F7A52 0%, #155B3C 100%)',
            boxShadow: '0 8px 20px rgba(31,122,82,0.3)'
          }}
        >
          <div className="flex items-center gap-3">
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.16)' }}
            >
              <MessageCircle className="w-5 h-5" />
            </span>
            <div className="text-left">
              <div className="text-sm font-bold">
                Send {visibleCustomers.length} Bills on WhatsApp
              </div>
              <div className="text-[11px] opacity-85">
                {formatMonthLabel(monthISO)} · Auto-calculated with Off days deducted
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5" />
        </button>
      )}

      {/* Sub-Tabs */}
      <div className="ms-well grid grid-cols-2 p-1 rounded-[14px]">
        <button
          onClick={() => setSubTab('dues')}
          className="py-1.5 rounded-[11px] text-xs font-semibold transition-all"
          style={{
            background: subTab === 'dues' ? 'var(--porcelain)' : 'transparent',
            color: subTab === 'dues' ? 'var(--ink)' : 'var(--ink-soft)',
            boxShadow: subTab === 'dues' ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
          }}
        >
          Customer Bills ({visibleCustomers.length})
        </button>
        <button
          onClick={() => setSubTab('expenses')}
          className="py-1.5 rounded-[11px] text-xs font-semibold transition-all"
          style={{
            background: subTab === 'expenses' ? 'var(--porcelain)' : 'transparent',
            color: subTab === 'expenses' ? 'var(--ink)' : 'var(--ink-soft)',
            boxShadow: subTab === 'expenses' ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
          }}
        >
          Expenses ({fin.expenses.length})
        </button>
      </div>

      {/* Dues vs Expenses List */}
      {subTab === 'dues' ? (
        <div className="space-y-2">
          {visibleCustomers.map(({ customer, bill }, idx) => (
            <div key={customer.id} className="ms-card p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold truncate text-[var(--ink)]">{customer.name}</span>
                    <span
                      className="px-1.5 py-0.2 rounded text-[9px] font-bold"
                      style={{
                        background: customer.shedId === 'shed1' ? 'var(--shed1-wash)' : 'var(--shed2-wash)',
                        color: customer.shedId === 'shed1' ? 'var(--shed1)' : 'var(--shed2)'
                      }}
                    >
                      {customer.shedId === 'shed1' ? 'S1' : 'S2'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-soft)] tabular">
                    {bill.totalLiters} L · {customer.milkType === 'buffalo' ? 'Buffalo' : 'Cow'} · Total{' '}
                    {formatINR(bill.totalAmount)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {bill.balanceDue > 0 ? (
                    <>
                      <span className="text-xs font-bold tabular text-[var(--clay)]">
                        Due {formatINR(bill.balanceDue)}
                      </span>
                      <button
                        onClick={() => onRecordPayment(customer.id, monthISO, bill.balanceDue, 'UPI')}
                        className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                        style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                      >
                        Paid
                      </button>
                    </>
                  ) : (
                    <span
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                      style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                    >
                      Settled ✓
                    </span>
                  )}
                  <button
                    onClick={() => {
                      setBillIdx(idx);
                      setBillModalOpen(true);
                    }}
                    className="w-7 h-7 rounded-full flex items-center justify-center"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                    title="WhatsApp Bill"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'var(--canvas-deep)' }}>
                <div
                  style={{
                    width: `${bill.paidPct}%`,
                    height: '100%',
                    background: bill.balanceDue > 0 ? 'var(--gold)' : 'var(--emerald)',
                    borderRadius: 999
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {fin.expenses.length === 0 ? (
            <div className="ms-card p-6 text-center text-xs text-[var(--ink-soft)]">
              No expenses recorded for {formatMonthLabel(monthISO)}.
            </div>
          ) : (
            fin.expenses.map((e) => (
              <div key={e.id} className="ms-card px-3.5 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-[var(--ink)]">{e.category}</span>
                    <span
                      className="px-1.5 py-0.2 rounded text-[9px] font-bold"
                      style={{
                        background:
                          e.shedId === 'shed1'
                            ? 'var(--shed1-wash)'
                            : e.shedId === 'shed2'
                              ? 'var(--shed2-wash)'
                              : 'var(--gold-wash)',
                        color:
                          e.shedId === 'shed1'
                            ? 'var(--shed1)'
                            : e.shedId === 'shed2'
                              ? 'var(--shed2)'
                              : 'var(--gold-deep)'
                      }}
                    >
                      {getShedName(data, e.shedId)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-soft)] truncate mt-0.5">
                    {e.date} · {e.note}
                  </div>
                </div>
                <div className="text-sm font-bold tabular shrink-0 text-[var(--clay)]">
                  −{formatINR(e.amount)}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* WhatsApp Bill Preview Modal */}
      {billModalOpen && currentBillItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setBillModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif-display text-lg font-bold">WhatsApp Monthly Bill</h3>
                <div className="text-xs text-[var(--ink-soft)]">
                  {formatMonthLabel(monthISO)} · Customer {billIdx + 1} of {visibleCustomers.length}
                </div>
              </div>
              <button
                onClick={() => setBillModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <button
                onClick={() => setBillIdx((i) => (i - 1 + visibleCustomers.length) % visibleCustomers.length)}
                className="px-3 py-1.5 rounded-full text-xs font-bold"
                style={{ background: 'var(--canvas-deep)' }}
              >
                ← Prev
              </button>
              <span className="text-xs font-bold truncate px-2">{currentBillItem.customer.name}</span>
              <button
                onClick={() => setBillIdx((i) => (i + 1) % visibleCustomers.length)}
                className="px-3 py-1.5 rounded-full text-xs font-bold"
                style={{ background: 'var(--canvas-deep)' }}
              >
                Next →
              </button>
            </div>

            <div
              className="rounded-2xl p-4 space-y-2"
              style={{ background: '#E9F5EC', border: '1px solid #C6E3CE' }}
            >
              <div className="flex items-center justify-between border-b pb-2 border-emerald-900/15">
                <span className="font-serif-display text-sm font-bold text-[var(--emerald)]">
                  MS FARMS · {getShedName(data, currentBillItem.customer.shedId)}
                </span>
                <span className="text-[11px] font-semibold text-[var(--ink-soft)]">
                  {formatMonthLabel(monthISO)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                <span className="text-[var(--ink-soft)]">Customer</span>
                <span className="text-right font-bold">{currentBillItem.customer.name}</span>
                <span className="text-[var(--ink-soft)]">Milk Type</span>
                <span className="text-right font-semibold">
                  {currentBillItem.customer.milkType === 'buffalo' ? 'Buffalo' : 'Cow'} · ₹{currentBillItem.bill.rate}/L
                </span>
                <span className="text-[var(--ink-soft)]">Delivered</span>
                <span className="text-right font-bold tabular">
                  {currentBillItem.bill.totalLiters} L ({currentBillItem.bill.daysCount}d)
                </span>
                <span className="text-[var(--ink-soft)]">Off Sessions</span>
                <span className="text-right font-semibold tabular">{currentBillItem.bill.offSessions}</span>
                <span className="text-[var(--ink-soft)]">Paid So Far</span>
                <span className="text-right font-semibold tabular">{formatINR(currentBillItem.bill.paidAmount)}</span>
              </div>
              <div className="pt-2 border-t border-emerald-900/15 flex items-center justify-between">
                <span className="text-xs font-bold">Balance Due</span>
                <span
                  className="font-serif-display text-xl font-bold tabular"
                  style={{ color: currentBillItem.bill.balanceDue > 0 ? 'var(--clay)' : 'var(--emerald)' }}
                >
                  {formatINR(currentBillItem.bill.balanceDue)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleCopyBill}
                className="py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Text
              </button>
              <a
                href={buildWhatsAppUrl(
                  currentBillItem.customer.phone,
                  buildWhatsAppBillText(data, currentBillItem.customer, monthISO)
                )}
                target="_blank"
                rel="noreferrer"
                className="py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Add Expense Modal */}
      {expModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setExpModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-lg font-bold">Add Farm Expense</h3>
              <button
                onClick={() => setExpModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'shed1', label: data.settings.sheds.shed1.name },
                    { id: 'shed2', label: data.settings.sheds.shed2.name },
                    { id: 'both', label: 'Both Sheds' }
                  ] as const
                ).map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() => setExpShed(s.id)}
                    className="py-2 px-2 rounded-xl text-[11px] font-bold transition-all"
                    style={{
                      background: expShed === s.id ? 'var(--gold-wash)' : 'var(--porcelain)',
                      border: `1.5px solid ${expShed === s.id ? 'var(--gold)' : 'var(--hairline)'}`,
                      color: 'var(--ink)'
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              >
                <option value="Feed (దాణా)">Feed (దాణా)</option>
                <option value="Green & Dry Fodder">Green &amp; Dry Fodder</option>
                <option value="Vet & Vaccines">Vet &amp; Vaccines</option>
                <option value="Power & Water">Power &amp; Water</option>
                <option value="Misc & Maintenance">Misc &amp; Maintenance</option>
              </select>

              <input
                required
                type="number"
                min="1"
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                placeholder="Amount in ₹ (e.g. 2500)"
                className="w-full px-3.5 py-3 rounded-2xl font-serif-display text-xl font-bold tabular outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />

              <input
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder="Note (e.g. 5 bags cottonseed cake)"
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                Save Expense ✓
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
