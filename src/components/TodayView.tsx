import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Calendar,
  Camera,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Mic,
  Plus
} from 'lucide-react';
import type { FarmData, SessionType } from '../types';
import {
  formatDateShort,
  formatINR,
  getBalanceSummary,
  getHomeHerdAlerts,
  getSessionMilkYield,
  getSessionStats
} from '../utils/farmMath';

interface TodayViewProps {
  data: FarmData;
  activeDate: string;
  setActiveDate: (d: string) => void;
  activeSession: SessionType;
  onNavigateTab: (tab: 'deliveries' | 'herd' | 'money', subTab?: string) => void;
  onOpenAI: (mode: 'voice' | 'text' | 'camera') => void;
  onOpenYieldLog: () => void;
  onOpenSheetSync: (method?: 'link' | 'paste' | 'photo') => void;
  onOpenDemos?: () => void;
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
  onOpenSheetSync,
  onOpenDemos,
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
  const herdAlerts = getHomeHerdAlerts(data, activeDate);
  const savedCount = (data.savedSheets || []).length;
  const isAlreadyClosed = Boolean(data.closedSessions[activeDate]?.[activeSession]);

  const sessTitle = activeSession === 'morning' ? 'Morning' : 'Evening';
  const nextSessLabel = activeSession === 'morning' ? 'Evening Session' : 'Tomorrow Morning';

