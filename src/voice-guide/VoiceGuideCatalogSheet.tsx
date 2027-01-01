import React, { useMemo, useState } from 'react';
import { Clock, Headphones, Play, Volume2 } from 'lucide-react';
import type { VoiceGuide, VoiceGuideMode } from './types';
import { sharedVoiceGuideEngine } from './audioEngine';
import { ModalSheet } from '../components/ModalSheet';
import { ChipRail } from '../components/UIPrimitives';

interface VoiceGuideCatalogSheetProps<TAction = Record<string, unknown>> {
  open: boolean;
  guides: Array<VoiceGuide<TAction>>;
  categories: Array<{ id: string; label: string }>;
  defaultMode: VoiceGuideMode;
  onDefaultModeChange: (mode: VoiceGuideMode) => void;
  onClose: () => void;
  onSelectGuide: (guide: VoiceGuide<TAction>, mode: VoiceGuideMode) => void;
}

export function VoiceGuideCatalogSheet<TAction = Record<string, unknown>>({
  open,
  guides,
  categories,
  defaultMode,
  onDefaultModeChange,
  onClose,
  onSelectGuide
}: VoiceGuideCatalogSheetProps<TAction>) {
  const [filter, setFilter] = useState<string>('all');

  const filtered = useMemo(
    () => (filter === 'all' ? guides : guides.filter((g) => g.category === filter)),
    [guides, filter]
  );

  const chipItems = useMemo(
    () => [
      { id: 'all', label: 'All Guides', count: guides.length },
      ...categories.map((cat) => ({
        id: cat.id,
        label: cat.label,
        count: guides.filter((g) => g.category === cat.id).length
      }))
    ],
    [guides, categories]
  );

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Voice Help Guides"
      subtitle="తెలుగు వాయిస్ తో ప్రతి ఫీచర్ ఈజీగా నేర్చుకోండి"
      headerLeft={
        <span
          className="w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0"
          style={{ background: '#18241C', color: '#F8CB6A' }}
        >
          <Headphones className="w-5 h-5" />
        </span>
      }
      maxHeightClass="h-[90dvh]"
    >
      <div className="space-y-3.5">
        {/* Clean Mode Selector: Auto-Play vs Step-by-Step */}
        <div
          className="s-card p-3 flex items-center justify-between gap-2.5"
        >
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-[var(--emerald)]" />
              Guide Playback Mode
            </div>
            <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
              {defaultMode === 'auto'
                ? 'Auto-moves step by step while Telugu voice speaks'
                : 'Waits after each step until you tap Next'}
            </div>
          </div>

          <div
            className="inline-flex rounded-full p-0.5 shrink-0 text-[11.5px] font-semibold"
            style={{ background: 'var(--canvas-deep)' }}
          >
            <button
              type="button"
              onClick={() => onDefaultModeChange('auto')}
              className="px-2.5 h-7 rounded-full transition-all press"
              style={{
                background: defaultMode === 'auto' ? '#18241C' : 'transparent',
                color: defaultMode === 'auto' ? '#FFFDF9' : 'var(--ink-soft)'
              }}
            >
              Auto
            </button>
            <button
              type="button"
              onClick={() => onDefaultModeChange('manual')}
              className="px-2.5 h-7 rounded-full transition-all press"
              style={{
                background: defaultMode === 'manual' ? '#18241C' : 'transparent',
                color: defaultMode === 'manual' ? '#FFFDF9' : 'var(--ink-soft)'
              }}
            >
              Follow
            </button>
          </div>
        </div>

        <ChipRail items={chipItems} activeId={filter} onChange={setFilter} />

        <div className="space-y-2.5">
          {filtered.map((guide) => (
            <button
              key={guide.id}
              type="button"
              onClick={() => {
                // Unlock persistent mobile <audio> synchronously inside this user tap!
                sharedVoiceGuideEngine.unlock();
                onClose();
                onSelectGuide(guide, defaultMode);
              }}
              className="w-full s-card p-3.5 flex items-center gap-3 text-left press-card"
            >
              <div
                className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 font-serif-display text-[14px] font-bold tabular"
                style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
              >
                {String(guide.number).padStart(2, '0')}
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-telugu font-bold text-[var(--ink)] leading-snug">
                  {guide.title}
                </div>
                <div className="text-[12px] font-telugu text-[var(--ink-soft)] leading-snug mt-0.5 line-clamp-2">
                  {guide.subtitle}
                </div>
                <div className="flex items-center gap-2 mt-1.5 text-[11px] text-[var(--ink-faint)] font-medium">
                  <span
                    className="px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                    style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                  >
                    <Volume2 className="w-3 h-3" />
                    తెలుగు వాయిస్
                  </span>
                  <span className="inline-flex items-center gap-1 tabular">
                    <Clock className="w-3 h-3" />
                    {guide.duration} · {guide.steps.length} steps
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
}
