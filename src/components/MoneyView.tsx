import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  MessageCircle,
  Minus,
  Plus,
  X
} from 'lucide-react';
import type {
  ExpenseCategory,
  FarmData,
  IncomeCategory,
  SavedSessionSheet,
  SessionType
} from '../types';
import { currentMonthISO } from '../data/seed';
import {
  buildWhatsAppBillText,
  buildWhatsAppUrl,
  downloadCsvFile,
  formatDateShort,
  formatExpenseCategory,
  formatINR,
  formatMonthLabel,
  getBalanceSummary,
  getCustomerMonthlyBill
} from '../utils/farmMath';

export type MoneySubTab = 'balance' | 'bills' | 'sheets';

interface MoneyViewProps {
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  initialSubTab?: MoneySubTab;
  onSubTabHandled?: () => void;
  onAddExpense: (exp: { category: ExpenseCategory; amount: number; note: string; date?: string }) => void;
  onDeleteExpense: (id: string) => void;
  onAddExtraIncome: (inc: { category: IncomeCategory; amount: number; note: string; date?: string }) => void;
  onDeleteExtraIncome: (id: string) => void;
  onRecordPayment: (customerId: string, month: string, amount: number, method?: 'Cash' | 'UPI' | 'Other') => void;
  onClearMonthPayments: (customerId: string, month: string) => void;
  onMarkBillSent: (customerId: string, month: string) => void;
  onShowToast: (msg: string) => void;
}

const EXPENSE_CATS: ExpenseCategory[] = ['Feed', 'Fodder', 'Medicine & Vet', 'Labour', 'Power & Water', 'Misc'];
const INCOME_CATS: IncomeCategory[] = ['Ghee / Curd', 'Manure', 'Calf Sale', 'Direct Milk Sale', 'Other Income'];

