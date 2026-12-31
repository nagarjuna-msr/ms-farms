import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { FarmData, SessionType } from '../types';
import { formatDateShort, getSessionMilkYield } from '../utils/farmMath';

interface YieldLogModalProps {
  open: boolean;
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  onClose: () => void;
  onSave: (buffaloL: number, cowL: number) => void;
}

export const YieldLogModal: React.FC<YieldLogModalProps> = ({
  open,
  data,
  activeDate,
  activeSession,
  onClose,
  onSave
}) => {
  const [buffVal, setBuffVal] = useState('46.0');
  const [cowVal, setCowVal] = useState('15.5');

  useEffect(() => {
    if (open) {
      const y = getSessionMilkYield(data, activeDate, activeSession);
      setBuffVal(String(y.buffalo));
      setCowVal(String(y.cow));
    }
  }, [open, data, activeDate, activeSession]);

  if (!open) return null;

  const total = +((parseFloat(buffVal) || 0) + (parseFloat(cowVal) || 0)).toFixed(1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const b = Math.max(0, parseFloat(buffVal) || 0);
    const c = Math.max(0, parseFloat(cowVal) || 0);
    onSave(b, c);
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
            <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">
              Log {activeSession === 'morning' ? 'Morning' : 'Evening'} Yield
            </h3>
            <div className="text-xs text-[var(--ink-soft)]">
              {data.settings.farmName || 'MS Farms'} · {formatDateShort(activeDate)}
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <label
              className="ms-card p-3 block"
              style={{ background: 'var(--porcelain)', borderColor: 'rgba(74,68,88,0.25)' }}
            >
              <span
                className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ background: 'var(--buffalo-wash)', color: 'var(--buffalo)' }}
              >
                Buffalo Milk (L)
              </span>
              <div className="flex items-baseline gap-1 mt-2">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  autoFocus
                  value={buffVal}
                  onChange={(e) => setBuffVal(e.target.value)}
                  className="w-full font-serif-display text-2xl font-bold tabular bg-transparent outline-none"
                />
                <span className="text-xs font-bold text-[var(--ink-soft)]">L</span>
              </div>
            </label>

            <label
              className="ms-card p-3 block"
              style={{ background: 'var(--porcelain)', borderColor: 'rgba(229,163,43,0.35)' }}
            >
              <span
                className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ background: 'var(--cow-wash)', color: 'var(--gold-deep)' }}
              >
                Cow Milk (L)
              </span>
              <div className="flex items-baseline gap-1 mt-2">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={cowVal}
                  onChange={(e) => setCowVal(e.target.value)}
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
            <span className="font-semibold">Total {activeSession} yield</span>
            <span className="font-serif-display text-lg font-bold tabular">{total} L</span>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
            style={{ background: 'var(--emerald)' }}
          >
            Save Yield
          </button>
        </form>
      </div>
    </div>
  );
};
