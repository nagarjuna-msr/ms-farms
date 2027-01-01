import React, { useEffect, useState } from 'react';
import type { FarmData, SessionType } from '../types';
import { formatDateShort, getSessionMilkYield } from '../utils/farmMath';
import { ModalSheet } from './ModalSheet';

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
    // Only reset draft inputs when opening or changing date/session — not on background cloud sync
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeDate, activeSession]);

  const total = +((parseFloat(buffVal) || 0) + (parseFloat(cowVal) || 0)).toFixed(1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(Math.max(0, parseFloat(buffVal) || 0), Math.max(0, parseFloat(cowVal) || 0));
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={`Log ${activeSession === 'morning' ? 'Morning' : 'Evening'} Yield`}
      subtitle={`${data.settings.farmName || 'MS Farms'} · ${formatDateShort(activeDate)}`}
      footer={
        <button
          type="submit"
          form="yield-log-form"
          className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] press"
          style={{ background: 'var(--emerald)' }}
        >
          Save Yield ({total} L)
        </button>
      }
    >
      <form id="yield-log-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="s-card p-3.5 block">
            <span
              className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold"
              style={{ background: 'var(--buffalo-wash)', color: 'var(--buffalo)' }}
            >
              Buffalo Milk
            </span>
            <div className="flex items-baseline gap-1 mt-2.5">
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={buffVal}
                onChange={(e) => setBuffVal(e.target.value)}
                className="w-full font-serif-display text-[26px] font-semibold tabular bg-transparent outline-none"
              />
              <span className="text-[14px] font-semibold text-[var(--ink-soft)]">L</span>
            </div>
          </label>

          <label className="s-card p-3.5 block">
            <span
              className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold"
              style={{ background: 'var(--cow-wash)', color: 'var(--gold-deep)' }}
            >
              Cow Milk
            </span>
            <div className="flex items-baseline gap-1 mt-2.5">
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={cowVal}
                onChange={(e) => setCowVal(e.target.value)}
                className="w-full font-serif-display text-[26px] font-semibold tabular bg-transparent outline-none"
              />
              <span className="text-[14px] font-semibold text-[var(--ink-soft)]">L</span>
            </div>
          </label>
        </div>

        <div className="s-tint-emerald px-4 py-3 flex items-center justify-between">
          <span className="text-[14px] font-semibold text-[var(--emerald)]">
            Total {activeSession} yield
          </span>
          <span className="font-serif-display text-[22px] font-semibold tabular text-[var(--ink)]">
            {total} L
          </span>
        </div>
      </form>
    </ModalSheet>
  );
};
