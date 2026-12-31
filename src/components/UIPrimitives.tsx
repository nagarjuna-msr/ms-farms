import React from 'react';

export interface UnderlineTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export function UnderlineTabs<T extends string>({
  items,
  activeId,
  onChange
}: {
  items: UnderlineTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
}) {
  const activeIndex = Math.max(
    0,
    items.findIndex((i) => i.id === activeId)
  );
  const pctWidth = 100 / Math.max(1, items.length);

  return (
    <div
      className="relative flex border-b"
      style={{ borderColor: 'var(--hairline)' }}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className="relative h-10 flex-1 flex items-center justify-center gap-1.5 text-[14px] transition-colors duration-150 press"
            style={{
              color: active ? 'var(--ink)' : 'var(--ink-faint)',
              fontWeight: active ? 600 : 500
            }}
          >
            <span className="truncate">{item.label}</span>
            {item.count !== undefined && (
              <span
                className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full tabular"
                style={{
                  background: active ? 'rgba(30, 42, 33, 0.08)' : 'rgba(30, 42, 33, 0.04)',
                  color: active ? 'var(--ink)' : 'var(--ink-faint)'
                }}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
      <span
        className="absolute bottom-[-1px] left-0 h-[2.5px] rounded-full transition-all duration-200"
        style={{
          width: `${pctWidth}%`,
          transform: `translateX(${activeIndex * 100}%)`,
          background: 'var(--ink)',
          transitionTimingFunction: 'var(--snap)'
        }}
      />
    </div>
  );
}

export interface ChipItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  tone?: 'default' | 'danger' | 'warn';
}

export function ChipRail<T extends string>({
  items,
  activeId,
  onChange
}: {
  items: ChipItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="chip-rail py-0.5">
      {items.map((chip) => {
        const active = chip.id === activeId;
        const isDanger = chip.tone === 'danger';
        const isWarn = chip.tone === 'warn';

        const bg = active
          ? isDanger
            ? 'var(--clay)'
            : 'var(--ink)'
          : isDanger
            ? 'var(--clay-wash)'
            : isWarn
              ? 'var(--gold-wash)'
              : 'var(--porcelain)';

        const color = active
          ? 'var(--porcelain)'
          : isDanger
            ? 'var(--clay)'
            : isWarn
              ? 'var(--gold-deep)'
              : 'var(--ink-soft)';

        const border = active
          ? isDanger
            ? 'var(--clay)'
            : 'var(--ink)'
          : isDanger
            ? 'rgba(192, 73, 47, 0.25)'
            : isWarn
              ? 'rgba(229, 163, 43, 0.35)'
              : 'var(--hairline)';

        return (
          <button
            key={chip.id}
            type="button"
            onClick={() => onChange(chip.id)}
            className="shrink-0 h-9 px-3.5 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 press transition-colors"
            style={{ background: bg, color, border: `1px solid ${border}` }}
          >
            <span>{chip.label}</span>
            {chip.count !== undefined && (
              <span
                className="text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular leading-none"
                style={{
                  background: active ? 'rgba(255, 253, 249, 0.2)' : 'rgba(30, 42, 33, 0.07)',
                  color: active ? '#FFFDF9' : color
                }}
              >
                {chip.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
