import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Calendar,
  ChevronDown,
  ChevronRight,
  Mic,
  Plus,
  Wallet
} from 'lucide-react';
import type { FarmData, SessionType } from '../types';
import {
  formatDateShort,
  formatINR,
  getBalanceSummary,
  getGroupedReminderBatches,
  getSessionMilkYield,
  getSessionStats
} from '../utils/farmMath';

interface TodayViewProps {
  data: FarmData;
  activeDate: string;
  setActiveDate: (d: string) => void;
  activeSession: SessionType;
  onNavigateTab: (
    tab: 'deliveries' | 'herd' | 'money',
    subTab?: string
  ) => void;
  onOpenAI: (mode: 'voice' | 'text' | 'camera') => void;
  onOpenYieldLog: () => void;
  onRestoreCustomer: (customerId: string) => void;
  onCloseSession: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  data,
  activeDate,
  setActiveDate,
  activeSession,
  onNavigateTab,
  onOpenAI,
  onOpenYieldLog,
  onRestoreCustomer,
  onCloseSession
}) => {
  const [exceptionsOpen, setExceptionsOpen] = useState(false);
  const [slidePx, setSlidePx] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ active: boolean; startX: number; maxX: number }>({
    active: false,
    startX: 0,
    maxX: 200
  });

  const stats = getSessionStats(data, activeDate, activeSession, 'all');
  const yld = getSessionMilkYield(data, activeDate, activeSession);
  const balance = getBalanceSummary(data, activeDate, activeDate, activeSession);
  const urgentBatches = getGroupedReminderBatches(data, 'all').filter(
    (b) => b.status === 'overdue' || b.status === 'due'
  );
  const overdueBatches = urgentBatches.filter((b) => b.status === 'overdue');
  const savedCount = (data.savedSheets || []).length;

  const sessTitle = activeSession === 'morning' ? 'Morning' : 'Evening';
  const nextSessLabel = activeSession === 'morning' ? 'Evening Session' : 'Tomorrow Morning';

  const pctDelivered = yld.total > 0 ? Math.min(1, stats.delivered / yld.total) : 0;
  const R = 54;
  const C = 2 * Math.PI * R;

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
      onCloseSession();
    }
    setSlidePx(0);
  };

  return (
    <div className="space-y-3 anim-in">
      {/* Compact 1-Glance Milk Hero Card (Left Ring + Right Buffalo/Cow Split) */}
      <section className="ms-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold"
              style={{
                background: activeSession === 'morning' ? 'var(--gold-wash)' : 'var(--buffalo-wash)',
                color: activeSession === 'morning' ? 'var(--gold-deep)' : 'var(--buffalo)'
              }}
            >
              {sessTitle} Session
            </span>
            <label className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)] cursor-pointer mt-1">
              <span>{formatDateShort(activeDate)}</span>
              <Calendar className="w-3.5 h-3.5 text-[var(--ink-faint)]" />
              <input
                type="date"
                value={activeDate}
                onChange={(e) => e.target.value && setActiveDate(e.target.value)}
                className="sr-only"
              />
            </label>
          </div>

          <button
            onClick={onOpenYieldLog}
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

        <div className="flex items-center gap-3.5">
          {/* Compact SVG Progress Ring */}
          <div className="relative w-[124px] h-[124px] shrink-0 flex items-center justify-center">
            <svg width="124" height="124" viewBox="0 0 128 128" className="-rotate-90">
              <circle cx="64" cy="64" r={R} fill="none" stroke="#EFE7D7" strokeWidth="11" />
              <circle
                cx="64"
                cy="64"
                r={R}
                fill="none"
                stroke="#1F7A52"
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={C.toFixed(1)}
                strokeDashoffset={(C * (1 - pctDelivered)).toFixed(1)}
                style={{ transition: 'stroke-dashoffset 500ms var(--spring)' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--ink-faint)]">
                Delivered
              </span>
              <span className="font-serif-display text-[22px] font-bold leading-none tabular mt-0.5 text-[var(--ink)]">
                {stats.delivered.toFixed(1)}L
              </span>
              <span className="text-[10px] font-semibold tabular mt-0.5 text-[var(--ink-soft)]">
                of {yld.total}L
              </span>
            </div>
          </div>

          {/* Right: Buffalo & Cow Split */}
          <div className="flex-1 space-y-2 min-w-0">
            <div
              className="rounded-2xl px-3 py-2.5"
              style={{ background: 'var(--buffalo-wash)', border: '1px solid rgba(74,68,88,0.14)' }}
            >
              <div className="flex items-center justify-between text-xs font-bold tabular">
                <span style={{ color: 'var(--buffalo)' }}>Buffalo (₹{data.settings.rates.buffalo}/L)</span>
                <span className="text-[var(--ink)]">{stats.buffaloL} L</span>
              </div>
              <div className="text-[10.5px] text-[var(--ink-soft)] tabular mt-0.5">
                Yield: {yld.buffalo} L
              </div>
            </div>

            <div
              className="rounded-2xl px-3 py-2.5"
              style={{ background: 'var(--cow-wash)', border: '1px solid rgba(229,163,43,0.22)' }}
            >
              <div className="flex items-center justify-between text-xs font-bold tabular">
                <span style={{ color: 'var(--gold-deep)' }}>Cow (₹{data.settings.rates.cow}/L)</span>
                <span className="text-[var(--ink)]">{stats.cowL} L</span>
              </div>
              <div className="text-[10.5px] text-[var(--ink-soft)] tabular mt-0.5">
                Yield: {yld.cow} L
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Compact Stat Cards: Sales | Homes | Saved Sheets */}
      <section className="grid grid-cols-3 gap-2">
        <button
          onClick={() => onNavigateTab('money', 'balance')}
          className="ms-card p-3 text-left transition-transform active:scale-95"
        >
          <div className="text-[10px] font-bold uppercase text-[var(--ink-faint)]">{sessTitle} Sales</div>
          <div className="font-serif-display text-[18px] font-bold tabular mt-0.5 text-[var(--emerald)]">
            {formatINR(stats.revenue)}
          </div>
          <div className="text-[10px] text-[var(--ink-soft)]">Auto-calc</div>
        </button>

        <button
          onClick={() => onNavigateTab('deliveries')}
          className="ms-card p-3 text-left transition-transform active:scale-95"
        >
          <div className="text-[10px] font-bold uppercase text-[var(--ink-faint)]">Homes</div>
          <div className="font-serif-display text-[18px] font-bold tabular mt-0.5 text-[var(--ink)]">
            {stats.activeHomes}
            <span className="text-xs font-normal text-[var(--ink-faint)]">/{stats.totalAssignedHomes}</span>
          </div>
          <div
            className="text-[10px] font-semibold"
            style={{ color: stats.offCount ? 'var(--clay)' : 'var(--emerald)' }}
          >
            {stats.offCount} off
          </div>
        </button>

        <button
          onClick={() => onNavigateTab('money', 'sheets')}
          className="ms-card p-3 text-left transition-transform active:scale-95"
        >
          <div className="text-[10px] font-bold uppercase text-[var(--ink-faint)]">Sheets</div>
          <div className="font-serif-display text-[18px] font-bold tabular mt-0.5 text-[var(--ink)]">
            {savedCount}
          </div>
          <div className="text-[10px] font-semibold text-[var(--gold-deep)]">Saved</div>
        </button>
      </section>

      {/* Compact Deworming / Health Reminder Alert Banner */}
      {urgentBatches.length > 0 && (
        <button
          onClick={() => onNavigateTab('herd', 'cattle')}
          className="w-full ms-card p-3 text-left flex items-center justify-between gap-2.5 transition-transform active:scale-[0.99]"
          style={{
            background: overdueBatches.length > 0 ? 'var(--clay-wash)' : 'var(--gold-wash)',
            borderColor: overdueBatches.length > 0 ? 'rgba(192,73,47,0.3)' : 'rgba(229,163,43,0.35)'
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
              style={{
                background: overdueBatches.length > 0 ? 'var(--clay)' : 'var(--gold-deep)'
              }}
            >
              <BellRing className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div
                className="text-xs font-bold truncate"
                style={{ color: overdueBatches.length > 0 ? 'var(--clay)' : 'var(--gold-deep)' }}
              >
                {overdueBatches.length > 0
                  ? `${overdueBatches.reduce((s, b) => s + b.items.length, 0)} Health Reminders Overdue`
                  : `${urgentBatches[0].protocol} Due Soon (${urgentBatches[0].items.length} cattle)`}
              </div>
              <div className="text-[11px] text-[var(--ink-soft)] truncate">
                Tap to view, reschedule, or mark done
              </div>
            </div>
          </div>
          <span
            className="px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0 text-[#FFFDF9]"
            style={{ background: overdueBatches.length > 0 ? 'var(--clay)' : 'var(--gold-deep)' }}
          >
            View
          </span>
        </button>
      )}

      {/* Today's Balance Card (Income - Expenses) */}
      <button
        onClick={() => onNavigateTab('money', 'balance')}
        className="w-full ms-card p-3.5 text-left space-y-2.5 transition-transform active:scale-[0.99]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
              style={{ background: 'var(--ink)' }}
            >
              <Wallet className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--ink)]">Today&apos;s Balance</div>
              <div className="text-[11px] text-[var(--ink-soft)] truncate">
                Tap to log Feed, Medicine, Labour or Extra Income
              </div>
            </div>
          </div>
          <span
            className="font-serif-display text-base font-bold tabular shrink-0"
            style={{ color: balance.net >= 0 ? 'var(--emerald)' : 'var(--clay)' }}
          >
            {balance.net >= 0 ? `+${formatINR(balance.net)}` : formatINR(balance.net)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] font-bold tabular">
          <div
            className="px-2.5 py-1.5 rounded-xl flex items-center justify-between"
            style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
          >
            <span>Income</span>
            <span>{formatINR(balance.totalIncome)}</span>
          </div>
          <div
            className="px-2.5 py-1.5 rounded-xl flex items-center justify-between"
            style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
          >
            <span>Expenses</span>
            <span>{formatINR(balance.totalExpense)}</span>
          </div>
        </div>
      </button>

      {/* Expandable Exceptions Today (only shown when relevant, compact) */}
      {stats.exceptions.length > 0 && (
        <section className="ms-card overflow-hidden">
          <button
            onClick={() => setExceptionsOpen((o) => !o)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[var(--clay)]" />
              <span className="text-xs font-bold text-[var(--ink)]">
                Delivery Changes Today · {stats.exceptions.length}
              </span>
            </div>
            <ChevronDown
              className="w-4 h-4 text-[var(--ink-soft)] transition-transform duration-200"
              style={{ transform: exceptionsOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
            />
          </button>

          {exceptionsOpen && (
            <div className="px-3.5 pb-3 pt-1 border-t border-[var(--hairline)] space-y-1.5">
              {stats.exceptions.map((ex) => (
                <div
                  key={ex.customer.id}
                  className="flex items-center justify-between py-1.5 px-2.5 rounded-xl"
                  style={{ background: 'var(--canvas)' }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{ex.customer.name}</div>
                    <div className="text-[10.5px] text-[var(--ink-soft)]">{ex.customer.lane}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10.5px] font-bold"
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
                      Reset
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Compact AI Voice / Bill Scan Trigger */}
      <button
        onClick={() => onOpenAI('voice')}
        className="w-full ms-card p-3 flex items-center justify-between gap-2.5 text-left transition-transform active:scale-[0.99]"
        style={{
          background: 'linear-gradient(135deg, #FFFDF9 0%, #FDF2DC 100%)',
          borderColor: 'rgba(229,163,43,0.4)'
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
            style={{ background: 'var(--gold)' }}
          >
            <Mic className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--ink)]">Voice Assistant &amp; Bill Scanner</div>
            <div className="text-[11px] text-[var(--ink-soft)] truncate">
              Speak in Telugu/English or scan any shop bill
            </div>
          </div>
        </div>
        <span
          className="px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0"
          style={{
            background: 'var(--porcelain)',
            color: 'var(--gold-deep)',
            border: '1px solid rgba(229,163,43,0.35)'
          }}
        >
          Open AI
        </span>
      </button>

      {/* Close & Save Session Sheet (Slide + Quick Close) */}
      <section className="ms-card p-3.5 space-y-2.5">
        <div>
          <div className="text-xs font-bold text-[var(--ink)]">Close &amp; Save {sessTitle} Session</div>
          <div className="text-[11px] text-[var(--ink-soft)]">
            Saves a permanent session sheet and moves to <strong>{nextSessLabel}</strong>.
          </div>
        </div>

        <div
          ref={trackRef}
          className="relative h-[50px] rounded-full overflow-hidden select-none touch-none"
          style={{ background: 'var(--canvas-deep)', border: '1px solid var(--hairline)' }}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full"
            style={{
              width: `${48 + slidePx}px`,
              background: 'linear-gradient(90deg, #1F7A52 0%, #279162 100%)',
              transition: dragState.current.active ? 'none' : 'width 240ms var(--spring)'
            }}
          />
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute top-[4px] w-[40px] h-[40px] rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing z-10"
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
              Slide to Close {sessTitle} →
            </span>
          </div>
        </div>

        <button
          onClick={onCloseSession}
          className="w-full py-2 rounded-xl text-[11px] font-bold transition-transform active:scale-[0.99]"
          style={{
            background: 'var(--canvas)',
            border: '1px solid var(--hairline)',
            color: 'var(--ink-soft)'
          }}
        >
          Quick Close {sessTitle}
        </button>
      </section>
    </div>
  );
};
