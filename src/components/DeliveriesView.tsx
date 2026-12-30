import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  FileSpreadsheet,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Search,
  X
} from 'lucide-react';
import type { Customer, FarmData, MilkType, SessionType, ShedFilter, ShedId } from '../types';
import {
  buildWhatsAppUrl,
  formatDateShort,
  getEffectiveDelivery,
  getSessionStats,
  getShedName
} from '../utils/farmMath';
import { PasteImportSheet } from './PasteImportSheet';

interface DeliveriesViewProps {
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  shedFilter: ShedFilter;
  onAdjustQty: (customerId: string, delta: number) => void;
  onToggleOff: (customerId: string) => void;
  onRestoreRegular: (customerId: string) => void;
  onAddCustomer: (c: Omit<Customer, 'id' | 'active'>) => void;
  onUpdateCustomer: (id: string, patch: Partial<Customer>) => void;
  onUpsertCustomersBatch: (items: Array<Omit<Customer, 'id' | 'active'>>, mode: 'add' | 'update') => void;
}

export const DeliveriesView: React.FC<DeliveriesViewProps> = ({
  data,
  activeDate,
  activeSession,
  shedFilter,
  onAdjustQty,
  onToggleOff,
  onRestoreRegular,
  onAddCustomer,
  onUpdateCustomer,
  onUpsertCustomersBatch
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'buffalo' | 'cow' | 'exceptions' | 'paused'>('all');
  const [modalMode, setModalMode] = useState<'none' | 'add' | 'import'>('none');
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);

  // Add customer form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [lane, setLane] = useState('');
  const [shedId, setShedId] = useState<ShedId>(shedFilter === 'shed2' ? 'shed2' : 'shed1');
  const [milkType, setMilkType] = useState<MilkType>('buffalo');
  const [morningReg, setMorningReg] = useState('1.0');
  const [eveningReg, setEveningReg] = useState('0.5');

  // Edit customer drawer form state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLane, setEditLane] = useState('');
  const [editShedId, setEditShedId] = useState<ShedId>('shed1');
  const [editMilkType, setEditMilkType] = useState<MilkType>('buffalo');
  const [editMorningReg, setEditMorningReg] = useState('1.0');
  const [editEveningReg, setEditEveningReg] = useState('0.5');
  const [editCustomRate, setEditCustomRate] = useState('');
  const [editActive, setEditActive] = useState(true);

  const stats = useMemo(
    () => getSessionStats(data, activeDate, activeSession, shedFilter),
    [data, activeDate, activeSession, shedFilter]
  );

  const pausedCount = useMemo(
    () =>
      data.customers.filter(
        (c) => !c.active && (shedFilter === 'all' || c.shedId === shedFilter)
      ).length,
    [data.customers, shedFilter]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.customers.filter((c) => {
      if (shedFilter !== 'all' && c.shedId !== shedFilter) return false;
      if (filter === 'paused') {
        if (c.active) return false;
      } else {
        if (!c.active) return false;
        const eff = getEffectiveDelivery(data, activeDate, activeSession, c);
        if (filter === 'buffalo' && c.milkType !== 'buffalo') return false;
        if (filter === 'cow' && c.milkType !== 'cow') return false;
        if (filter === 'exceptions' && !eff.isChanged) return false;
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
  }, [data, activeDate, activeSession, shedFilter, search, filter]);

  const editingCustomer = useMemo(
    () => (editingCustomerId ? data.customers.find((c) => c.id === editingCustomerId) ?? null : null),
    [data.customers, editingCustomerId]
  );

  const openEditDrawer = (c: Customer) => {
    setEditingCustomerId(c.id);
    setEditName(c.name);
    setEditPhone(c.phone);
    setEditLane(c.lane);
    setEditShedId(c.shedId);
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
      lane: editLane.trim() || 'Main Street',
      shedId: editShedId,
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
      lane: lane.trim() || 'Main Street',
      shedId,
      milkType,
      morningRegular: Math.max(0, +(parseFloat(morningReg) || 0).toFixed(1)),
      eveningRegular: Math.max(0, +(parseFloat(eveningReg) || 0).toFixed(1))
    });
    setName('');
    setPhone('');
    setLane('');
    setModalMode('none');
  };

  return (
    <div className="space-y-3 anim-in">
      {/* Exception-First Thesis Banner */}
      <div
        className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2"
        style={{ background: 'var(--emerald-wash)', border: '1px solid rgba(31,122,82,0.22)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Check className="w-4 h-4 shrink-0 text-[var(--emerald)]" strokeWidth={2.4} />
          <span className="text-xs font-semibold truncate text-[var(--emerald)]">
            {stats.totalAssignedHomes} regular ({getShedName(data, shedFilter)}) · Tap name to edit details
          </span>
        </div>
        <span className="text-xs font-bold tabular shrink-0 text-[var(--ink)]">{stats.delivered} L</span>
      </div>

      {/* Search + Add + Google Sheets Import Buttons */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, lane, or WhatsApp..."
            className="w-full pl-9 pr-3 py-2.5 rounded-2xl text-xs font-medium outline-none"
            style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
          />
        </div>
        <button
          onClick={() => {
            setShedId(shedFilter === 'shed2' ? 'shed2' : 'shed1');
            setModalMode('add');
          }}
          className="h-10 px-3 rounded-2xl text-xs font-bold inline-flex items-center gap-1 shrink-0 transition-transform active:scale-95"
          style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
          title="Add Customer"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
        <button
          onClick={() => setModalMode('import')}
          className="h-10 px-2.5 rounded-2xl flex items-center gap-1 text-[11px] font-bold shrink-0 transition-transform active:scale-95"
          style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
          title="Import from Google Sheets"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span className="hidden xs:inline">Sheets</span>
        </button>
      </div>

      {/* Segmented Filter */}
      <div className={`ms-well grid p-1 rounded-[14px] ${pausedCount > 0 ? 'grid-cols-5' : 'grid-cols-4'}`}>
        {(
          [
            { id: 'all', label: `All (${stats.totalAssignedHomes})` },
            { id: 'buffalo', label: 'Buffalo' },
            { id: 'cow', label: 'Cow' },
            { id: 'exceptions', label: `Exc (${stats.exceptions.length})` },
            ...(pausedCount > 0 ? [{ id: 'paused' as const, label: `Off (${pausedCount})` }] : [])
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className="py-1.5 px-1 rounded-[11px] text-[11px] font-semibold transition-all truncate"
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

      {/* Customer List */}
      <div className="space-y-2">
        {filtered.length === 0 ? (
          <div className="ms-card p-6 text-center space-y-2">
            <div className="text-xs font-semibold text-[var(--ink-soft)]">No customers found here.</div>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => setModalMode('add')}
                className="px-4 py-2 rounded-full text-xs font-bold"
                style={{ background: 'var(--gold)', color: 'var(--ink)' }}
              >
                + Add Customer
              </button>
              <button
                onClick={() => setModalMode('import')}
                className="px-4 py-2 rounded-full text-xs font-bold"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--emerald)' }}
              >
                Paste from Sheets
              </button>
            </div>
          </div>
        ) : (
          filtered.map((c) => {
            const eff = getEffectiveDelivery(data, activeDate, activeSession, c);
            const dotColor = c.milkType === 'buffalo' ? 'var(--buffalo)' : 'var(--cow)';
            const isS1 = c.shedId === 'shed1';
            const delta = +(eff.qty - eff.regular).toFixed(1);

            return (
              <div
                key={c.id}
                className={`ms-card px-3.5 py-2.5 flex items-center justify-between gap-2 transition-all ${
                  eff.off || !c.active ? 'is-off' : ''
                }`}
              >
                {/* Tappable Customer Info -> Opens Customer Edit Drawer */}
                <button
                  type="button"
                  onClick={() => openEditDrawer(c)}
                  className="min-w-0 flex-1 text-left group"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: dotColor }} />
                    <span className="text-[13px] font-bold truncate strike-anim text-[var(--ink)] group-hover:underline">
                      {c.name}
                    </span>
                    {!c.active && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[9px] font-bold shrink-0"
                        style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                      >
                        Paused
                      </span>
                    )}
                    {c.active && !eff.off && eff.isChanged && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                        style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                      >
                        {delta > 0 ? `+${delta}` : delta}L
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--ink-soft)] flex items-center gap-1.5 mt-0.5 truncate">
                    <span
                      className="px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0"
                      style={{
                        background: isS1 ? 'var(--shed1-wash)' : 'var(--shed2-wash)',
                        color: isS1 ? 'var(--shed1)' : 'var(--shed2)'
                      }}
                    >
                      {isS1 ? 'S1' : 'S2'}
                    </span>
                    <span className="truncate">
                      {c.morningRegular}M/{c.eveningRegular}E L
                      {c.phone ? ` · ${c.phone}` : ''}
                      {` · ${c.lane}`}
                    </span>
                  </div>
                </button>

                {c.active ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      className="flex items-center rounded-full p-0.5"
                      style={{ background: 'var(--canvas-deep)', border: '1px solid var(--hairline)' }}
                    >
                      <button
                        onClick={() => onAdjustQty(c.id, -0.5)}
                        className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm active:scale-90 transition-transform"
                        style={{ background: 'var(--porcelain)', color: 'var(--ink)' }}
                      >
                        −
                      </button>
                      <span
                        className="w-11 text-center text-xs font-bold tabular"
                        style={{ color: eff.off ? 'var(--clay)' : 'var(--ink)' }}
                      >
                        {eff.off ? '0.0' : eff.qty.toFixed(1)}L
                      </span>
                      <button
                        onClick={() => onAdjustQty(c.id, 0.5)}
                        className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm active:scale-90 transition-transform"
                        style={{ background: 'var(--porcelain)', color: 'var(--ink)' }}
                      >
                        +
                      </button>
                    </div>

                    <button
                      onClick={() => onToggleOff(c.id)}
                      className="px-2.5 h-8 rounded-full text-[11px] font-bold transition-all active:scale-90"
                      style={{
                        background: eff.off ? 'var(--clay)' : 'var(--clay-wash)',
                        color: eff.off ? '#FFFDF9' : 'var(--clay)'
                      }}
                    >
                      {eff.off ? 'On' : 'Off'}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => openEditDrawer(c)}
                    className="px-3 h-8 rounded-full text-[11px] font-bold shrink-0"
                    style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                  >
                    Edit / Resume
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Customer Edit Drawer (Today Override + Permanent Details & WhatsApp) */}
      {editingCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
          onClick={() => setEditingCustomerId(null)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                >
                  <Edit3 className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-serif-display text-base font-bold truncate text-[var(--ink)]">
                    {editingCustomer.name}
                  </h3>
                  <div className="text-[11px] text-[var(--ink-soft)] truncate">
                    {getShedName(data, editingCustomer.shedId)} · {editingCustomer.lane}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {editingCustomer.phone && (
                  <a
                    href={buildWhatsAppUrl(
                      editingCustomer.phone,
                      `Namaste ${editingCustomer.name} garu — MS Farms Milk Service.`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 text-[#FFFDF9]"
                    style={{ background: '#1F7A52' }}
                    title="Open WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                )}
                <button
                  onClick={() => setEditingCustomerId(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              {/* Section 1: Quick Today's Session Override */}
              {editingCustomer.active && (() => {
                const eff = getEffectiveDelivery(data, activeDate, activeSession, editingCustomer);
                return (
                  <div
                    className="rounded-2xl p-3 space-y-2"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                        {formatDateShort(activeDate)} · {activeSession === 'morning' ? 'Morning' : 'Evening'} Only
                      </div>
                      <span className="text-xs font-bold tabular text-[var(--ink)]">
                        {eff.off ? 'OFF (0 L)' : `${eff.qty.toFixed(1)} L`}
                        <span className="font-normal text-[var(--ink-faint)]"> (Reg {eff.regular}L)</span>
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAdjustQty(editingCustomer.id, -0.5)}
                        className="py-1.5 rounded-xl text-[11px] font-bold"
                        style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                      >
                        −0.5L
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustQty(editingCustomer.id, 0.5)}
                        className="py-1.5 rounded-xl text-[11px] font-bold"
                        style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                      >
                        +0.5L
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustQty(editingCustomer.id, 1.0)}
                        className="py-1.5 rounded-xl text-[11px] font-bold"
                        style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                      >
                        +1.0L
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleOff(editingCustomer.id)}
                        className="py-1.5 rounded-xl text-[11px] font-bold"
                        style={{
                          background: eff.off ? 'var(--clay)' : 'var(--clay-wash)',
                          color: eff.off ? '#FFFDF9' : 'var(--clay)'
                        }}
                      >
                        {eff.off ? 'Undo Off' : 'Off'}
                      </button>
                      <button
                        type="button"
                        disabled={!eff.isChanged}
                        onClick={() => onRestoreRegular(editingCustomer.id)}
                        className="py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-0.5 disabled:opacity-40"
                        style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                        title="Reset to regular"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reg
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Section 2: Permanent Customer Details & Everyday Milk Qty */}
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                  Permanent Details &amp; Everyday Milk Quantity
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[var(--ink-soft)] block mb-1">
                    Customer Name
                  </label>
                  <input
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--ink-soft)] flex items-center gap-1 mb-1">
                      <Phone className="w-3 h-3 text-[var(--emerald)]" />
                      WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="10-digit WhatsApp"
                      className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-semibold tabular outline-none"
                      style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--ink-soft)] block mb-1">
                      Street / Lane
                    </label>
                    <input
                      value={editLane}
                      onChange={(e) => setEditLane(e.target.value)}
                      placeholder="Area / Street"
                      className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                      style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--ink-soft)] block mb-1">Shed</label>
                    <select
                      value={editShedId}
                      onChange={(e) => setEditShedId(e.target.value as ShedId)}
                      className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                      style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                    >
                      <option value="shed1">{data.settings.sheds.shed1.name}</option>
                      <option value="shed2">{data.settings.sheds.shed2.name}</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--ink-soft)] block mb-1">Milk Type</label>
                    <select
                      value={editMilkType}
                      onChange={(e) => setEditMilkType(e.target.value as MilkType)}
                      className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                      style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                    >
                      <option value="buffalo">Buffalo (₹{data.settings.rates.buffalo}/L)</option>
                      <option value="cow">Cow (₹{data.settings.rates.cow}/L)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="ms-card p-2.5">
                    <div className="text-[10px] font-semibold text-[var(--ink-soft)]">Morning (L)</div>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={editMorningReg}
                      onChange={(e) => setEditMorningReg(e.target.value)}
                      className="w-full font-serif-display text-lg font-bold bg-transparent outline-none tabular"
                    />
                  </label>
                  <label className="ms-card p-2.5">
                    <div className="text-[10px] font-semibold text-[var(--ink-soft)]">Evening (L)</div>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={editEveningReg}
                      onChange={(e) => setEditEveningReg(e.target.value)}
                      className="w-full font-serif-display text-lg font-bold bg-transparent outline-none tabular"
                    />
                  </label>
                  <label className="ms-card p-2.5">
                    <div className="text-[10px] font-semibold text-[var(--ink-soft)]">Custom ₹/L</div>
                    <input
                      type="number"
                      min="0"
                      placeholder={String(
                        editMilkType === 'buffalo' ? data.settings.rates.buffalo : data.settings.rates.cow
                      )}
                      value={editCustomRate}
                      onChange={(e) => setEditCustomRate(e.target.value)}
                      className="w-full font-serif-display text-lg font-bold bg-transparent outline-none tabular"
                    />
                  </label>
                </div>

                <div
                  className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <div>
                    <div className="text-xs font-bold text-[var(--ink)]">Active Subscription</div>
                    <div className="text-[10px] text-[var(--ink-soft)]">
                      Pause if customer stopped taking milk temporarily
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditActive((v) => !v)}
                    className="px-3 py-1 rounded-full text-[11px] font-bold transition-all"
                    style={{
                      background: editActive ? 'var(--emerald-wash)' : 'var(--clay-wash)',
                      color: editActive ? 'var(--emerald)' : 'var(--clay)'
                    }}
                  >
                    {editActive ? 'Active' : 'Paused'}
                  </button>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                  style={{ background: 'var(--emerald)' }}
                >
                  Save Customer Changes ✓
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Add Single Customer Modal */}
      {modalMode === 'add' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setModalMode('none')}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-lg font-bold">Add New Customer</h3>
              <button
                onClick={() => setModalMode('none')}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-3">
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer Name (e.g. Ramesh Goud)"
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="WhatsApp Phone (10 digits)"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <input
                  value={lane}
                  onChange={(e) => setLane(e.target.value)}
                  placeholder="Street / Lane"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={shedId}
                  onChange={(e) => setShedId(e.target.value as ShedId)}
                  className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="shed1">{data.settings.sheds.shed1.name}</option>
                  <option value="shed2">{data.settings.sheds.shed2.name}</option>
                </select>
                <select
                  value={milkType}
                  onChange={(e) => setMilkType(e.target.value as MilkType)}
                  className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="buffalo">Buffalo Milk (₹{data.settings.rates.buffalo}/L)</option>
                  <option value="cow">Cow Milk (₹{data.settings.rates.cow}/L)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="ms-card p-2.5">
                  <div className="text-[11px] font-semibold text-[var(--ink-soft)]">Morning Reg (L)</div>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={morningReg}
                    onChange={(e) => setMorningReg(e.target.value)}
                    className="w-full font-serif-display text-lg font-bold bg-transparent outline-none tabular"
                  />
                </label>
                <label className="ms-card p-2.5">
                  <div className="text-[11px] font-semibold text-[var(--ink-soft)]">Evening Reg (L)</div>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={eveningReg}
                    onChange={(e) => setEveningReg(e.target.value)}
                    className="w-full font-serif-display text-lg font-bold bg-transparent outline-none tabular"
                  />
                </label>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                Save Customer ✓
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Shared Google Sheets Paste Importer for Customers */}
      <PasteImportSheet
        open={modalMode === 'import'}
        kind="customers"
        defaultShedId={shedFilter === 'shed2' ? 'shed2' : 'shed1'}
        shedNames={{
          shed1: data.settings.sheds.shed1.name,
          shed2: data.settings.sheds.shed2.name
        }}
        onClose={() => setModalMode('none')}
        onImportCustomers={onUpsertCustomersBatch}
      />
    </div>
  );
};
