import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Mic,
  Plus,
  Warehouse
} from 'lucide-react';
import type { FarmData, SessionType, ShedFilter, ShedId } from '../types';
import {
  formatDateShort,
  formatINR,
  getGroupedReminderBatches,
  getHerdVaccineSummary,
  getSessionStats,
  getShedName,
  getShedYieldForSession
} from '../utils/farmMath';

interface TodayViewProps {
  data: FarmData;
  activeDate: string;
  setActiveDate: (d: string) => void;
  activeSession: SessionType;
  shedFilter: ShedFilter;
  setShedFilter: (s: ShedFilter) => void;
  onNavigateTab: (tab: 'deliveries' | 'herd' | 'money', herdSubTab?: 'cattle' | 'reminders' | 'medicines') => void;
  onOpenAI: (mode: 'voice' | 'text' | 'camera') => void;
  onOpenYieldLog: (shedId: ShedId) => void;
  onRestoreCustomer: (customerId: string) => void;
  onToggleCloseSession: (close: boolean) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  data,
  activeDate,
  setActiveDate,
  activeSession,
  shedFilter,
  setShedFilter,
  onNavigateTab,
  onOpenAI,
  onOpenYieldLog,
  onRestoreCustomer,
  onToggleCloseSession
}) => {
  const [exceptionsOpen, setExceptionsOpen] = useState(false);
  const [slidePx, setSlidePx] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ active: boolean; startX: number; maxX: number }>({
    active: false,
    startX: 0,
    maxX: 200
  });

  const stats = getSessionStats(data, activeDate, activeSession, shedFilter);
  const farmCollected = getShedYieldForSession(data, activeDate, activeSession, shedFilter);
  const vacSummary = getHerdVaccineSummary(data, shedFilter);
  const urgentBatches = getGroupedReminderBatches(data, shedFilter).filter(
    (b) => b.status === 'overdue' || b.status === 'due'
  );
  const isClosed = data.closedSessions[activeDate]?.[activeSession] ?? false;

  const s1Yield = getShedYieldForSession(data, activeDate, activeSession, 'shed1');
  const s2Yield = getShedYieldForSession(data, activeDate, activeSession, 'shed2');
  const s1Stats = getSessionStats(data, activeDate, activeSession, 'shed1');
  const s2Stats = getSessionStats(data, activeDate, activeSession, 'shed2');

  const sessTitle = activeSession === 'morning' ? 'Morning' : 'Evening';
  const outerColor = activeSession === 'morning' ? '#E5A32B' : '#4A4458';

  const targetCapacity =
    shedFilter === 'shed1'
      ? activeSession === 'morning' ? 40 : 30
      : shedFilter === 'shed2'
        ? activeSession === 'morning' ? 32 : 24
        : activeSession === 'morning' ? 68 : 50;

  const pctDelivered = stats.scheduled > 0 ? Math.min(1, stats.delivered / stats.scheduled) : 0;
  const pctYield = Math.min(1, farmCollected / targetCapacity);

  const R1 = 84;
  const C1 = 2 * Math.PI * R1;
  const R2 = 67;
  const C2 = 2 * Math.PI * R2;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      maxX: Math.max(100, track.clientWidth - 52)
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    const dx = Math.max(0, Math.min(dragState.current.maxX, e.clientX - dragState.current.startX));
    setSlidePx(dx);
  };

  const onPointerUp = () => {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    if (slidePx >= dragState.current.maxX * 0.72) {
      onToggleCloseSession(true);
    }
    setSlidePx(0);
  };

  return (
    <div className="space-y-3.5 anim-in">
      {/* Hero Dual-Arc Yield Ring Card */}
      <section className="ms-card p-4 relative overflow-hidden">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
              {getShedName(data, shedFilter)} · {sessTitle} Ledger
            </div>
            <label className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-faint)] cursor-pointer mt-0.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>{formatDateShort(activeDate)}</span>
              <input
                type="date"
                value={activeDate}
                onChange={(e) => e.target.value && setActiveDate(e.target.value)}
                className="sr-only"
              />
            </label>
          </div>

          <button
            onClick={() => onOpenYieldLog(shedFilter === 'shed2' ? 'shed2' : 'shed1')}
            className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-transform active:scale-95"
            style={{
              background: 'var(--gold-wash)',
              color: 'var(--gold-deep)',
              border: '1px solid rgba(229,163,43,0.35)'
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Log Yield
          </button>
        </div>

        {/* SVG Dual-Arc Ring */}
        <div className="flex flex-col items-center py-1">
          <div className="relative w-[204px] h-[204px] flex items-center justify-center">
            <svg width="204" height="204" viewBox="0 0 204 204" className="-rotate-90">
              <circle cx="102" cy="102" r={R1} fill="none" stroke="#EFE7D7" strokeWidth="12" />
              <circle
                cx="102"
                cy="102"
                r={R1}
                fill="none"
                stroke={outerColor}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={C1.toFixed(1)}
                strokeDashoffset={(C1 * (1 - pctDelivered)).toFixed(1)}
                style={{ transition: 'stroke-dashoffset 600ms var(--spring)' }}
              />
              <circle cx="102" cy="102" r={R2} fill="none" stroke="#F3ECE0" strokeWidth="8" />
              <circle
                cx="102"
                cy="102"
                r={R2}
                fill="none"
                stroke="#1F7A52"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={C2.toFixed(1)}
                strokeDashoffset={(C2 * (1 - pctYield)).toFixed(1)}
                style={{ transition: 'stroke-dashoffset 600ms var(--spring)' }}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                Delivered
              </div>
              <div className="font-serif-display text-[36px] font-bold leading-none tabular mt-0.5 text-[var(--ink)]">
                {stats.delivered.toFixed(1)}
                <span className="text-lg font-normal ml-0.5 text-[var(--ink-soft)]">L</span>
              </div>
              <div className="text-xs font-semibold tabular mt-1 text-[var(--emerald)]">
                Farm Yield {farmCollected.toFixed(1)} L
              </div>
            </div>
          </div>

          {/* Buffalo vs Cow Split */}
          <div className="grid grid-cols-2 gap-2 w-full mt-2">
            <div
              className="rounded-2xl px-3 py-2 flex items-center justify-between"
              style={{ background: 'var(--buffalo-wash)' }}
            >
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--buffalo)' }} />
                <span className="text-xs font-semibold" style={{ color: 'var(--buffalo)' }}>
                  Buffalo
                </span>
              </div>
              <div className="text-right tabular">
                <span className="text-xs font-bold text-[var(--ink)]">{stats.buffaloL} L</span>
                <span className="text-[11px] ml-1 text-[var(--ink-soft)]">₹{data.settings.rates.buffalo}</span>
              </div>
            </div>
            <div
              className="rounded-2xl px-3 py-2 flex items-center justify-between"
              style={{ background: 'var(--cow-wash)' }}
            >
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--cow)' }} />
                <span className="text-xs font-semibold" style={{ color: 'var(--gold-deep)' }}>
                  Cow
                </span>
              </div>
              <div className="text-right tabular">
                <span className="text-xs font-bold text-[var(--ink)]">{stats.cowL} L</span>
                <span className="text-[11px] ml-1 text-[var(--ink-soft)]">₹{data.settings.rates.cow}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Two-Shed Live Comparison (MS Farms 1 vs MS Farms 2) */}
      <section className="grid grid-cols-2 gap-2.5">
        {(['shed1', 'shed2'] as ShedId[]).map((sid) => {
          const isS1 = sid === 'shed1';
          const y = isS1 ? s1Yield : s2Yield;
          const st = isS1 ? s1Stats : s2Stats;
          const active = shedFilter === sid;
          const accent = isS1 ? 'var(--shed1)' : 'var(--shed2)';
          const wash = isS1 ? 'var(--shed1-wash)' : 'var(--shed2-wash)';
          return (
            <div
              key={sid}
              onClick={() => setShedFilter(active ? 'all' : sid)}
              className="ms-card p-3.5 cursor-pointer transition-all active:scale-[0.98]"
              style={{
                borderColor: active ? accent : 'var(--hairline)',
                boxShadow: active ? `0 0 0 1.5px ${accent}, var(--shadow-card)` : undefined
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style={{ background: wash, color: accent }}
                >
                  <Warehouse className="w-3 h-3" />
                  {data.settings.sheds[sid].name}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenYieldLog(sid);
                  }}
                  className="text-[11px] font-bold underline"
                  style={{ color: accent }}
                >
                  Edit
                </button>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <div>
                  <div className="font-serif-display text-xl font-bold tabular text-[var(--ink)]">
                    {y.toFixed(1)} <span className="text-xs font-normal text-[var(--ink-soft)]">L yield</span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-soft)] tabular mt-0.5">
                    Delivered {st.delivered} L · {st.activeHomes} homes
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* 3 Porcelain Stat Cards */}
      <section className="grid grid-cols-3 gap-2.5">
        <button onClick={() => onNavigateTab('money')} className="ms-card p-3 text-left transition-transform active:scale-95">
          <div className="text-[11px] font-semibold text-[var(--ink-soft)]">{sessTitle} Sales</div>
          <div className="font-serif-display text-[19px] font-bold tabular mt-1 text-[var(--gold-deep)]">
            {formatINR(stats.revenue)}
          </div>
          <div className="text-[11px] mt-0.5 text-[var(--emerald)]">Auto-calc</div>
        </button>

        <button onClick={() => onNavigateTab('deliveries')} className="ms-card p-3 text-left transition-transform active:scale-95">
          <div className="text-[11px] font-semibold text-[var(--ink-soft)]">Homes</div>
          <div className="font-serif-display text-[19px] font-bold tabular mt-1 text-[var(--ink)]">
            {stats.activeHomes}
            <span className="text-xs font-normal text-[var(--ink-faint)]">/{stats.totalAssignedHomes}</span>
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: stats.offCount ? 'var(--clay)' : 'var(--emerald)' }}>
            {stats.offCount} off today
          </div>
        </button>

        <button
          onClick={() => onNavigateTab('herd', 'reminders')}
          className="ms-card p-3 text-left transition-transform active:scale-95"
        >
          <div className="text-[11px] font-semibold text-[var(--ink-soft)]">Reminders</div>
          <div
            className="font-serif-display text-[19px] font-bold tabular mt-1"
            style={{ color: vacSummary.overdue ? 'var(--clay)' : 'var(--emerald)' }}
          >
            {vacSummary.alertTotal}
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: vacSummary.overdue ? 'var(--clay)' : 'var(--ink-soft)' }}>
            {vacSummary.overdue} overdue
          </div>
        </button>
      </section>

      {/* Compact Upcoming Health Reminders Strip (auto-hidden when nothing due within 7 days) */}
      {urgentBatches.length > 0 && (
        <button
          onClick={() => onNavigateTab('herd', 'reminders')}
          className="w-full ms-card p-3 text-left flex items-center justify-between gap-2.5 transition-transform active:scale-[0.99]"
          style={{
            background: urgentBatches.some((b) => b.status === 'overdue') ? 'var(--clay-wash)' : 'var(--gold-wash)',
            borderColor: urgentBatches.some((b) => b.status === 'overdue')
              ? 'rgba(192,73,47,0.28)'
              : 'rgba(229,163,43,0.35)'
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
              style={{
                background: urgentBatches.some((b) => b.status === 'overdue') ? 'var(--clay)' : 'var(--gold-deep)'
              }}
            >
              <BellRing className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div
                className="text-xs font-bold truncate"
                style={{
                  color: urgentBatches.some((b) => b.status === 'overdue') ? 'var(--clay)' : 'var(--gold-deep)'
                }}
              >
                {urgentBatches[0].protocol} · {urgentBatches[0].items.length} cattle ({formatDateShort(urgentBatches[0].dueDate)})
              </div>
              <div className="text-[11px] text-[var(--ink-soft)] truncate">
                {urgentBatches.length > 1
                  ? `+${urgentBatches.length - 1} more schedule due soon · Tap to review`
                  : 'Tap to mark done & auto-schedule next cycle'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 shrink-0 text-[var(--ink-soft)]" />
        </button>
      )}

      {/* Expandable Exceptions Card */}
      <section className="ms-card overflow-hidden">
        <button
          onClick={() => setExceptionsOpen((o) => !o)}
          className="w-full px-4 py-3 flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-7 h-7 rounded-xl flex items-center justify-center"
              style={{
                background: stats.exceptions.length ? 'var(--clay-wash)' : 'var(--emerald-wash)',
                color: stats.exceptions.length ? 'var(--clay)' : 'var(--emerald)'
              }}
            >
              <AlertCircle className="w-4 h-4" />
            </span>
            <div>
              <div className="text-xs font-bold text-[var(--ink)]">
                Exceptions Today · {stats.exceptions.length}
              </div>
              <div className="text-[11px] text-[var(--ink-soft)]">All other homes auto-marked regular</div>
            </div>
          </div>
          <ChevronDown
            className="w-4 h-4 text-[var(--ink-soft)] transition-transform duration-200"
            style={{ transform: exceptionsOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
          />
        </button>

        {exceptionsOpen && (
          <div className="px-4 pb-3 pt-1 border-t border-[var(--hairline)] space-y-2">
            {stats.exceptions.length === 0 ? (
              <div className="text-xs py-2 text-[var(--ink-soft)]">
                No exceptions for this session — every customer is on regular delivery.
              </div>
            ) : (
              stats.exceptions.map((ex) => (
                <div
                  key={ex.customer.id}
                  className="flex items-center justify-between py-1.5 px-2.5 rounded-xl"
                  style={{ background: 'var(--canvas)' }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{ex.customer.name}</div>
                    <div className="text-[11px] text-[var(--ink-soft)]">
                      {getShedName(data, ex.customer.shedId)} · {ex.customer.lane}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                      style={{
                        background: ex.kind === 'off' ? 'var(--clay-wash)' : 'var(--gold-wash)',
                        color: ex.kind === 'off' ? 'var(--clay)' : 'var(--gold-deep)'
                      }}
                    >
                      {ex.label}
                    </span>
                    <button
                      onClick={() => onRestoreCustomer(ex.customer.id)}
                      className="text-[11px] font-bold underline text-[var(--emerald)]"
                    >
                      Restore
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Quick Telugu AI Prompt Card */}
      <button
        onClick={() => onOpenAI('voice')}
        className="w-full ms-card p-3.5 flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.98]"
        style={{
          background: 'linear-gradient(135deg, #FFFDF9 0%, #FDF2DC 100%)',
          borderColor: 'rgba(229,163,43,0.42)'
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
            style={{ background: 'var(--gold)', boxShadow: '0 4px 12px rgba(229,163,43,0.35)' }}
          >
            <Mic className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--ink)]">Speak in Telugu or Scan a Bill</div>
            <div className="text-xs font-telugu truncate text-[var(--gold-deep)]">
              "షెడ్ 1 పాలు 38L, రవి ఆఫ్, దాణా 2500..."
            </div>
          </div>
        </div>
        <span
          className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
          style={{
            background: 'var(--porcelain)',
            color: 'var(--gold-deep)',
            border: '1px solid rgba(229,163,43,0.35)'
          }}
        >
          AI Assist
        </span>
      </button>

      {/* Slide-to-Confirm Session Close */}
      <section className="pt-0.5">
        {isClosed ? (
          <div
            className="rounded-full px-4 py-3.5 flex items-center justify-between text-[#FFFDF9]"
            style={{ background: 'var(--emerald)', boxShadow: '0 6px 18px rgba(31,122,82,0.28)' }}
          >
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4" strokeWidth={2.6} />
              <span className="text-xs font-bold">
                {sessTitle} Session Closed · {stats.delivered} L Saved
              </span>
            </div>
            <button
              onClick={() => onToggleCloseSession(false)}
              className="text-xs font-bold underline opacity-90"
            >
              Reopen
            </button>
          </div>
        ) : (
          <div
            ref={trackRef}
            className="relative h-[54px] rounded-full overflow-hidden select-none touch-none"
            style={{ background: 'var(--canvas-deep)', border: '1px solid var(--hairline)' }}
          >
            <div
              className="absolute inset-y-0 left-0 rounded-full"
              style={{
                width: `${52 + slidePx}px`,
                background: 'linear-gradient(90deg, #1F7A52 0%, #279162 100%)',
                transition: dragState.current.active ? 'none' : 'width 240ms var(--spring)'
              }}
            />
            <div
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="absolute top-[4px] w-[44px] h-[44px] rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing z-10"
              style={{
                left: `${4 + slidePx}px`,
                background: 'var(--porcelain)',
                color: 'var(--emerald)',
                boxShadow: '0 2px 8px rgba(30,42,33,0.22)',
                transition: dragState.current.active ? 'none' : 'left 240ms var(--spring)'
              }}
            >
              <ChevronRight className="w-5 h-5" strokeWidth={2.4} />
            </div>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="text-xs font-bold tracking-wide pl-8 text-[var(--ink-soft)]">
                Slide to Close {sessTitle} Session →
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
