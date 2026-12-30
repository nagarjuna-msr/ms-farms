import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { FarmData, SessionType, ShedId } from '../types';
import { getShedYieldForSession } from '../utils/farmMath';

interface YieldLogModalProps {
  open: boolean;
  initialShed: ShedId;
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  onClose: () => void;
  onSave: (shedId: ShedId, liters: number) => void;
}

export const YieldLogModal: React.FC<YieldLogModalProps> = ({
  open,
  initialShed,
  data,
  activeDate,
  activeSession,
  onClose,
  onSave
}) => {
  const [shed1Val, setShed1Val] = useState('35.5');
  const [shed2Val, setShed2Val] = useState('26.0');
  const [focusedShed, setFocusedShed] = useState<ShedId>(initialShed);

  useEffect(() => {
    if (open) {
      setFocusedShed(initialShed);
      setShed1Val(String(getShedYieldForSession(data, activeDate, activeSession, 'shed1')));
      setShed2Val(String(getShedYieldForSession(data, activeDate, activeSession, 'shed2')));
    }
  }, [open, initialShed, data, activeDate, activeSession]);

  if (!open) return null;

  const total = +((parseFloat(shed1Val) || 0) + (parseFloat(shed2Val) || 0)).toFixed(1);

  const handleSaveBoth = (e: React.FormEvent) => {
    e.preventDefault();
    const v1 = parseFloat(shed1Val);
    const v2 = parseFloat(shed2Val);
    const old1 = getShedYieldForSession(data, activeDate, activeSession, 'shed1');
    const old2 = getShedYieldForSession(data, activeDate, activeSession, 'shed2');
    if (!isNaN(v1) && v1 !== old1) onSave('shed1', v1);
    if (!isNaN(v2) && v2 !== old2) onSave('shed2', v2);
    if (v1 === old1 && v2 === old2) onSave(focusedShed, focusedShed === 'shed1' ? v1 : v2);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: 'rgba(30,42,33,0.45)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-4"
        style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif-display text-lg font-bold">
              Log {activeSession === 'morning' ? 'Morning' : 'Evening'} Milk Yield
            </h3>
            <div className="text-xs text-[var(--ink-soft)]">Enter milk collected separately for each shed</div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSaveBoth} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <label
              className="ms-card p-3 block"
              style={{
                borderColor: focusedShed === 'shed1' ? 'var(--shed1)' : 'var(--hairline)',
                background: 'var(--porcelain)'
              }}
            >
              <span
                className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ background: 'var(--shed1-wash)', color: 'var(--shed1)' }}
              >
                {data.settings.sheds.shed1.name}
              </span>
              <div className="flex items-baseline gap-1 mt-2">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  autoFocus={initialShed === 'shed1'}
                  onFocus={() => setFocusedShed('shed1')}
                  value={shed1Val}
                  onChange={(e) => setShed1Val(e.target.value)}
                  className="w-full font-serif-display text-2xl font-bold tabular bg-transparent outline-none"
                />
                <span className="text-xs font-bold text-[var(--ink-soft)]">L</span>
              </div>
            </label>

            <label
              className="ms-card p-3 block"
              style={{
                borderColor: focusedShed === 'shed2' ? 'var(--shed2)' : 'var(--hairline)',
                background: 'var(--porcelain)'
              }}
            >
              <span
                className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ background: 'var(--shed2-wash)', color: 'var(--shed2)' }}
              >
                {data.settings.sheds.shed2.name}
              </span>
              <div className="flex items-baseline gap-1 mt-2">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  autoFocus={initialShed === 'shed2'}
                  onFocus={() => setFocusedShed('shed2')}
                  value={shed2Val}
                  onChange={(e) => setShed2Val(e.target.value)}
                  className="w-full font-serif-display text-2xl font-bold tabular bg-transparent outline-none"
                />
                <span className="text-xs font-bold text-[var(--ink-soft)]">L</span>
              </div>
            </label>
          </div>

          <div
            className="rounded-2xl px-4 py-2.5 flex items-center justify-between text-xs"
            style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
          >
            <span className="font-semibold">Combined {activeSession} yield</span>
            <span className="font-serif-display text-lg font-bold tabular">{total} L</span>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
            style={{ background: 'var(--emerald)' }}
          >
            Save Shed Yields ✓
          </button>
        </form>
      </div>
    </div>
  );
};
