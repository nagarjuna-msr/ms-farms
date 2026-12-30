import React, { useMemo, useState } from 'react';
import { Check, ListPlus, Plus, Search, X } from 'lucide-react';
import type { Customer, FarmData, MilkType, SessionType, ShedFilter, ShedId } from '../types';
import { getEffectiveDelivery, getSessionStats, getShedName } from '../utils/farmMath';

interface DeliveriesViewProps {
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  shedFilter: ShedFilter;
  onAdjustQty: (customerId: string, delta: number) => void;
  onToggleOff: (customerId: string) => void;
  onAddCustomer: (c: Omit<Customer, 'id' | 'active'>) => void;
  onBulkAddCustomers: (lines: string, shedId: ShedId) => void;
}

export const DeliveriesView: React.FC<DeliveriesViewProps> = ({
  data,
  activeDate,
  activeSession,
  shedFilter,
  onAdjustQty,
  onToggleOff,
  onAddCustomer,
  onBulkAddCustomers
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'buffalo' | 'cow' | 'exceptions'>('all');
  const [modalMode, setModalMode] = useState<'none' | 'add' | 'bulk'>('none');

  // Add customer form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [lane, setLane] = useState('');
  const [shedId, setShedId] = useState<ShedId>(shedFilter === 'shed2' ? 'shed2' : 'shed1');
  const [milkType, setMilkType] = useState<MilkType>('buffalo');
  const [morningReg, setMorningReg] = useState('1.0');
  const [eveningReg, setEveningReg] = useState('0.5');

  // Bulk paste state
  const [bulkText, setBulkText] = useState('');
  const [bulkShed, setBulkShed] = useState<ShedId>(shedFilter === 'shed2' ? 'shed2' : 'shed1');

  const stats = useMemo(
    () => getSessionStats(data, activeDate, activeSession, shedFilter),
    [data, activeDate, activeSession, shedFilter]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.customers.filter((c) => {
      if (!c.active) return false;
      if (shedFilter !== 'all' && c.shedId !== shedFilter) return false;
      const eff = getEffectiveDelivery(data, activeDate, activeSession, c);
      if (filter === 'buffalo' && c.milkType !== 'buffalo') return false;
      if (filter === 'cow' && c.milkType !== 'cow') return false;
      if (filter === 'exceptions' && !eff.isChanged) return false;
      if (q && !(c.name.toLowerCase().includes(q) || c.lane.toLowerCase().includes(q) || c.phone.includes(q))) {
        return false;
      }
      return true;
    });
  }, [data, activeDate, activeSession, shedFilter, search, filter]);

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddCustomer({
      name: name.trim(),
      phone: phone.trim(),
      lane: lane.trim() || 'Main Street',
      shedId,
      milkType,
      morningRegular: Math.max(0, parseFloat(morningReg) || 0),
      eveningRegular: Math.max(0, parseFloat(eveningReg) || 0)
    });
    setName('');
    setPhone('');
    setLane('');
    setModalMode('none');
  };

  const handleSaveBulk = () => {
    if (!bulkText.trim()) return;
    onBulkAddCustomers(bulkText, bulkShed);
    setBulkText('');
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
            {stats.totalAssignedHomes} set regular ({getShedName(data, shedFilter)}) · Tap Off or +/-
          </span>
        </div>
        <span className="text-xs font-bold tabular shrink-0 text-[var(--ink)]">{stats.delivered} L</span>
      </div>

      {/* Search + Add Buttons */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, lane, or phone..."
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
          onClick={() => {
            setBulkShed(shedFilter === 'shed2' ? 'shed2' : 'shed1');
            setModalMode('bulk');
          }}
          className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 transition-transform active:scale-95"
          style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink-soft)' }}
          title="Bulk Import Customers"
        >
          <ListPlus className="w-4 h-4" />
        </button>
      </div>

      {/* Segmented Filter */}
      <div className="ms-well grid grid-cols-4 p-1 rounded-[14px]">
        {(
          [
            { id: 'all', label: `All (${stats.totalAssignedHomes})` },
            { id: 'buffalo', label: 'Buffalo' },
            { id: 'cow', label: 'Cow' },
            { id: 'exceptions', label: `Exc (${stats.exceptions.length})` }
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className="py-1.5 px-1 rounded-[11px] text-xs font-semibold transition-all"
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
            <button
              onClick={() => setModalMode('add')}
              className="px-4 py-2 rounded-full text-xs font-bold"
              style={{ background: 'var(--gold)', color: 'var(--ink)' }}
            >
              + Add First Customer
            </button>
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
                  eff.off ? 'is-off' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: dotColor }} />
                    <span className="text-[13px] font-bold truncate strike-anim text-[var(--ink)]">{c.name}</span>
                    {!eff.off && eff.isChanged && (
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
                      {c.lane} · {c.milkType === 'buffalo' ? 'Buffalo' : 'Cow'} · Reg {eff.regular}L
                    </span>
                  </div>
                </div>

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
              </div>
            );
          })
        )}
      </div>

      {/* Add Customer / Bulk Add Modal */}
      {modalMode !== 'none' && (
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
              <h3 className="font-serif-display text-lg font-bold">
                {modalMode === 'add' ? 'Add New Customer' : 'Quick Bulk Add Customers'}
              </h3>
              <button
                onClick={() => setModalMode('none')}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalMode === 'add' ? (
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
            ) : (
              <div className="space-y-3">
                <div className="text-xs text-[var(--ink-soft)]">
                  Paste 1 customer per line: <code className="font-semibold text-[var(--ink)]">Name, B/C, MorningL, EveningL, Phone, Lane</code>
                </div>
                <select
                  value={bulkShed}
                  onChange={(e) => setBulkShed(e.target.value as ShedId)}
                  className="w-full px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="shed1">Assign to {data.settings.sheds.shed1.name}</option>
                  <option value="shed2">Assign to {data.settings.sheds.shed2.name}</option>
                </select>
                <textarea
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'Raju Garu, B, 1.0, 0.5, 9848011111, Gandhi Nagar\nSita Devi, C, 0.5, 0.5, 9848022222, Temple St'}
                  className="w-full p-3 rounded-2xl text-xs font-mono outline-none resize-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <button
                  onClick={handleSaveBulk}
                  className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                  style={{ background: 'var(--emerald)' }}
                >
                  Import Customers ✓
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
