import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  Trash2
} from 'lucide-react';
import type {
  ExpenseCategory,
  FarmData,
  IncomeCategory,
  SavedSessionSheet,
  SessionType
} from '../types';
import { currentMonthISO, todayISO } from '../data/seed';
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
import { ModalSheet } from './ModalSheet';
import { ChipRail, UnderlineTabs } from './UIPrimitives';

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
  onDeleteSavedSheet: (sheetId: string, jumpToEdit?: boolean) => void;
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
  onDeleteSavedSheet,
  onShowToast
}) => {
  const [subTab, setSubTab] = useState<MoneySubTab>(initialSubTab || 'balance');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onSubTabHandled?.();
    }
  }, [initialSubTab, onSubTabHandled]);

  // Balance state
  const [dateFilter, setDateFilter] = useState<'ALL' | string>('ALL');
  const [ledgerModal, setLedgerModal] = useState<'none' | 'expense' | 'income'>('none');
  const [entryCat, setEntryCat] = useState<string>('Feed');
  const [entryAmt, setEntryAmt] = useState('');
  const [entryDate, setEntryDate] = useState(activeDate);
  const [entryNote, setEntryNote] = useState('');

  // Bills state (accordion expanded ID + modals)
  const [monthISO, setMonthISO] = useState(() => activeDate.slice(0, 7) || currentMonthISO());
  const [billFilter, setBillFilter] = useState<'all' | 'pending' | 'sent' | 'unpaid'>('all');
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null);
  const [previewCustId, setPreviewCustId] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);

  // Sheets state
  const [viewingSheet, setViewingSheet] = useState<SavedSessionSheet | null>(null);
  const [confirmDeleteSheetId, setConfirmDeleteSheetId] = useState<string | null>(null);

  // Keep month selector synced when user switches activeDate to a different month
  useEffect(() => {
    const nextMonth = activeDate.slice(0, 7);
    if (nextMonth && /^\d{4}-\d{2}$/.test(nextMonth)) {
      setMonthISO(nextMonth);
    }
  }, [activeDate]);

  const farmName = (data.settings.farmName || 'MS Farms').trim();
  const farmSlug = farmName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'MS_Farms';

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
    let unpaidCount = 0;
    for (const item of billItems) {
      totalAmount += item.bill.totalAmount;
      totalLiters += item.bill.totalLiters;
      if (item.bill.sent) sentCount++;
      if (item.bill.balanceDue > 0) unpaidCount++;
    }
    return {
      totalAmount,
      totalLiters: +totalLiters.toFixed(1),
      sentCount,
      unpaidCount,
      unsentCount: billItems.length - sentCount,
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
    lines.push(`"${dateFilter}","INCOME","Milk Sales (Auto)","Saved + Live",${balance.milkSales}`);
    for (const inc of balance.incomes) {
      lines.push(`"${inc.date}","INCOME","${inc.category}","${inc.note.replace(/"/g, '')}",${inc.amount}`);
    }
    for (const exp of balance.expenses) {
      lines.push(
        `"${exp.date}","EXPENSE","${formatExpenseCategory(exp.category)}","${exp.note.replace(/"/g, '')}",${exp.amount}`
      );
    }
    downloadCsvFile(`${farmSlug}_Balance_${dateFilter}.csv`, lines.join('\n'));
    onShowToast('Balance CSV downloaded');
  };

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
          `"${sh.date}","${sh.session}","${r.name.replace(/"/g, '')}","${(r.phone || '').replace(/"/g, '')}","${r.milkType}",${r.qty},"${r.off ? 'OFF' : 'DELIVERED'}",${r.amount}`
      )
    ];
    downloadCsvFile(`${farmSlug}_${sh.date}_${sh.session}.csv`, lines.join('\n'));
    onShowToast('Session sheet CSV downloaded');
  };

  const previewItem = previewCustId ? billItems.find((x) => x.customer.id === previewCustId) ?? null : null;
  const currentQueueItem = queueIds[queueIdx] ? billItems.find((x) => x.customer.id === queueIds[queueIdx]) ?? null : null;
  const queueDone = queueOpen && queueIdx >= queueIds.length;

  return (
    <div className="space-y-3.5 anim-in">
      {/* Sleek Sliding Underline Tabs */}
      <UnderlineTabs
        items={[
          { id: 'balance', label: 'Balance' },
          { id: 'bills', label: 'Bills', count: billTotals.count },
          { id: 'sheets', label: 'Sheets', count: savedSheets.length }
        ]}
        activeId={subTab}
        onChange={setSubTab}
      />

      {/* ================================================================= */}
      {/* SUB-TAB 1: BALANCE (L2 HERO + CLEAN CHIPS + LEDGER)               */}
      {/* ================================================================= */}
      {subTab === 'balance' && (
        <div className="space-y-4">
          {/* Date Filter Chips + Pinned CSV Action */}
          <div className="flex items-center gap-2">
            <div className="chip-rail flex-1">
              <button
                type="button"
                onClick={() => setDateFilter('ALL')}
                className="shrink-0 h-9 px-3.5 rounded-full text-[13px] font-semibold press"
                style={{
                  background: dateFilter === 'ALL' ? 'var(--ink)' : 'var(--porcelain)',
                  color: dateFilter === 'ALL' ? 'var(--porcelain)' : 'var(--ink-soft)',
                  border: dateFilter === 'ALL' ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                }}
              >
                All Days
              </button>
              <button
                type="button"
                onClick={() => setDateFilter(activeDate)}
                className="shrink-0 h-9 px-3.5 rounded-full text-[13px] font-semibold press"
                style={{
                  background: dateFilter === activeDate ? 'var(--ink)' : 'var(--porcelain)',
                  color: dateFilter === activeDate ? 'var(--porcelain)' : 'var(--ink-soft)',
                  border: dateFilter === activeDate ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                }}
              >
                {activeDate === todayISO() ? 'Today' : formatDateShort(activeDate)}
              </button>
              <input
                type="date"
                value={dateFilter === 'ALL' ? activeDate : dateFilter}
                onChange={(e) => setDateFilter(e.target.value || 'ALL')}
                className="shrink-0 h-9 px-3 rounded-full text-[12px] font-semibold outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />
            </div>

            <div className="shrink-0 pl-2 border-l border-[var(--hairline)]">
              <button
                data-tour="money-csv-btn"
                type="button"
                onClick={handleDownloadBalanceCsv}
                className="w-9 h-9 rounded-full flex items-center justify-center press"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
                title="Export Balance CSV"
                aria-label="Export Balance CSV"
              >
                <Download className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* L2 DARK ESPRESSO HERO CARD (One Hero Per Screen) */}
          <section data-tour="money-balance-hero" className="s-hero p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#FFFDF9]/60">
                  {dateFilter === 'ALL' ? 'Total Net Balance' : formatDateShort(dateFilter)}
                </div>
                <div
                  className="font-serif-display text-[34px] font-semibold leading-tight tabular mt-1"
                  style={{ color: balance.net >= 0 ? '#7CE0AD' : '#F8A999' }}
                >
                  {balance.net >= 0 ? `+${formatINR(balance.net)}` : formatINR(balance.net)}
                </div>
              </div>
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
                style={{
                  background: balance.net >= 0 ? 'rgba(124,224,173,0.16)' : 'rgba(248,169,153,0.16)',
                  color: balance.net >= 0 ? '#7CE0AD' : '#F8A999'
                }}
              >
                {balance.net >= 0 ? 'Profit' : 'Deficit'}
              </span>
            </div>

            <div className="grid grid-cols-2 divide-x divide-white/12 pt-1">
              <div className="pr-3">
                <div className="text-[11px] uppercase tracking-[0.05em] text-[#FFFDF9]/60">Income</div>
                <div className="font-serif-display text-[20px] font-semibold tabular text-[#FFFDF9] mt-0.5">
                  {formatINR(balance.totalIncome)}
                </div>
              </div>
              <div className="pl-4">
                <div className="text-[11px] uppercase tracking-[0.05em] text-[#FFFDF9]/60">Expenses</div>
                <div className="font-serif-display text-[20px] font-semibold tabular text-[#FFFDF9] mt-0.5">
                  {formatINR(balance.totalExpense)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => openLedgerModal('expense')}
                className="h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--clay)' }}
              >
                <Minus className="w-4 h-4" />
                Expense
              </button>
              <button
                type="button"
                onClick={() => openLedgerModal('income')}
                className="h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--emerald)' }}
              >
                <Plus className="w-4 h-4" />
                Income
              </button>
            </div>
          </section>

          {/* Category Breakdown Pills */}
          {Object.keys(balance.expByCat).length > 0 && (
            <div className="chip-rail">
              {Object.entries(balance.expByCat)
                .sort((a, b) => b[1] - a[1])
                .map(([cat, amt]) => (
                  <span
                    key={cat}
                    className="shrink-0 px-3 py-1.5 rounded-full text-[12px] font-semibold tabular"
                    style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                  >
                    {cat}: {formatINR(amt)}
                  </span>
                ))}
            </div>
          )}

          {/* Unified Ledger List */}
          <div className="space-y-2.5">
            <div className="s-tint-emerald px-4 py-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[14px] font-semibold text-[var(--ink)]">Milk Sales (Auto)</div>
                <div className="text-[12px] text-[var(--emerald)]">
                  {dateFilter === 'ALL' ? 'Saved sheets + live session' : formatDateShort(dateFilter)}
                </div>
              </div>
              <span className="font-serif-display text-[18px] font-semibold tabular text-[var(--emerald)]">
                +{formatINR(balance.milkSales)}
              </span>
            </div>

            {balance.incomes.map((inc) => (
              <div key={inc.id} className="s-card px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[var(--ink)] truncate">{inc.category}</div>
                  <div className="text-[12px] text-[var(--ink-soft)] truncate">
                    {inc.note} · {formatDateShort(inc.date)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-serif-display text-[16px] font-semibold tabular text-[var(--emerald)]">
                    +{formatINR(inc.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteExtraIncome(inc.id)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-faint)] hover:text-[var(--clay)]"
                    aria-label="Delete income"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}

            {balance.expenses.map((exp) => (
              <div key={exp.id} className="s-card px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[var(--ink)] truncate">
                    {formatExpenseCategory(exp.category)}
                  </div>
                  <div className="text-[12px] text-[var(--ink-soft)] truncate">
                    {exp.note} · {formatDateShort(exp.date)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-serif-display text-[16px] font-semibold tabular text-[var(--clay)]">
                    −{formatINR(exp.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(exp.id)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-faint)] hover:text-[var(--clay)]"
                    aria-label="Delete expense"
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
      {/* SUB-TAB 2: MONTH-END BILLS (ACCORDION ROWS + WHATSAPP QUEUE)      */}
      {/* ================================================================= */}
      {subTab === 'bills' && (
        <div className="space-y-3.5">
          {/* L2 Summary & Send All Queue Hero */}
          <section className="s-hero p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FFFDF9]/60">
                  {formatMonthLabel(monthISO)}
                </div>
                <div className="font-serif-display text-[30px] font-semibold tabular text-[#FFFDF9] mt-0.5">
                  {formatINR(billTotals.totalAmount)}
                </div>
                <div className="text-[12px] text-[#FFFDF9]/65 tabular">
                  Sent {billTotals.sentCount}/{billTotals.count} · {billTotals.totalLiters} L total
                </div>
              </div>
              <input
                type="month"
                value={monthISO}
                onChange={(e) => e.target.value && setMonthISO(e.target.value)}
                className="h-9 px-3 rounded-full text-[12px] font-semibold outline-none"
                style={{
                  background: 'rgba(255,253,249,0.12)',
                  color: '#FFFDF9',
                  border: '1px solid rgba(255,253,249,0.2)'
                }}
              />
            </div>

            {billItems.length > 0 && (
              <button
                data-tour="money-bills-queue"
                type="button"
                onClick={openQueue}
                className="w-full h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-2 press"
                style={{ background: 'var(--emerald)' }}
              >
                <MessageCircle className="w-4 h-4" />
                Send All Bills on WhatsApp (Queue)
              </button>
            )}
          </section>

          {/* Filter Chip Rail */}
          <ChipRail
            items={[
              { id: 'all', label: 'All', count: billTotals.count },
              { id: 'pending', label: 'Unsent', count: billTotals.unsentCount },
              { id: 'sent', label: 'Sent', count: billTotals.sentCount },
              { id: 'unpaid', label: 'Unpaid', count: billTotals.unpaidCount, tone: billTotals.unpaidCount > 0 ? 'warn' : 'default' }
            ]}
            activeId={billFilter}
            onChange={setBillFilter}
          />

          {/* Clean Accordion Customer Bill Rows (Tap row -> reveals actions cleanly!) */}
          <div className="space-y-2.5">
            {filteredBills.map(({ customer, bill }, billIdx) => {
              const isPaid = bill.balanceDue === 0 && bill.totalAmount > 0;
              const isOpen = expandedBillId === customer.id;
              return (
                <div
                  key={customer.id}
                  data-tour={billIdx === 0 ? 'money-first-bill' : undefined}
                  className="s-card px-4 py-3"
                  style={{
                    borderColor: isOpen ? 'var(--emerald)' : undefined,
                    contentVisibility: 'auto',
                    containIntrinsicSize: '0 68px'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedBillId(isOpen ? null : customer.id)}
                    className="w-full flex items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[14px] font-semibold text-[var(--ink)] truncate">
                          {customer.name}
                        </span>
                        {bill.sent && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                            style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                          >
                            Sent
                          </span>
                        )}
                        {isPaid && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                            style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                          >
                            Paid
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[var(--ink-soft)] tabular mt-0.5">
                        {bill.totalLiters} L · {customer.milkType === 'buffalo' ? 'Buffalo' : 'Cow'}
                        {bill.balanceDue > 0 && bill.paidAmount > 0 ? ` · Due ${formatINR(bill.balanceDue)}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-serif-display text-[18px] font-semibold tabular w-[84px] text-right text-[var(--ink)]">
                        {formatINR(bill.totalAmount)}
                      </span>
                      <ChevronDown
                        className="w-4 h-4 text-[var(--ink-faint)] transition-transform duration-200"
                        style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                      />
                    </div>
                  </button>

                  {/* Smooth CSS Grid Accordion Actions */}
                  <div className="accordion-grid" data-open={isOpen}>
                    <div className="accordion-inner">
                      <div className="pt-3 mt-3 border-t border-[var(--hairline)] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openPreview(customer.id)}
                          className="flex-1 h-10 rounded-[10px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                          style={{
                            background: 'var(--emerald)',
                            color: '#FFFDF9'
                          }}
                        >
                          <Eye className="w-4 h-4" />
                          {bill.sent ? 'View / Resend' : 'Preview & Send'}
                        </button>
                        <button
                          type="button"
                          disabled={!isPaid && bill.balanceDue <= 0}
                          onClick={() =>
                            isPaid
                              ? onClearMonthPayments(customer.id, monthISO)
                              : onRecordPayment(customer.id, monthISO, bill.balanceDue, 'UPI')
                          }
                          className="h-10 px-4 rounded-[10px] text-[13px] font-semibold press disabled:opacity-45"
                          style={{
                            background: isPaid ? 'var(--gold-wash)' : 'var(--canvas-deep)',
                            color: isPaid ? 'var(--gold-deep)' : 'var(--ink)'
                          }}
                        >
                          {isPaid ? 'Paid ✓' : bill.balanceDue <= 0 ? '₹0 Bill' : 'Mark Paid'}
                        </button>
                      </div>
                    </div>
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
        <div className="space-y-3">
          {savedSheets.length === 0 ? (
            <div className="s-card p-6 text-center text-[14px] text-[var(--ink-soft)]">
              No saved session sheets yet. Close a session from Today to archive it.
            </div>
          ) : (
            <div className="space-y-2.5">
              {savedSheets.map((sh) => {
                const confirming = confirmDeleteSheetId === sh.id;
                return (
                  <div key={sh.id} className="s-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold mb-1"
                          style={{
                            background: sh.session === 'morning' ? 'var(--gold-wash)' : 'var(--buffalo-wash)',
                            color: sh.session === 'morning' ? 'var(--gold-deep)' : 'var(--buffalo)'
                          }}
                        >
                          {sh.session === 'morning' ? 'Morning' : 'Evening'}
                        </span>
                        <div className="text-[15px] font-semibold text-[var(--ink)]">
                          {formatDateShort(sh.date)}
                        </div>
                        <div className="text-[12px] text-[var(--ink-faint)]">Saved {sh.closedAt}</div>
                      </div>
                      <div className="flex items-start gap-2">
                        <div className="text-right tabular">
                          <div className="font-serif-display text-[19px] font-semibold text-[var(--emerald)]">
                            {formatINR(sh.salesAmount)}
                          </div>
                          <div className="text-[12px] text-[var(--ink-soft)]">
                            {+(sh.deliveredBuff + sh.deliveredCow).toFixed(1)} L delivered
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSheetId(confirming ? null : sh.id)}
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 press"
                          style={{
                            background: confirming ? 'var(--clay)' : 'var(--clay-wash)',
                            color: confirming ? '#FFFDF9' : 'var(--clay)'
                          }}
                          title="Delete saved sheet"
                          aria-label={`Delete ${formatDateShort(sh.date)} ${sh.session} sheet`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {confirming ? (
                      <div
                        className="rounded-[12px] p-3 space-y-2.5 anim-in"
                        style={{ background: 'var(--clay-wash)', border: '1px solid rgba(180,68,46,0.22)' }}
                      >
                        <div className="text-[12px] font-semibold text-[var(--clay)]">
                          Delete this saved sheet? Session will unlock so you can edit &amp; re-save.
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteSheetId(null);
                              onDeleteSavedSheet(sh.id, true);
                            }}
                            className="h-9 rounded-[9px] text-[11.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1 press"
                            style={{ background: 'var(--emerald)' }}
                          >
                            <RotateCcw className="w-3 h-3" />
                            Delete &amp; Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteSheetId(null);
                              onDeleteSavedSheet(sh.id, false);
                            }}
                            className="h-9 rounded-[9px] text-[11.5px] font-semibold text-[#FFFDF9] press"
                            style={{ background: 'var(--clay)' }}
                          >
                            Delete Only
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSheetId(null)}
                            className="h-9 rounded-[9px] text-[11.5px] font-semibold press"
                            style={{ background: 'var(--porcelain)', color: 'var(--ink)' }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingSheet(sh)}
                          className="h-9 rounded-[10px] text-[13px] font-semibold press"
                          style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                        >
                          View Full Sheet
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadSheetCsv(sh)}
                          className="h-9 rounded-[10px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                          style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download CSV
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* PORTAL MODAL 1: ADD EXPENSE / ADD INCOME                          */}
      {/* ================================================================= */}
      <ModalSheet
        open={ledgerModal !== 'none'}
        onClose={() => setLedgerModal('none')}
        title={ledgerModal === 'expense' ? 'Add Expense' : 'Add Extra Income'}
        subtitle={`Saved instantly to ${farmName} Balance`}
        footer={
          <button
            type="submit"
            form="balance-entry-form"
            className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
            style={{ background: ledgerModal === 'expense' ? 'var(--clay)' : 'var(--emerald)' }}
          >
            {ledgerModal === 'expense' ? 'Save Expense' : 'Save Income'}
          </button>
        }
      >
        <form id="balance-entry-form" onSubmit={handleSaveEntry} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setLedgerModal('expense');
                if (!EXPENSE_CATS.includes(entryCat as ExpenseCategory)) setEntryCat('Feed');
              }}
              className="h-10 rounded-[12px] text-[13px] font-semibold press"
              style={{
                background: ledgerModal === 'expense' ? 'var(--clay)' : 'var(--porcelain)',
                color: ledgerModal === 'expense' ? '#FFFDF9' : 'var(--ink-soft)',
                border: ledgerModal === 'expense' ? '1px solid var(--clay)' : '1px solid var(--hairline)'
              }}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => {
                setLedgerModal('income');
                if (!INCOME_CATS.includes(entryCat as IncomeCategory)) setEntryCat('Ghee / Curd');
              }}
              className="h-10 rounded-[12px] text-[13px] font-semibold press"
              style={{
                background: ledgerModal === 'income' ? 'var(--emerald)' : 'var(--porcelain)',
                color: ledgerModal === 'income' ? '#FFFDF9' : 'var(--ink-soft)',
                border: ledgerModal === 'income' ? '1px solid var(--emerald)' : '1px solid var(--hairline)'
              }}
            >
              Extra Income
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Category</label>
              <select
                value={entryCat}
                onChange={(e) => setEntryCat(e.target.value)}
                className="ms-input"
              >
                {(ledgerModal === 'expense' ? EXPENSE_CATS : INCOME_CATS).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Date</label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="ms-input"
              />
            </div>
          </div>

          <div>
            <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Amount (₹) *</label>
            <input
              required
              type="number"
              inputMode="decimal"
              step="any"
              min="1"
              value={entryAmt}
              onChange={(e) => setEntryAmt(e.target.value)}
              placeholder="2400"
              className="ms-input font-serif-display text-[24px] font-semibold tabular h-14"
            />
          </div>

          <div>
            <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">Note</label>
            <input
              value={entryNote}
              onChange={(e) => setEntryNote(e.target.value)}
              placeholder="e.g. 2 bags cattle feed, ghee sale..."
              className="ms-input"
            />
          </div>
        </form>
      </ModalSheet>

      {/* ================================================================= */}
      {/* PORTAL MODAL 2: PREVIEW & EDIT SINGLE WHATSAPP BILL               */}
      {/* ================================================================= */}
      <ModalSheet
        open={Boolean(previewItem)}
        onClose={() => setPreviewCustId(null)}
        title="Preview & Send Bill"
        subtitle={
          previewItem ? `${previewItem.customer.name} · +91 ${previewItem.customer.phone || 'No phone'}` : ''
        }
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(previewText).catch(() => {});
                onShowToast('Bill text copied');
              }}
              className="h-11 rounded-[12px] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
            >
              <Copy className="w-4 h-4" />
              Copy
            </button>
            <button
              type="button"
              onClick={handleConfirmSendPreview}
              className="h-11 rounded-[12px] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 text-[#FFFDF9] press"
              style={{ background: 'var(--emerald)' }}
            >
              <ExternalLink className="w-4 h-4" />
              Send WhatsApp
            </button>
          </div>
        }
      >
        <textarea
          rows={11}
          value={previewText}
          onChange={(e) => setPreviewText(e.target.value)}
          className="w-full p-4 rounded-[16px] text-[13px] font-mono leading-relaxed outline-none resize-none"
          style={{ background: '#E9F5EC', border: '1px solid #C6E3CE', color: 'var(--ink)' }}
        />
      </ModalSheet>

      {/* ================================================================= */}
      {/* PORTAL MODAL 3: SEND ALL WHATSAPP BILLS QUEUE                     */}
      {/* ================================================================= */}
      <ModalSheet
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        title="WhatsApp Bill Queue"
        subtitle={
          queueDone
            ? `All ${queueIds.length} bills completed`
            : `Bill ${queueIdx + 1} of ${queueIds.length}`
        }
        footer={
          queueDone ? (
            <button
              type="button"
              onClick={() => setQueueOpen(false)}
              className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
              style={{ background: 'var(--emerald)' }}
            >
              Done
            </button>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => sendQueueStep(true)}
                className="w-full h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--emerald)' }}
              >
                <Check className="w-4 h-4" />
                Send on WhatsApp &amp; Next ({queueIdx + 1}/{queueIds.length})
              </button>
              <button
                type="button"
                onClick={() => sendQueueStep(false)}
                className="w-full h-10 rounded-[12px] text-[13px] font-semibold press"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                Skip &amp; Mark Sent
              </button>
            </div>
          )
        }
      >
        {queueDone ? (
          <div className="py-8 text-center space-y-2.5">
            <CheckCircle2 className="w-12 h-12 mx-auto text-[var(--emerald)]" />
            <div className="text-[16px] font-semibold text-[var(--ink)]">All Bills Processed</div>
            <div className="text-[13px] text-[var(--ink-soft)]">
              Every customer in this queue has been marked sent.
            </div>
          </div>
        ) : (
          currentQueueItem && (
            <div className="space-y-3.5">
              <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--canvas-deep)' }}>
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${Math.round((queueIdx / Math.max(1, queueIds.length)) * 100)}%`,
                    background: 'var(--emerald)'
                  }}
                />
              </div>

              <div className="s-card p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold truncate">{currentQueueItem.customer.name}</div>
                  <div className="text-[12px] text-[var(--ink-soft)]">
                    +91 {currentQueueItem.customer.phone} · {currentQueueItem.bill.totalLiters} L
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-serif-display text-[20px] font-semibold tabular text-[var(--emerald)]">
                    {formatINR(currentQueueItem.bill.balanceDue)}
                  </div>
                  {currentQueueItem.bill.balanceDue === 0 && currentQueueItem.bill.totalAmount > 0 && (
                    <span className="text-[10px] font-bold uppercase text-[var(--gold-deep)]">Paid ✓</span>
                  )}
                </div>
              </div>

              <pre
                className="p-4 rounded-[16px] text-[13px] font-sans whitespace-pre-wrap leading-relaxed"
                style={{ background: '#E9F5EC', border: '1px solid #C6E3CE', color: 'var(--ink)' }}
              >
                {buildWhatsAppBillText(data, currentQueueItem.customer, monthISO)}
              </pre>
            </div>
          )
        )}
      </ModalSheet>

      {/* ================================================================= */}
      {/* PORTAL MODAL 4: VIEW SAVED SESSION SHEET                          */}
      {/* ================================================================= */}
      <ModalSheet
        open={Boolean(viewingSheet)}
        onClose={() => setViewingSheet(null)}
        title={
          viewingSheet
            ? `${formatDateShort(viewingSheet.date)} · ${
                viewingSheet.session === 'morning' ? 'Morning' : 'Evening'
              } Sheet`
            : 'Session Sheet'
        }
        subtitle={viewingSheet ? `Saved ${viewingSheet.closedAt}` : ''}
        footer={
          viewingSheet && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleDownloadSheetCsv(viewingSheet)}
                className="w-full h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--emerald)' }}
              >
                <Download className="w-4 h-4" />
                Download Sheet CSV
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = viewingSheet.id;
                    setViewingSheet(null);
                    onDeleteSavedSheet(id, true);
                  }}
                  className="h-10 rounded-[11px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                  style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Delete &amp; Re-Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = viewingSheet.id;
                    setViewingSheet(null);
                    onDeleteSavedSheet(id, false);
                  }}
                  className="h-10 rounded-[11px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                  style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Sheet
                </button>
              </div>
            </div>
          )
        }
      >
        {viewingSheet && (
          <div className="space-y-3.5">
            <div className="s-card grid grid-cols-3 divide-x divide-[var(--hairline)] text-center">
              <div className="py-3 px-2">
                <div className="text-[11px] font-semibold uppercase text-[var(--ink-faint)]">Yield</div>
                <div className="font-serif-display text-[17px] font-semibold tabular mt-0.5">
                  {+(viewingSheet.yieldBuff + viewingSheet.yieldCow).toFixed(1)} L
                </div>
              </div>
              <div className="py-3 px-2">
                <div className="text-[11px] font-semibold uppercase text-[var(--emerald)]">Delivered</div>
                <div className="font-serif-display text-[17px] font-semibold tabular mt-0.5">
                  {+(viewingSheet.deliveredBuff + viewingSheet.deliveredCow).toFixed(1)} L
                </div>
              </div>
              <div className="py-3 px-2">
                <div className="text-[11px] font-semibold uppercase text-[var(--gold-deep)]">Sales</div>
                <div className="font-serif-display text-[17px] font-semibold tabular mt-0.5">
                  {formatINR(viewingSheet.salesAmount)}
                </div>
              </div>
            </div>

            <div className="s-card overflow-hidden">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--hairline)] text-[11px] uppercase text-[var(--ink-faint)] text-left">
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-2 text-center">Type</th>
                    <th className="py-2.5 px-2 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {viewingSheet.rows.map((r, i) => (
                    <tr key={i} className={r.off ? 'opacity-50' : ''}>
                      <td className="py-2.5 px-3 font-medium">{r.name}</td>
                      <td className="py-2.5 px-2 text-center text-[12px]">
                        {r.milkType === 'buffalo' ? 'Buff' : 'Cow'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-semibold tabular">
                        {r.off ? 'OFF' : `${r.qty}L`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular text-[var(--emerald)]">
                        {formatINR(r.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </ModalSheet>
    </div>
  );
};
