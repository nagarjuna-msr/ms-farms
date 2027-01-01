import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2
} from 'lucide-react';
import type { Customer, FarmData, MilkType, SessionType } from '../types';
import {
  buildWhatsAppUrl,
  formatDateShort,
  getEffectiveDelivery,
  getSessionStats
} from '../utils/farmMath';
import { ModalSheet } from './ModalSheet';
import { ChipRail, type ChipItem } from './UIPrimitives';

interface DeliveriesViewProps {
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  onAdjustQty: (customerId: string, delta: number) => void;
  onToggleOff: (customerId: string) => void;
  onRestoreRegular: (customerId: string) => void;
  onAddCustomer: (c: Omit<Customer, 'id' | 'active'>) => void;
  onUpdateCustomer: (id: string, patch: Partial<Customer>) => void;
  onDeleteCustomer: (id: string) => void;
  onOpenSheetSync: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export const DeliveriesView: React.FC<DeliveriesViewProps> = ({
  data,
  activeDate,
  activeSession,
  onAdjustQty,
  onToggleOff,
  onRestoreRegular,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onOpenSheetSync
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'buffalo' | 'cow' | 'off' | 'paused'>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Add customer form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [lane, setLane] = useState('');
  const [milkType, setMilkType] = useState<MilkType>('buffalo');
  const [morningReg, setMorningReg] = useState('1.0');
  const [eveningReg, setEveningReg] = useState('0.5');

  // Edit customer drawer form
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLane, setEditLane] = useState('');
  const [editMilkType, setEditMilkType] = useState<MilkType>('buffalo');
  const [editMorningReg, setEditMorningReg] = useState('1.0');
  const [editEveningReg, setEditEveningReg] = useState('0.5');
  const [editCustomRate, setEditCustomRate] = useState('');
  const [editActive, setEditActive] = useState(true);

  const stats = useMemo(
    () => getSessionStats(data, activeDate, activeSession, 'all'),
    [data, activeDate, activeSession]
  );

  const pausedCount = useMemo(
    () => data.customers.filter((c) => !c.active).length,
    [data.customers]
  );

  React.useEffect(() => {
    if (filter === 'paused' && pausedCount === 0) setFilter('all');
  }, [filter, pausedCount]);

  const filterChips = useMemo<ChipItem<'all' | 'buffalo' | 'cow' | 'off' | 'paused'>[]>(() => {
    const items: ChipItem<'all' | 'buffalo' | 'cow' | 'off' | 'paused'>[] = [
      { id: 'all', label: 'All', count: stats.totalAssignedHomes },
      { id: 'buffalo', label: 'Buffalo' },
      { id: 'cow', label: 'Cow' },
      { id: 'off', label: 'Off', count: stats.offCount, tone: stats.offCount > 0 ? 'danger' : 'default' }
    ];
    if (pausedCount > 0) {
      items.push({ id: 'paused', label: 'Paused', count: pausedCount });
    }
    return items;
  }, [stats.totalAssignedHomes, stats.offCount, pausedCount]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.customers.filter((c) => {
      if (filter === 'paused') {
        if (c.active) return false;
      } else {
        if (!c.active) return false;
        const eff = getEffectiveDelivery(data, activeDate, activeSession, c);
        if (filter === 'buffalo' && c.milkType !== 'buffalo') return false;
        if (filter === 'cow' && c.milkType !== 'cow') return false;
        if (filter === 'off' && !eff.off) return false;
      }
      if (
        q &&
        !(
          c.name.toLowerCase().includes(q) ||
          c.lane.toLowerCase().includes(q) ||
          c.phone.includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [data, activeDate, activeSession, search, filter]);

  const editingCustomer = useMemo(
    () => (editingCustomerId ? data.customers.find((c) => c.id === editingCustomerId) ?? null : null),
    [data.customers, editingCustomerId]
  );

  const openEditDrawer = (c: Customer) => {
    setEditingCustomerId(c.id);
    setConfirmDeleteOpen(false);
    setEditName(c.name);
    setEditPhone(c.phone);
    setEditLane(c.lane);
    setEditMilkType(c.milkType);
    setEditMorningReg(String(c.morningRegular));
    setEditEveningReg(String(c.eveningRegular));
    setEditCustomRate(c.customRate ? String(c.customRate) : '');
    setEditActive(c.active);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer || !editName.trim()) return;
    const rateVal = parseFloat(editCustomRate);
    onUpdateCustomer(editingCustomer.id, {
      name: editName.trim(),
      phone: editPhone.trim(),
      lane: editLane.trim() || 'Main Road',
      milkType: editMilkType,
      morningRegular: Math.max(0, +(parseFloat(editMorningReg) || 0).toFixed(1)),
      eveningRegular: Math.max(0, +(parseFloat(editEveningReg) || 0).toFixed(1)),
      customRate: Number.isFinite(rateVal) && rateVal > 0 ? Math.round(rateVal) : undefined,
      active: editActive
    });
    setEditingCustomerId(null);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddCustomer({
      name: name.trim(),
      phone: phone.trim(),
      lane: lane.trim() || 'Main Road',
      shedId: 'shed1',
      milkType,
      morningRegular: Math.max(0, +(parseFloat(morningReg) || 0).toFixed(1)),
      eveningRegular: Math.max(0, +(parseFloat(eveningReg) || 0).toFixed(1))
    });
    setName('');
    setPhone('');
    setLane('');
    setAddOpen(false);
  };

  return (
    <div className="space-y-3 anim-in">
      {/* Search + Quick Actions */}
      <div className="flex items-center gap-2">
        <div data-tour="deliveries-search" className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers or street..."
            className="w-full h-10 pl-10 pr-3.5 rounded-full text-[14px] outline-none"
            style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
          />
        </div>
        <button
          data-tour="deliveries-add-btn"
          onClick={() => setAddOpen(true)}
          className="h-10 px-3.5 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 shrink-0 press"
          style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
        <button
          onClick={onOpenSheetSync}
          className="h-10 w-10 rounded-full flex items-center justify-center shrink-0 press"
          style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
          title="Sync from Google Sheets"
          aria-label="Sync from Google Sheets"
        >
          <FileSpreadsheet className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Chip Rail + Delivered Total */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0">
          <ChipRail items={filterChips} activeId={filter} onChange={setFilter} />
        </div>
        <span className="text-[13px] font-semibold tabular text-[var(--emerald)] shrink-0 pl-1">
          {stats.delivered} L
        </span>
      </div>

      {/* Airy 76px Customer Cards */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="s-card p-6 text-center space-y-3">
            <div className="text-[14px] font-medium text-[var(--ink-soft)]">No customers found.</div>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => setAddOpen(true)}
                className="h-10 px-4 rounded-full text-[13px] font-semibold press"
                style={{ background: 'var(--gold)', color: 'var(--ink)' }}
              >
                + Add Customer
              </button>
              <button
                onClick={onOpenSheetSync}
                className="h-10 px-4 rounded-full text-[13px] font-semibold press"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
              >
                Sync Sheet
              </button>
            </div>
          </div>
        ) : (
          filtered.map((c, rowIdx) => {
            const eff = getEffectiveDelivery(data, activeDate, activeSession, c);
            const delta = +(eff.qty - eff.regular).toFixed(1);
            const isBuff = c.milkType === 'buffalo';

            return (
              <div
                key={c.id}
                data-tour={rowIdx === 0 ? 'deliveries-first-card' : undefined}
                className={`s-card px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                  eff.off || !c.active ? 'is-off' : ''
                }`}
                style={{ contentVisibility: 'auto', containIntrinsicSize: '0 76px' }}
              >
                {/* Left: Avatar + Name + Clean Single Meta Line (Tap -> Customer Edit Drawer) */}
                <button
                  type="button"
                  onClick={() => openEditDrawer(c)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left press-card"
                >
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-semibold shrink-0"
                    style={{
                      background: isBuff ? 'var(--buffalo-wash)' : 'var(--cow-wash)',
                      color: isBuff ? 'var(--buffalo)' : 'var(--gold-deep)'
                    }}
                  >
                    {getInitials(c.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[14px] font-semibold truncate strike-anim text-[var(--ink)]">
                        {c.name}
                      </span>
                      {!c.active && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0"
                          style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                        >
                          Paused
                        </span>
                      )}
                      {c.active && !eff.off && eff.isChanged && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 tabular"
                          style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                        >
                          {delta > 0 ? `+${delta}` : delta}L
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-[var(--ink-soft)] truncate mt-0.5">
                      {isBuff ? 'Buffalo' : 'Cow'} · {c.lane} · {c.morningRegular}M/{c.eveningRegular}E
                    </div>
                  </div>
                </button>

                {/* Right: 34px Tactile Stepper + Off Pill */}
                {c.active ? (
                  <div
                    data-tour={rowIdx === 0 ? 'deliveries-first-controls' : undefined}
                    className="flex items-center gap-1.5 shrink-0"
                  >
                    <div
                      className="flex items-center rounded-[12px] p-1 gap-0.5"
                      style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                    >
                      <button
                        type="button"
                        onClick={() => onAdjustQty(c.id, -0.5)}
                        className="hit-slop w-[32px] h-[32px] rounded-full flex items-center justify-center font-bold text-[15px] press"
                        style={{ background: 'var(--porcelain)', color: 'var(--ink)' }}
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <span
                        className="min-w-[42px] text-center font-serif-display text-[15px] font-semibold tabular"
                        style={{ color: eff.off ? 'var(--clay)' : 'var(--ink)' }}
                      >
                        {eff.off ? 'OFF' : `${eff.qty.toFixed(1)}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustQty(c.id, 0.5)}
                        className="hit-slop w-[32px] h-[32px] rounded-full flex items-center justify-center font-bold text-[15px] press"
                        style={{ background: 'var(--porcelain)', color: 'var(--ink)' }}
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleOff(c.id)}
                      className="h-9 px-2.5 rounded-[12px] text-[12px] font-semibold press"
                      style={{
                        background: eff.off ? 'var(--emerald)' : 'var(--clay-wash)',
                        color: eff.off ? '#FFFDF9' : 'var(--clay)'
                      }}
                    >
                      {eff.off ? 'On' : 'Off'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdateCustomer(c.id, { active: true })}
                    className="h-9 px-3.5 rounded-full text-[13px] font-semibold shrink-0 press"
                    style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                  >
                    Resume
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* PORTAL MODAL 1: CUSTOMER EDIT DRAWER */}
      <ModalSheet
        open={Boolean(editingCustomer)}
        onClose={() => setEditingCustomerId(null)}
        title={editingCustomer?.name || 'Edit Customer'}
        subtitle={editingCustomer ? `${editingCustomer.lane} · ${editingCustomer.phone || 'No phone'}` : ''}
        headerRight={
          editingCustomer?.phone ? (
            <a
              href={buildWhatsAppUrl(
                editingCustomer.phone,
                `Hello ${editingCustomer.name} — ${data.settings.farmName || 'MS Farms'} Milk Service.`
              )}
              target="_blank"
              rel="noreferrer"
              className="h-9 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 text-[#FFFDF9] press"
              style={{ background: 'var(--emerald)' }}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          ) : null
        }
        footer={
          <button
            type="submit"
            form="edit-customer-form"
            className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
            style={{ background: 'var(--emerald)' }}
          >
            Save Customer Changes
          </button>
        }
      >
        {editingCustomer && (
          <div className="space-y-5">
            {/* Quick Today Session Override */}
            {editingCustomer.active && (() => {
              const eff = getEffectiveDelivery(data, activeDate, activeSession, editingCustomer);
              return (
                <div className="s-card p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
                      {formatDateShort(activeDate)} · {activeSession === 'morning' ? 'Morning' : 'Evening'}
                    </span>
                    <span className="text-[14px] font-semibold tabular text-[var(--ink)]">
                      {eff.off ? 'OFF' : `${eff.qty.toFixed(1)} L`}
                      <span className="text-[12px] font-normal text-[var(--ink-soft)]"> (Reg {eff.regular}L)</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAdjustQty(editingCustomer.id, -0.5)}
                      className="h-9 rounded-[10px] text-[12px] font-semibold press"
                      style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                    >
                      −0.5
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustQty(editingCustomer.id, 0.5)}
                      className="h-9 rounded-[10px] text-[12px] font-semibold press"
                      style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                    >
                      +0.5
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustQty(editingCustomer.id, 1.0)}
                      className="h-9 rounded-[10px] text-[12px] font-semibold press"
                      style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                    >
                      +1.0
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleOff(editingCustomer.id)}
                      className="h-9 rounded-[10px] text-[12px] font-semibold press"
                      style={{
                        background: eff.off ? 'var(--clay)' : 'var(--clay-wash)',
                        color: eff.off ? '#FFFDF9' : 'var(--clay)'
                      }}
                    >
                      {eff.off ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      disabled={!eff.isChanged}
                      onClick={() => onRestoreRegular(editingCustomer.id)}
                      className="h-9 rounded-[10px] text-[12px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40 press"
                      style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Permanent Profile Form */}
            <form id="edit-customer-form" onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
                Permanent Customer Details
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                  Customer Name
                </label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="ms-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[12px] font-semibold text-[var(--ink-soft)] flex items-center gap-1 mb-1">
                    <Phone className="w-3.5 h-3.5 text-[var(--emerald)]" />
                    WhatsApp Number
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="ms-input tabular"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Street / Area
                  </label>
                  <input
                    value={editLane}
                    onChange={(e) => setEditLane(e.target.value)}
                    placeholder="Street name"
                    className="ms-input"
                  />
                </div>
              </div>

              {/* Clean Segmented Milk Type */}
              <div>
                <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1.5">
                  Milk Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['buffalo', 'cow'] as MilkType[]).map((mt) => {
                    const on = editMilkType === mt;
                    return (
                      <button
                        type="button"
                        key={mt}
                        onClick={() => setEditMilkType(mt)}
                        className="h-11 rounded-[12px] text-[14px] font-semibold press"
                        style={{
                          background: on ? 'var(--ink)' : 'var(--porcelain)',
                          color: on ? 'var(--porcelain)' : 'var(--ink-soft)',
                          border: on ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                        }}
                      >
                        {mt === 'buffalo'
                          ? `Buffalo · ₹${data.settings.rates.buffalo}`
                          : `Cow · ₹${data.settings.rates.cow}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Regular Quantities */}
              <div className="grid grid-cols-3 gap-2.5">
                <label className="s-card p-3 block">
                  <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Morning (L)</div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={editMorningReg}
                    onChange={(e) => setEditMorningReg(e.target.value)}
                    className="w-full font-serif-display text-[20px] font-semibold bg-transparent outline-none tabular mt-1"
                  />
                </label>
                <label className="s-card p-3 block">
                  <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Evening (L)</div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={editEveningReg}
                    onChange={(e) => setEditEveningReg(e.target.value)}
                    className="w-full font-serif-display text-[20px] font-semibold bg-transparent outline-none tabular mt-1"
                  />
                </label>
                <label className="s-card p-3 block">
                  <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Rate ₹/L</div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    placeholder={String(
                      editMilkType === 'buffalo' ? data.settings.rates.buffalo : data.settings.rates.cow
                    )}
                    value={editCustomRate}
                    onChange={(e) => setEditCustomRate(e.target.value)}
                    className="w-full font-serif-display text-[20px] font-semibold bg-transparent outline-none tabular mt-1"
                  />
                </label>
              </div>

              {/* Active / Pause Subscription Row */}
              <div className="s-card px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-semibold text-[var(--ink)]">Subscription Status</div>
                  <div className="text-[12px] text-[var(--ink-soft)]">
                    Pause if customer stopped milk temporarily
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditActive((v) => !v)}
                  className="h-9 px-3.5 rounded-full text-[13px] font-semibold shrink-0 press"
                  style={{
                    background: editActive ? 'var(--emerald-wash)' : 'var(--clay-wash)',
                    color: editActive ? 'var(--emerald)' : 'var(--clay)'
                  }}
                >
                  {editActive ? 'Active' : 'Paused'}
                </button>
              </div>

              {/* Safe 2-Step Delete Customer */}
              <div
                className="rounded-2xl p-3.5 space-y-2.5"
                style={{
                  background: confirmDeleteOpen ? 'var(--clay-wash)' : 'var(--canvas)',
                  border: `1px solid ${confirmDeleteOpen ? 'rgba(181,74,50,0.35)' : 'var(--hairline)'}`
                }}
              >
                {confirmDeleteOpen ? (
                  <div className="space-y-2.5">
                    <div className="text-[13px] font-semibold text-[var(--clay)]">
                      Delete {editingCustomer.name} permanently?
                    </div>
                    <div className="text-[12px] text-[var(--ink-soft)]">
                      Removes customer from Deliveries &amp; future bills. Past saved sheets stay safe — and you can tap Undo immediately if deleted by mistake.
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteOpen(false)}
                        className="flex-1 h-10 rounded-[10px] text-[13px] font-semibold press"
                        style={{ background: 'var(--porcelain)', color: 'var(--ink)' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = editingCustomer.id;
                          setConfirmDeleteOpen(false);
                          setEditingCustomerId(null);
                          onDeleteCustomer(targetId);
                        }}
                        className="flex-1 h-10 rounded-[10px] text-[13px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
                        style={{ background: 'var(--clay)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="w-full h-9 rounded-[10px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                    style={{ color: 'var(--clay)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete Customer
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </ModalSheet>

      {/* PORTAL MODAL 2: ADD CUSTOMER */}
      <ModalSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Customer"
        subtitle="Sets default Morning & Evening regular milk quantity"
        footer={
          <button
            type="submit"
            form="add-customer-form"
            className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
            style={{ background: 'var(--emerald)' }}
          >
            Save Customer
          </button>
        }
      >
        <form id="add-customer-form" onSubmit={handleSaveCustomer} className="space-y-3.5">
          <div>
            <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
              Customer Name *
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ramesh Goud"
              className="ms-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                WhatsApp Number
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="ms-input tabular"
              />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-[var(--ink-soft)] block mb-1">
                Street / Area
              </label>
              <input
                value={lane}
                onChange={(e) => setLane(e.target.value)}
                placeholder="Gandhi Nagar"
                className="ms-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(['buffalo', 'cow'] as MilkType[]).map((mt) => {
              const on = milkType === mt;
              return (
                <button
                  type="button"
                  key={mt}
                  onClick={() => setMilkType(mt)}
                  className="h-11 rounded-[12px] text-[14px] font-semibold press"
                  style={{
                    background: on ? 'var(--ink)' : 'var(--porcelain)',
                    color: on ? 'var(--porcelain)' : 'var(--ink-soft)',
                    border: on ? '1px solid var(--ink)' : '1px solid var(--hairline)'
                  }}
                >
                  {mt === 'buffalo'
                    ? `Buffalo · ₹${data.settings.rates.buffalo}`
                    : `Cow · ₹${data.settings.rates.cow}`}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="s-card p-3 block">
              <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Morning Reg (L)</div>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={morningReg}
                onChange={(e) => setMorningReg(e.target.value)}
                className="w-full font-serif-display text-[22px] font-semibold bg-transparent outline-none tabular mt-1"
              />
            </label>
            <label className="s-card p-3 block">
              <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Evening Reg (L)</div>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={eveningReg}
                onChange={(e) => setEveningReg(e.target.value)}
                className="w-full font-serif-display text-[22px] font-semibold bg-transparent outline-none tabular mt-1"
              />
            </label>
          </div>
        </form>
      </ModalSheet>
    </div>
  );
};
