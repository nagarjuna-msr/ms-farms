import React, { useMemo, useState } from 'react';
import { BookOpen, Clock, Play } from 'lucide-react';
import { GUIDED_DEMOS, type DemoCategory, type GuidedDemo } from '../data/guidedDemos';
import { ModalSheet } from './ModalSheet';
import { ChipRail } from './UIPrimitives';

interface GuidedDemosSheetProps {
  open: boolean;
  onClose: () => void;
  onStartDemo: (demo: GuidedDemo) => void;
}

type FilterId = 'all' | DemoCategory;

const CATEGORY_LABELS: Record<DemoCategory, string> = {
  setup: 'Setup',
  daily: 'Daily',
  billing: 'Billing',
  herd: 'Herd',
  ai: 'Voice AI'
};

export const GuidedDemosSheet: React.FC<GuidedDemosSheetProps> = ({
  open,
  onClose,
  onStartDemo
}) => {
  const [filter, setFilter] = useState<FilterId>('all');

  const filtered = useMemo(
    () => (filter === 'all' ? GUIDED_DEMOS : GUIDED_DEMOS.filter((d) => d.category === filter)),
    [filter]
  );

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Interactive Guides"
      subtitle="10 live step-by-step walkthroughs right inside the app"
      headerLeft={
        <span
          className="w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0"
          style={{ background: '#18241C', color: '#FFFDF9' }}
        >
          <BookOpen className="w-5 h-5" />
        </span>
      }
      maxHeightClass="h-[90dvh]"
    >
      <div className="space-y-3.5">
        <ChipRail
          items={[
            { id: 'all', label: 'All Guides', count: GUIDED_DEMOS.length },
            { id: 'setup', label: 'Setup', count: 2 },
            { id: 'daily', label: 'Daily', count: 3 },
            { id: 'billing', label: 'Billing', count: 2 },
            { id: 'herd', label: 'Herd', count: 2 },
            { id: 'ai', label: 'Voice AI', count: 1 }
          ]}
          activeId={filter}
          onChange={(id) => setFilter(id as FilterId)}
        />

        <div className="space-y-2.5">
          {filtered.map((demo) => (
            <button
              key={demo.id}
              type="button"
              onClick={() => {
                onClose();
                onStartDemo(demo);
              }}
              className="w-full s-card p-3.5 flex items-center gap-3 text-left press-card"
            >
              <div
                className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 font-serif-display text-[14px] font-bold tabular"
                style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
              >
                {String(demo.number).padStart(2, '0')}
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-[var(--ink)] leading-snug">
                  {demo.title}
                </div>
                <div className="text-[12px] text-[var(--ink-soft)] leading-snug mt-0.5 line-clamp-2">
                  {demo.subtitle}
                </div>
                <div className="flex items-center gap-2 mt-1.5 text-[11px] text-[var(--ink-faint)] font-medium">
                  <span
                    className="px-2 py-0.5 rounded-full"
                    style={{ background: 'var(--canvas)', color: 'var(--ink-soft)' }}
                  >
                    {CATEGORY_LABELS[demo.category]}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular">
                    <Clock className="w-3 h-3" />
                    {demo.duration} · {demo.steps.length} steps
                  </span>
                </div>
              </div>

              <span
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </ModalSheet>
  );
};