export const MoneyView: React.FC<MoneyViewProps> = ({
  data,
  activeDate,
  activeSession,
  initialSubTab,
  onSubTabHandled,
  onAddExpense,
  onDeleteExpense,
  onAddExtraIncome,
  onDeleteExtraIncome,
  onRecordPayment,
  onClearMonthPayments,
  onMarkBillSent,
  onShowToast
}) => {
  const [subTab, setSubTab] = useState<MoneySubTab>(initialSubTab || 'balance');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onSubTabHandled?.();
    }
  }, [initialSubTab, onSubTabHandled]);

  // Balance tab state
  const [dateFilter, setDateFilter] = useState<'ALL' | string>('ALL');
  const [ledgerModal, setLedgerModal] = useState<'none' | 'expense' | 'income'>('none');
  const [entryCat, setEntryCat] = useState<string>('Feed');
  const [entryAmt, setEntryAmt] = useState('');
  const [entryDate, setEntryDate] = useState(activeDate);
  const [entryNote, setEntryNote] = useState('');

  // Bills tab state
  const [monthISO, setMonthISO] = useState(currentMonthISO());
  const [billFilter, setBillFilter] = useState<'all' | 'pending' | 'sent' | 'unpaid'>('all');
  const [previewCustId, setPreviewCustId] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);

  // Sheets tab state
  const [viewingSheet, setViewingSheet] = useState<SavedSessionSheet | null>(null);

  const balance = useMemo(
    () => getBalanceSummary(data, dateFilter, activeDate, activeSession),
    [data, dateFilter, activeDate, activeSession]
  );

  const billItems = useMemo(() => {
    return data.customers
      .filter((c) => c.active)
      .map((c) => ({ customer: c, bill: getCustomerMonthlyBill(data, c, monthISO) }));
  }, [data, monthISO]);

  const billTotals = useMemo(() => {
    let totalAmount = 0;
    let totalLiters = 0;
    let sentCount = 0;
    let paidCount = 0;
    for (const item of billItems) {
      totalAmount += item.bill.totalAmount;
      totalLiters += item.bill.totalLiters;
      if (item.bill.sent) sentCount++;
      if (item.bill.balanceDue === 0 && item.bill.totalAmount > 0) paidCount++;
    }
    return {
      totalAmount,
      totalLiters: +totalLiters.toFixed(1),
      sentCount,
      paidCount,
      count: billItems.length
    };
  }, [billItems]);

  const filteredBills = useMemo(() => {
    return billItems.filter(({ bill }) => {
      if (billFilter === 'pending') return !bill.sent;
      if (billFilter === 'sent') return bill.sent;
      if (billFilter === 'unpaid') return bill.balanceDue > 0;
      return true;
    });
  }, [billItems, billFilter]);

  const savedSheets = data.savedSheets || [];

  // ==================== BALANCE HANDLERS ====================
  const openLedgerModal = (kind: 'expense' | 'income') => {
    setLedgerModal(kind);
    setEntryCat(kind === 'expense' ? 'Feed' : 'Ghee / Curd');
    setEntryAmt('');
    setEntryDate(dateFilter === 'ALL' ? activeDate : dateFilter);
    setEntryNote('');
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(parseFloat(entryAmt) || 0);
    if (amt <= 0) return;
    if (ledgerModal === 'expense') {
      onAddExpense({
        category: entryCat as ExpenseCategory,
        amount: amt,
        note: entryNote.trim() || entryCat,
        date: entryDate
      });
    } else if (ledgerModal === 'income') {
      onAddExtraIncome({
        category: entryCat as IncomeCategory,
        amount: amt,
        note: entryNote.trim() || entryCat,
        date: entryDate
      });
    }
    setLedgerModal('none');
  };

  const handleDownloadBalanceCsv = () => {
    const lines = ['Date,Type,Category,Note,Amount_INR'];
    lines.push(`"${dateFilter}","INCOME","Milk Sales (Auto)","Closed + Live",${balance.milkSales}`);
    for (const inc of balance.incomes) {
      lines.push(`"${inc.date}","INCOME","${inc.category}","${inc.note.replace(/"/g, '')}",${inc.amount}`);
    }
    for (const exp of balance.expenses) {
      lines.push(
        `"${exp.date}","EXPENSE","${formatExpenseCategory(exp.category)}","${exp.note.replace(/"/g, '')}",${exp.amount}`
      );
    }
    downloadCsvFile(`MS_Farms_Balance_${dateFilter}.csv`, lines.join('\n'));
    onShowToast('Balance CSV downloaded');
  };

  // ==================== BILLS & QUEUE HANDLERS ====================
  const openPreview = (customerId: string) => {
    const item = billItems.find((x) => x.customer.id === customerId);
    if (!item) return;
    setPreviewCustId(customerId);
    setPreviewText(buildWhatsAppBillText(data, item.customer, monthISO));
  };

  const handleConfirmSendPreview = () => {
    const item = billItems.find((x) => x.customer.id === previewCustId);
    if (!item) return;
    onMarkBillSent(item.customer.id, monthISO);
    window.open(buildWhatsAppUrl(item.customer.phone, previewText), '_blank', 'noopener');
    setPreviewCustId(null);
    onShowToast(`Sent WhatsApp bill to ${item.customer.name}`);
  };

  const openQueue = () => {
    const pending = billItems.filter((x) => !x.bill.sent);
    const list = (pending.length > 0 ? pending : billItems).map((x) => x.customer.id);
    setQueueIds(list);
    setQueueIdx(0);
    setQueueOpen(true);
  };

  const sendQueueStep = (openWa: boolean) => {
    const cid = queueIds[queueIdx];
    const item = billItems.find((x) => x.customer.id === cid);
    if (item) {
      onMarkBillSent(item.customer.id, monthISO);
      if (openWa) {
        const msg = buildWhatsAppBillText(data, item.customer, monthISO);
        window.open(buildWhatsAppUrl(item.customer.phone, msg), '_blank', 'noopener');
      }
    }
    setQueueIdx((i) => i + 1);
  };

  const handleDownloadSheetCsv = (sh: SavedSessionSheet) => {
    const lines = [
      'Date,Session,Customer,Phone,MilkType,Qty_L,Status,Amount_INR',
      ...sh.rows.map(
        (r) =>
          `"${sh.date}","${sh.session}","${r.name}","${r.phone}","${r.milkType}",${r.qty},"${r.off ? 'OFF' : 'DELIVERED'}",${r.amount}`
      )
    ];
    downloadCsvFile(`MS_Farms_${sh.date}_${sh.session}.csv`, lines.join('\n'));
    onShowToast('Session sheet CSV downloaded');
  };

  const previewItem = previewCustId ? billItems.find((x) => x.customer.id === previewCustId) ?? null : null;
  const currentQueueItem = queueIds[queueIdx] ? billItems.find((x) => x.customer.id === queueIds[queueIdx]) ?? null : null;
  const queueDone = queueOpen && queueIdx >= queueIds.length;

  return (
    <div className="space-y-3 anim-in">
      {/* 3-Segment Sub-Tab Switcher: Balance | Bills | Sheets */}
      <div className="ms-well grid grid-cols-3 p-1 rounded-[15px]">
        {(
          [
            { id: 'balance', label: 'Balance' },
            { id: 'bills', label: `Bills (${billTotals.count})` },
            { id: 'sheets', label: `Sheets (${savedSheets.length})` }
          ] as Array<{ id: MoneySubTab; label: string }>
        ).map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className="py-1.5 px-1 rounded-[11px] text-xs font-bold transition-all"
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
      {/* SUB-TAB 1: BALANCE (INCOME - EXPENSES + CSV)                      */}
      {/* ================================================================= */}
      {subTab === 'balance' && (
        <div className="space-y-3">
          {/* Date Filter Row + CSV */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setDateFilter('ALL')}
              className="px-3 py-2 rounded-xl text-[11px] font-bold transition-all"
              style={{
                background: dateFilter === 'ALL' ? 'var(--ink)' : 'var(--porcelain)',
                color: dateFilter === 'ALL' ? 'var(--porcelain)' : 'var(--ink-soft)',
                border: '1px solid var(--hairline)'
              }}
            >
              All Days
            </button>
            <button
              onClick={() => setDateFilter(activeDate)}
              className="px-3 py-2 rounded-xl text-[11px] font-bold transition-all"
              style={{
                background: dateFilter === activeDate ? 'var(--ink)' : 'var(--porcelain)',
                color: dateFilter === activeDate ? 'var(--porcelain)' : 'var(--ink-soft)',
                border: '1px solid var(--hairline)'
              }}
            >
              Today
            </button>
            <input
              type="date"
              value={dateFilter === 'ALL' ? activeDate : dateFilter}
              onChange={(e) => setDateFilter(e.target.value || 'ALL')}
              className="flex-1 min-w-0 px-2 py-1.5 rounded-xl text-[11px] font-bold outline-none"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
            />
            <button
              onClick={handleDownloadBalanceCsv}
              className="px-2.5 py-2 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
              title="Download Balance CSV"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>

          {/* Net Balance Hero Card */}
          <section className="ms-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--ink-faint)]">
                  {dateFilter === 'ALL' ? 'Total Net Balance' : formatDateShort(dateFilter)}
                </div>
                <div
                  className="font-serif-display text-[32px] font-bold leading-tight tabular mt-0.5"
                  style={{ color: balance.net >= 0 ? 'var(--emerald)' : 'var(--clay)' }}
                >
                  {balance.net >= 0 ? `+${formatINR(balance.net)}` : formatINR(balance.net)}
                </div>
              </div>
              <span
                className="px-2.5 py-1 rounded-full text-[10.5px] font-bold"
                style={{
                  background: balance.net >= 0 ? 'var(--emerald-wash)' : 'var(--clay-wash)',
                  color: balance.net >= 0 ? 'var(--emerald)' : 'var(--clay)'
                }}
              >
                {balance.net >= 0 ? 'Profit' : 'Deficit'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl p-2.5" style={{ background: 'var(--emerald-wash)' }}>
                <div className="text-[10.5px] font-bold text-[var(--emerald)]">Income</div>
                <div className="font-serif-display text-lg font-bold tabular text-[var(--ink)]">
                  {formatINR(balance.totalIncome)}
                </div>
              </div>
              <div className="rounded-2xl p-2.5" style={{ background: 'var(--clay-wash)' }}>
                <div className="text-[10.5px] font-bold text-[var(--clay)]">Expenses</div>
                <div className="font-serif-display text-lg font-bold tabular text-[var(--ink)]">
                  {formatINR(balance.totalExpense)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => openLedgerModal('expense')}
                className="py-2.5 rounded-xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1 active:scale-95 transition-transform"
                style={{ background: 'var(--clay)' }}
              >
                <Minus className="w-3.5 h-3.5" />
                Add Expense
              </button>
              <button
                onClick={() => openLedgerModal('income')}
                className="py-2.5 rounded-xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1 active:scale-95 transition-transform"
                style={{ background: 'var(--emerald)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Income
              </button>
            </div>
          </section>

          {/* Category Breakdown Pills */}
          {Object.keys(balance.expByCat).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(balance.expByCat)
                .sort((a, b) => b[1] - a[1])
                .map(([cat, amt]) => (
                  <span
                    key={cat}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold tabular"
                    style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                  >
                    {cat}: {formatINR(amt)}
                  </span>
                ))}
            </div>
          )}

          {/* Unified Ledger Entries */}
          <div className="space-y-2">
            {/* Auto Milk Sales */}
            <div
              className="rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2"
              style={{ background: 'var(--emerald-wash)', border: '1px solid rgba(31,122,82,0.22)' }}
            >
              <div>
                <div className="text-xs font-bold text-[var(--ink)]">Milk Sales (Auto)</div>
                <div className="text-[10.5px] text-[var(--emerald)]">
                  {dateFilter === 'ALL' ? 'Saved sheets + live session' : formatDateShort(dateFilter)}
                </div>
              </div>
              <span className="text-sm font-bold tabular text-[var(--emerald)]">
                +{formatINR(balance.milkSales)}
              </span>
            </div>

            {/* Extra Income Items */}
            {balance.incomes.map((inc) => (
              <div key={inc.id} className="ms-card px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ink)] truncate">{inc.category}</div>
                  <div className="text-[10.5px] text-[var(--ink-soft)] truncate">
                    {inc.note} · {formatDateShort(inc.date)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold tabular text-[var(--emerald)]">
                    +{formatINR(inc.amount)}
                  </span>
                  <button
                    onClick={() => onDeleteExtraIncome(inc.id)}
                    className="text-[var(--ink-faint)] hover:text-[var(--clay)] text-base font-bold px-1"
                    title="Delete"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}

            {/* Expense Items */}
            {balance.expenses.map((exp) => (
              <div key={exp.id} className="ms-card px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ink)] truncate">
                    {formatExpenseCategory(exp.category)}
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-soft)] truncate">
                    {exp.note} · {formatDateShort(exp.date)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold tabular text-[var(--clay)]">
                    −{formatINR(exp.amount)}
                  </span>
                  <button
                    onClick={() => onDeleteExpense(exp.id)}
                    className="text-[var(--ink-faint)] hover:text-[var(--clay)] text-base font-bold px-1"
                    title="Delete"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: MONTH-END WHATSAPP BILLS & SEND ALL QUEUE              */}
      {/* ================================================================= */}
      {subTab === 'bills' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[var(--ink)]">Month-End Bills</div>
              <div className="text-[11px] text-[var(--ink-soft)]">
                Auto-calculated with off sessions deducted
              </div>
            </div>
            <input
              type="month"
              value={monthISO}
              onChange={(e) => e.target.value && setMonthISO(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold outline-none"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
            />
          </div>

          {/* Summary + Send All Queue CTA */}
          <section className="ms-card p-4 space-y-3">
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase text-[var(--ink-faint)]">
                  {formatMonthLabel(monthISO)}
                </div>
                <div className="font-serif-display text-2xl font-bold tabular text-[var(--ink)]">
                  {formatINR(billTotals.totalAmount)}
                </div>
              </div>
              <div className="text-right text-[11px] tabular">
                <div className="font-bold text-[var(--emerald)]">
                  Sent: {billTotals.sentCount}/{billTotals.count}
                </div>
                <div className="text-[var(--ink-soft)]">{billTotals.totalLiters} L total</div>
              </div>
            </div>

            {billItems.length > 0 && (
              <button
                onClick={openQueue}
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition-transform"
                style={{ background: 'var(--emerald)' }}
              >
                <MessageCircle className="w-4 h-4" />
                Send All Bills on WhatsApp (Queue)
              </button>
            )}
          </section>

          {/* Bill Filters */}
          <div className="ms-well grid grid-cols-4 p-1 rounded-[14px]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Unsent' },
                { id: 'sent', label: 'Sent' },
                { id: 'unpaid', label: 'Unpaid' }
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setBillFilter(f.id)}
                className="py-1.5 rounded-[10px] text-[11px] font-bold transition-all"
                style={{
                  background: billFilter === f.id ? 'var(--porcelain)' : 'transparent',
                  color: billFilter === f.id ? 'var(--ink)' : 'var(--ink-soft)',
                  boxShadow: billFilter === f.id ? '0 1px 2px rgba(60,46,20,0.12)' : 'none'
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Customer Bill Cards */}
          <div className="space-y-2">
            {filteredBills.map(({ customer, bill }) => {
              const isPaid = bill.balanceDue === 0 && bill.totalAmount > 0;
              return (
                <div
                  key={customer.id}
                  className="ms-card p-3 space-y-2"
                  style={{
                    borderColor: bill.sent ? 'rgba(31,122,82,0.3)' : 'var(--hairline)'
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-[var(--ink)] truncate">{customer.name}</span>
                        {bill.sent && (
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold"
                            style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                          >
                            Sent ✓
                          </span>
                        )}
                        {isPaid && (
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold"
                            style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                          >
                            Paid
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-[var(--ink-soft)] tabular">
                        {customer.phone ? `+91 ${customer.phone} · ` : ''}
                        {bill.totalLiters} L · {customer.milkType === 'buffalo' ? 'Buffalo' : 'Cow'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold tabular text-[var(--ink)]">
                        {formatINR(bill.totalAmount)}
                      </div>
                      {bill.balanceDue > 0 && bill.paidAmount > 0 && (
                        <div className="text-[10px] font-bold text-[var(--clay)]">
                          Due {formatINR(bill.balanceDue)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => openPreview(customer.id)}
                      className="flex-1 py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1"
                      style={{
                        background: bill.sent ? 'var(--emerald-wash)' : 'var(--emerald)',
                        color: bill.sent ? 'var(--emerald)' : '#FFFDF9'
                      }}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {bill.sent ? 'View / Resend' : 'Preview & Send'}
                    </button>
                    <button
                      onClick={() =>
                        isPaid
                          ? onClearMonthPayments(customer.id, monthISO)
                          : onRecordPayment(customer.id, monthISO, bill.balanceDue, 'UPI')
                      }
                      className="px-3 py-2 rounded-xl text-[11px] font-bold"
                      style={{
                        background: isPaid ? 'var(--gold-wash)' : 'var(--canvas-deep)',
                        color: isPaid ? 'var(--gold-deep)' : 'var(--ink)'
                      }}
                    >
                      {isPaid ? 'Paid ✓' : 'Mark Paid'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: SAVED SESSION SHEETS ARCHIVE                           */}
      {/* ================================================================= */}
      {subTab === 'sheets' && (
        <div className="space-y-2.5">
          <div>
            <div className="text-xs font-bold text-[var(--ink)]">
              Saved Session Sheets ({savedSheets.length})
            </div>
            <div className="text-[11px] text-[var(--ink-soft)]">
              Every closed Morning &amp; Evening session is archived here
            </div>
          </div>

          {savedSheets.length === 0 ? (
            <div className="ms-card p-6 text-center text-xs text-[var(--ink-soft)]">
              No closed session sheets yet. Close a session from Today to save one.
            </div>
          ) : (
            <div className="space-y-2.5">
              {savedSheets.map((sh) => (
                <div key={sh.id} className="ms-card p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mb-1"
                        style={{
                          background: sh.session === 'morning' ? 'var(--gold-wash)' : 'var(--buffalo-wash)',
                          color: sh.session === 'morning' ? 'var(--gold-deep)' : 'var(--buffalo)'
                        }}
                      >
                        {sh.session === 'morning' ? 'Morning' : 'Evening'}
                      </span>
                      <div className="text-sm font-bold text-[var(--ink)]">{formatDateShort(sh.date)}</div>
                      <div className="text-[10.5px] text-[var(--ink-faint)]">Saved {sh.closedAt}</div>
                    </div>
                    <div className="text-right tabular">
                      <div className="font-serif-display text-base font-bold text-[var(--emerald)]">
                        {formatINR(sh.salesAmount)}
                      </div>
                      <div className="text-[11px] text-[var(--ink-soft)]">
                        {+(sh.deliveredBuff + sh.deliveredCow).toFixed(1)} L delivered
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setViewingSheet(sh)}
                      className="py-2 rounded-xl text-[11px] font-bold"
                      style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                    >
                      View Full Sheet
                    </button>
                    <button
                      onClick={() => handleDownloadSheetCsv(sh)}
                      className="py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1"
                      style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download CSV
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 1: ADD EXPENSE / ADD INCOME                                 */}
      {/* ================================================================= */}
      {ledgerModal !== 'none' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setLedgerModal('none')}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-lg font-bold">
                {ledgerModal === 'expense' ? 'Add Expense' : 'Add Extra Income'}
              </h3>
              <button
                onClick={() => setLedgerModal('none')}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="ms-well grid grid-cols-2 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => openLedgerModal('expense')}
                className="py-1.5 rounded-lg text-xs font-bold"
                style={{
                  background: ledgerModal === 'expense' ? 'var(--porcelain)' : 'transparent',
                  color: ledgerModal === 'expense' ? 'var(--clay)' : 'var(--ink-soft)'
                }}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => openLedgerModal('income')}
                className="py-1.5 rounded-lg text-xs font-bold"
                style={{
                  background: ledgerModal === 'income' ? 'var(--porcelain)' : 'transparent',
                  color: ledgerModal === 'income' ? 'var(--emerald)' : 'var(--ink-soft)'
                }}
              >
                Extra Income
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={entryCat}
                  onChange={(e) => setEntryCat(e.target.value)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  {(ledgerModal === 'expense' ? EXPENSE_CATS : INCOME_CATS).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <input
                required
                type="number"
                min="1"
                value={entryAmt}
                onChange={(e) => setEntryAmt(e.target.value)}
                placeholder="Amount in ₹ (e.g. 2400)"
                className="w-full px-3.5 py-3 rounded-2xl font-serif-display text-xl font-bold tabular outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />

              <input
                value={entryNote}
                onChange={(e) => setEntryNote(e.target.value)}
                placeholder="Note (e.g. 2 bags feed, ghee sale...)"
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: ledgerModal === 'expense' ? 'var(--clay)' : 'var(--emerald)' }}
              >
                {ledgerModal === 'expense' ? 'Save Expense' : 'Save Income'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2: PREVIEW & EDIT SINGLE WHATSAPP BILL                      */}
      {/* ================================================================= */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setPreviewCustId(null)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif-display text-base font-bold">Preview &amp; Edit Bill</h3>
                <div className="text-[11px] text-[var(--ink-soft)]">
                  {previewItem.customer.name} · +91 {previewItem.customer.phone}
                </div>
              </div>
              <button
                onClick={() => setPreviewCustId(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={10}
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              className="w-full p-3 rounded-2xl text-xs font-mono leading-relaxed outline-none resize-none"
              style={{ background: '#E9F5EC', border: '1px solid #C6E3CE' }}
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(previewText).catch(() => {});
                  onShowToast('Bill text copied');
                }}
                className="py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </button>
              <button
                onClick={handleConfirmSendPreview}
                className="py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Send on WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 3: SEND ALL WHATSAPP BILLS QUEUE (1-BY-1 NEXT)              */}
      {/* ================================================================= */}
      {queueOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setQueueOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif-display text-base font-bold">WhatsApp Bill Queue</h3>
                <div className="text-[11px] text-[var(--ink-soft)]">
                  {queueDone
                    ? `All ${queueIds.length} bills processed`
                    : `Bill ${queueIdx + 1} of ${queueIds.length}`}
                </div>
              </div>
              <button
                onClick={() => setQueueOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {queueDone ? (
              <div className="py-6 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 mx-auto text-[var(--emerald)]" />
                <div className="text-sm font-bold text-[var(--ink)]">All Bills Sent!</div>
                <button
                  onClick={() => setQueueOpen(false)}
                  className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                  style={{ background: 'var(--emerald)' }}
                >
                  Done
                </button>
              </div>
            ) : (
              currentQueueItem && (
                <>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--canvas-deep)' }}>
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${Math.round((queueIdx / Math.max(1, queueIds.length)) * 100)}%`,
                        background: 'var(--emerald)'
                      }}
                    />
                  </div>

                  <div className="ms-card p-3 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold">{currentQueueItem.customer.name}</div>
                      <div className="text-[11px] text-[var(--ink-soft)]">
                        +91 {currentQueueItem.customer.phone} · {currentQueueItem.bill.totalLiters} L
                      </div>
                    </div>
                    <div className="font-serif-display text-lg font-bold tabular text-[var(--emerald)]">
                      {formatINR(currentQueueItem.bill.balanceDue || currentQueueItem.bill.totalAmount)}
                    </div>
                  </div>

                  <pre
                    className="p-3 rounded-2xl text-[11px] font-sans whitespace-pre-wrap leading-relaxed"
                    style={{ background: '#E9F5EC', border: '1px solid #C6E3CE' }}
                  >
                    {buildWhatsAppBillText(data, currentQueueItem.customer, monthISO)}
                  </pre>

                  <div className="space-y-2">
                    <button
                      onClick={() => sendQueueStep(true)}
                      className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5"
                      style={{ background: 'var(--emerald)' }}
                    >
                      <Check className="w-4 h-4" />
                      Send on WhatsApp &amp; Next ({queueIdx + 1}/{queueIds.length})
                    </button>
                    <button
                      onClick={() => sendQueueStep(false)}
                      className="w-full py-2 rounded-xl text-[11px] font-bold"
                      style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink-soft)' }}
                    >
                      Skip &amp; Mark Sent
                    </button>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 4: VIEW SAVED SESSION SHEET TABLE                           */}
      {/* ================================================================= */}
      {viewingSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setViewingSheet(null)}
        >
          <div
            className="w-full max-w-md max-h-[88vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
              <div>
                <h3 className="font-serif-display text-base font-bold">
                  {formatDateShort(viewingSheet.date)} ·{' '}
                  {viewingSheet.session === 'morning' ? 'Morning' : 'Evening'} Sheet
                </h3>
                <div className="text-[11px] text-[var(--ink-soft)]">Saved {viewingSheet.closedAt}</div>
              </div>
              <button
                onClick={() => setViewingSheet(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="ms-card p-2">
                  <div className="text-[10px] text-[var(--ink-faint)]">Yield</div>
                  <div className="text-xs font-bold tabular">
                    {+(viewingSheet.yieldBuff + viewingSheet.yieldCow).toFixed(1)} L
                  </div>
                </div>
                <div className="ms-card p-2" style={{ background: 'var(--emerald-wash)' }}>
                  <div className="text-[10px] text-[var(--emerald)]">Delivered</div>
                  <div className="text-xs font-bold tabular">
                    {+(viewingSheet.deliveredBuff + viewingSheet.deliveredCow).toFixed(1)} L
                  </div>
                </div>
                <div className="ms-card p-2" style={{ background: 'var(--gold-wash)' }}>
                  <div className="text-[10px] text-[var(--gold-deep)]">Sales</div>
                  <div className="text-xs font-bold tabular">{formatINR(viewingSheet.salesAmount)}</div>
                </div>
              </div>

              <div className="ms-card overflow-hidden">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="border-b border-[var(--hairline)] text-[var(--ink-faint)] text-left">
                      <th className="py-2 px-3">Customer</th>
                      <th className="py-2 px-2 text-center">Type</th>
                      <th className="py-2 px-2 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {viewingSheet.rows.map((r, i) => (
                      <tr key={i} className={r.off ? 'opacity-50' : ''}>
                        <td className="py-2 px-3 font-semibold">{r.name}</td>
                        <td className="py-2 px-2 text-center">{r.milkType === 'buffalo' ? 'Buff' : 'Cow'}</td>
                        <td className="py-2 px-2 text-right font-bold tabular">{r.off ? 'OFF' : `${r.qty}L`}</td>
                        <td className="py-2 px-3 text-right font-bold tabular text-[var(--emerald)]">
                          {formatINR(r.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 border-t border-[var(--hairline)]">
              <button
                onClick={() => handleDownloadSheetCsv(viewingSheet)}
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5"
                style={{ background: 'var(--emerald)' }}
              >
                <Download className="w-4 h-4" />
                Download Sheet CSV
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
