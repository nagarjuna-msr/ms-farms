import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface VoiceGuideBeaconProps {
  targetSelector?: string;
  stepNumber: number;
  totalSteps: number;
  active: boolean;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * ZERO-BLUR on-element visual beacon.
 * Keeps the entire live app 100% crisp, bright, and clickable while gently pulsing
 * a refined emerald/gold ring around the exact button being explained by voice.
 */
export const VoiceGuideBeacon: React.FC<VoiceGuideBeaconProps> = ({
  targetSelector,
  stepNumber,
  totalSteps,
  active
}) => {
  const [rect, setRect] = useState<TargetRect | null>(null);

  useEffect(() => {
    if (!active || !targetSelector) {
      setRect(null);
      return;
    }

    let pollTimer = 0;
    let pollCount = 0;

    const measure = () => {
      const el = document.querySelector(targetSelector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        if (pollCount < 14) {
          pollCount++;
          pollTimer = window.setTimeout(measure, 120);
        }
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setRect(null);
        return;
      }
      const pad = 4;
      setRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(window.innerWidth - 8, r.width + pad * 2),
        height: r.height + pad * 2
      });
    };

    const startTimer = window.setTimeout(() => {
      const el = document.querySelector(targetSelector) as HTMLElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(measure, 220);
    }, 100);

    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(pollTimer);
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [active, targetSelector, stepNumber]);

  if (!active || !rect || typeof document === 'undefined') return null;

  const badgeAbove = rect.top > 36;

  return createPortal(
    <div
      className="fixed pointer-events-none z-[115] rounded-[16px] transition-all duration-300 ease-out"
      style={{
        top: `${rect.top}px`,
        left: `${rect.left}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        border: '2.5px solid #1F7A52',
        boxShadow: '0 0 0 4px rgba(31, 122, 82, 0.22), 0 0 20px rgba(229, 163, 43, 0.35)'
      }}
      aria-hidden="true"
    >
      {/* Subtle breathing outer ring */}
      <span
        className="absolute -inset-1 rounded-[18px] border-2 animate-ping pointer-events-none"
        style={{ borderColor: 'rgba(229, 163, 43, 0.55)', animationDuration: '2.2s' }}
      />

      {/* Compact step counter pill — never blocks button text */}
      <span
        className={`absolute right-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide shadow-sm ${
          badgeAbove ? '-top-3' : '-bottom-3'
        }`}
        style={{ background: '#18241C', color: '#F8CB6A', border: '1px solid rgba(248, 203, 106, 0.4)' }}
      >
        {stepNumber}/{totalSteps}
      </span>
    </div>,
    document.body
  );
};