  const pctNum = yld.total > 0 ? Math.min(100, Math.round((stats.delivered / yld.total) * 100)) : 0;
  const R = 44;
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
    <div className="space-y-4 anim-in">
      {/* 60-Second Self-Explanatory First-Time Setup Card (Only when farm has 0 customers) */}
      {data.customers.length === 0 && (
        <section className="s-card p-5 space-y-3.5">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--emerald)]">
              Quick Setup · Step 1 of 1
            </div>
            <h2 className="font-serif-display text-[20px] font-semibold text-[var(--ink)] leading-snug">
              Bring your customer list in 60 seconds
            </h2>
            <p className="text-[13px] text-[var(--ink-soft)] leading-relaxed">
              No need to type 75 homes manually — connect a Google Sheet or snap a photo of your milk notebook.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenSheetSync('link')}
              className="h-11 px-3 rounded-[12px] text-[13px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--emerald)' }}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Google Sheet
            </button>
            <button
              type="button"
              onClick={() => onOpenSheetSync('photo')}
              className="h-11 px-3 rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
            >
              <Camera className="w-4 h-4 text-[var(--ink-soft)]" />
              Notebook Photo
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onNavigateTab('deliveries')}
              className="text-[12.5px] font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)] press"
            >
              Or add manually →
            </button>
            {onOpenDemos && (
              <button
                type="button"
                onClick={onOpenDemos}
                className="text-[12.5px] font-semibold text-[var(--emerald)] press"
              >
                Watch 20s Guide →
              </button>
            )}
          </div>
        </section>
      )}

      {/* L2 DARK FOREST-ESPRESSO HERO CARD (One Hero Per Screen) */}
      <section className="s-hero p-5 space-y-4">
        {/* Top Row: Session Date + Log Yield Pill */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#FFFDF9]/60">
              {sessTitle} Ledger
            </div>
            <label className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#FFFDF9] cursor-pointer mt-0.5">
              <span>{formatDateShort(activeDate)}</span>
              <Calendar className="w-3.5 h-3.5 text-[#E5A32B]" />
              <input
                type="date"
                value={activeDate}
                onChange={(e) => e.target.value && setActiveDate(e.target.value)}
                className="sr-only"
              />
            </label>
          </div>

          <button
            data-tour="today-log-yield"
            onClick={onOpenYieldLog}
            className="h-9 px-3.5 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 press"
            style={{
              background: 'rgba(229, 163, 43, 0.18)',
              color: '#F8CB6A',
              border: '1px solid rgba(229, 163, 43, 0.38)'
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Log Yield
          </button>
        </div>

        {/* Center Metrics: Gold Ring + Delivered Liters */}
        <div className="flex items-center gap-5">
          <div className="relative w-[104px] h-[104px] shrink-0 flex items-center justify-center">
            <svg width="104" height="104" viewBox="0 0 104 104" className="-rotate-90">
              <circle cx="52" cy="52" r={R} fill="none" stroke="rgba(255,253,249,0.12)" strokeWidth="8" />
              <circle
                cx="52"
                cy="52"
                r={R}
                fill="none"
                stroke="#E5A32B"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={C.toFixed(1)}
                strokeDashoffset={(C * (1 - pctNum / 100)).toFixed(1)}
                style={{ transition: 'stroke-dashoffset 600ms var(--spring)' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-serif-display text-[22px] font-semibold tabular leading-none text-[#FFFDF9]">
                {pctNum}%
              </span>
              <span className="text-[11px] font-medium text-[#FFFDF9]/55 mt-0.5">sent</span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <div className="font-serif-display text-[32px] font-semibold leading-none tabular text-[#FFFDF9]">
                {stats.delivered.toFixed(1)}
                <span className="text-[16px] font-normal text-[#FFFDF9]/65 ml-1">L</span>
              </div>
              <div className="text-[12px] text-[#FFFDF9]/65 tabular mt-1">
                of {yld.total} L farm yield collected
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-white/12 pt-1">
              <div className="pr-3">
                <div className="text-[11px] uppercase tracking-[0.05em] text-[#FFFDF9]/55">Buffalo</div>
                <div className="font-serif-display text-[17px] font-semibold tabular text-[#FFFDF9]">
                  {stats.buffaloL}L <span className="text-[11px] font-sans font-normal text-[#FFFDF9]/50">/ {yld.buffalo}</span>
                </div>
              </div>
              <div className="pl-3">
                <div className="text-[11px] uppercase tracking-[0.05em] text-[#FFFDF9]/55">Cow</div>
                <div className="font-serif-display text-[17px] font-semibold tabular text-[#FFFDF9]">
                  {stats.cowL}L <span className="text-[11px] font-sans font-normal text-[#FFFDF9]/50">/ {yld.cow}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Hero Footer Strip: Today's Balance -> Jumps to Money */}
        <button
          onClick={() => onNavigateTab('money', 'balance')}
          className="w-full h-11 px-3.5 rounded-[12px] flex items-center justify-between gap-2 press"
          style={{
            background: 'rgba(255, 253, 249, 0.08)',
            border: '1px solid rgba(255, 253, 249, 0.1)'
          }}
        >
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FFFDF9]/70">
            Today&apos;s Balance
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className="font-serif-display text-[18px] font-semibold tabular"
              style={{ color: balance.net >= 0 ? '#7CE0AD' : '#F8A999' }}
            >
              {balance.net >= 0 ? `+${formatINR(balance.net)}` : formatINR(balance.net)}
            </span>
            <ChevronRight className="w-4 h-4 text-[#FFFDF9]/55" />
          </div>
        </button>
      </section>

      {/* ONE UNIFIED L1 PORCELAIN STAT STRIP (3 Hairline-Divided Cells) */}
      <section className="s-card grid grid-cols-3 divide-x divide-[var(--hairline)]">
        <button
          onClick={() => onNavigateTab('money', 'balance')}
          className="py-3.5 px-2.5 text-center press"
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
            Sales
          </div>
          <div className="font-serif-display text-[20px] font-semibold tabular text-[var(--emerald)] mt-1">
            {formatINR(stats.revenue)}
          </div>
          <div className="text-[12px] text-[var(--ink-soft)] mt-0.5">{sessTitle}</div>
        </button>

        <button
          onClick={() => onNavigateTab('deliveries')}
          className="py-3.5 px-2.5 text-center press"
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
            Homes
          </div>
          <div className="font-serif-display text-[20px] font-semibold tabular text-[var(--ink)] mt-1">
            {stats.activeHomes}
            <span className="text-[13px] font-sans font-normal text-[var(--ink-faint)]">
              /{stats.totalAssignedHomes}
            </span>
          </div>
          <div
            className="text-[12px] font-medium mt-0.5"
            style={{ color: stats.offCount ? 'var(--clay)' : 'var(--emerald)' }}
          >
            {stats.offCount} off
          </div>
        </button>

        <button
          onClick={() => onNavigateTab('money', 'sheets')}
          className="py-3.5 px-2.5 text-center press"
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
            Sheets
          </div>
          <div className="font-serif-display text-[20px] font-semibold tabular text-[var(--ink)] mt-1">
            {savedCount}
          </div>
          <div className="text-[12px] text-[var(--ink-soft)] mt-0.5">Saved</div>
        </button>
      </section>

      {/* Unified Home Herd & Calving Alerts Card (Deworming, Vac, 60d PD, 7m Dry-Off & 10d Delivery!) */}
      {herdAlerts.length > 0 && (
        <section className="s-card overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-[var(--hairline)]">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[#FFFDF9]"
                style={{
                  background: herdAlerts.some((a) => a.tone === 'clay') ? 'var(--clay)' : 'var(--gold-deep)'
                }}
              >
                <BellRing className="w-3.5 h-3.5" />
              </span>
              <span className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                Herd &amp; Calving Alerts
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-bold tabular"
                style={{
                  background: herdAlerts.some((a) => a.tone === 'clay') ? 'var(--clay-wash)' : 'var(--gold-wash)',
                  color: herdAlerts.some((a) => a.tone === 'clay') ? 'var(--clay)' : 'var(--gold-deep)'
                }}
              >
                {herdAlerts.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('herd', herdAlerts[0].targetSubTab)}
              className="text-[12px] font-semibold text-[var(--emerald)] shrink-0 press"
            >
              View all →
            </button>
          </div>

          <div className="divide-y divide-[var(--hairline)]">
            {herdAlerts.slice(0, 3).map((alert) => (
              <button
                key={alert.id}
                type="button"
                onClick={() => onNavigateTab('herd', alert.targetSubTab)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-[var(--canvas)]/60 press"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span
                    className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                    style={{
                      background: alert.tone === 'clay' ? 'var(--clay)' : 'var(--gold-deep)'
                    }}
                  />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--ink)] truncate">{alert.title}</div>
                    <div className="text-[11.5px] text-[var(--ink-soft)] truncate">{alert.subtitle}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                    style={{
                      background: alert.tone === 'clay' ? 'var(--clay-wash)' : 'var(--gold-wash)',
                      color: alert.tone === 'clay' ? 'var(--clay)' : 'var(--gold-deep)'
                    }}
                  >
                    {alert.badge}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-faint)]" />
                </div>
              </button>
            ))}
          </div>

          {herdAlerts.length > 3 && (
            <button
              type="button"
              onClick={() => onNavigateTab('herd', 'cattle')}
              className="w-full py-2 text-center text-[12px] font-semibold text-[var(--emerald)] border-t border-[var(--hairline)] press"
              style={{ background: 'var(--canvas)' }}
            >
              +{herdAlerts.length - 3} more reminder{herdAlerts.length - 3 > 1 ? 's' : ''} in Herd →
            </button>
          )}
        </section>
      )}

      {/* Expandable Delivery Changes (only when exceptions exist) */}
      {stats.exceptions.length > 0 && (
        <section className="s-card overflow-hidden">
          <button
            onClick={() => setExceptionsOpen((o) => !o)}
            className="w-full h-12 px-4 flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-[var(--clay)]" />
              <span className="text-[14px] font-semibold text-[var(--ink)]">
                Changes Today
              </span>
              <span
                className="text-[11px] font-bold px-2 py-0.5 rounded-full tabular"
                style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
              >
                {stats.exceptions.length}
              </span>
            </div>
            <ChevronDown
              className="w-4 h-4 text-[var(--ink-soft)] transition-transform duration-200"
              style={{ transform: exceptionsOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
            />
          </button>

          <div className="accordion-grid" data-open={exceptionsOpen}>
            <div className="accordion-inner">
              <div className="px-4 pb-3 pt-1 border-t border-[var(--hairline)] space-y-2">
                {stats.exceptions.map((ex) => (
                  <div
                    key={ex.customer.id}
                    className="flex items-center justify-between py-2 px-3 rounded-[12px]"
                    style={{ background: 'var(--canvas)' }}
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold truncate">{ex.customer.name}</div>
                      <div className="text-[12px] text-[var(--ink-soft)]">{ex.customer.lane}</div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{
                          background: ex.kind === 'off' ? 'var(--clay-wash)' : 'var(--gold-wash)',
                          color: ex.kind === 'off' ? 'var(--clay)' : 'var(--gold-deep)'
                        }}
                      >
                        {ex.label}
                      </span>
                      <button
                        onClick={() => onRestoreCustomer(ex.customer.id)}
                        className="text-[12px] font-semibold underline text-[var(--emerald)]"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Demoted 56px Tinted Row: Voice Assistant & Bill Scanner */}
      <button
        onClick={() => onOpenAI('voice')}
        className="w-full px-4 py-3 s-tint-gold flex items-center justify-between gap-3 text-left press"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-[#FFFDF9]"
            style={{ background: 'var(--gold)' }}
          >
            <Mic className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-[var(--ink)]">Voice Assistant &amp; Bill Scan</div>
            <div className="text-[12px] text-[var(--ink-soft)] truncate">
              Speak in Telugu/English or scan shop receipts
            </div>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 shrink-0 text-[var(--gold-deep)]" />
      </button>

      {/* Close & Save Session Section */}
      <section data-tour="today-close-session" className="pt-1 space-y-2.5">
        <div className="flex items-baseline justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
            {isAlreadyClosed ? `${sessTitle} Already Saved · Re-Save` : `Finish ${sessTitle}`}
          </span>
          <span className="text-[12px] text-[var(--ink-soft)]">
            {isAlreadyClosed ? 'Updates existing sheet' : `Saves sheet → ${nextSessLabel}`}
          </span>
        </div>

        <div
          ref={trackRef}
          className="relative h-[52px] rounded-full overflow-hidden select-none touch-none"
          style={{
            background: 'var(--porcelain)',
            border: '1px solid var(--hairline)',
            boxShadow: 'var(--shadow-xs)'
          }}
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
            className="absolute top-[4px] w-[42px] h-[42px] rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing z-10"
            style={{
              left: `${4 + slidePx}px`,
              background: 'var(--emerald)',
              color: '#FFFDF9',
              boxShadow: '0 2px 8px rgba(31,122,82,0.3)',
              transition: dragState.current.active ? 'none' : 'left 240ms var(--spring)'
            }}
          >
            <ChevronRight className="w-5 h-5" strokeWidth={2.4} />
          </div>
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-[14px] font-semibold pl-8 text-[var(--ink-soft)]">
              Slide to Close {sessTitle}
            </span>
          </div>
        </div>

        <button
          onClick={onCloseSession}
          className="w-full h-11 rounded-[12px] text-[14px] font-semibold press"
          style={{
            background: 'var(--canvas-deep)',
            color: 'var(--ink)'
          }}
        >
          Quick Close {sessTitle}
        </button>
      </section>
    </div>
  );
};
