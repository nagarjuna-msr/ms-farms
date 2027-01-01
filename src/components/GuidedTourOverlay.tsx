import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import type { GuidedDemo, GuidedTourStep } from '../data/guidedDemos';

interface GuidedTourOverlayProps {
  demo: GuidedDemo | null;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onExit: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const GuidedTourOverlay: React.FC<GuidedTourOverlayProps> = ({
  demo,
  stepIndex,
  onStepChange,
  onExit
}) => {
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [autoPlay, setAutoPlay] = useState(false);

  const step: GuidedTourStep | null = demo ? demo.steps[stepIndex] || null : null;
  const totalSteps = demo ? demo.steps.length : 0;

  // Locate & smoothly scroll highlighted UI element into view
  useEffect(() => {
    if (!demo || !step) {
      setRect(null);
      return;
    }

    let rafId = 0;
    let pollCount = 0;

    const measure = () => {
      if (!step.targetSelector) {
        setRect(null);
        return;
      }
      const el = document.querySelector(step.targetSelector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        if (pollCount < 15) {
          pollCount++;
          rafId = window.setTimeout(measure, 120);
        }
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setRect(null);
        return;
      }
      const pad = 6;
      setRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(window.innerWidth - 8, r.width + pad * 2),
        height: r.height + pad * 2
      });
    };

    // Wait briefly for tab/modal transition, scroll element smoothly, then measure
    const startTimer = window.setTimeout(() => {
      if (step.targetSelector) {
        const el = document.querySelector(step.targetSelector) as HTMLElement | null;
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      window.setTimeout(measure, 240);
    }, 120);

    const onScrollOrResize = () => measure();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(rafId);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [demo, step, stepIndex]);

  // Optional Auto-Play timer (advances smoothly every 4 seconds)
  useEffect(() => {
    if (!demo || !autoPlay) return;
    const t = window.setTimeout(() => {
      if (stepIndex + 1 < demo.steps.length) {
        onStepChange(stepIndex + 1);
      } else {
        setAutoPlay(false);
        onExit();
      }
    }, 4200);
    return () => window.clearTimeout(t);
  }, [demo, autoPlay, stepIndex, onStepChange, onExit]);

  // Reset autoplay when demo closes
  useEffect(() => {
    if (!demo) setAutoPlay(false);
  }, [demo]);

  if (!demo || !step || typeof document === 'undefined') return null;

  const isLast = stepIndex === totalSteps - 1;
  // Place Coach Card at top if spotlight is in bottom half, otherwise at bottom (so it NEVER hides the highlighted control!)
  const placeCardAtTop = rect ? rect.top > window.innerHeight * 0.48 : false;

  return createPortal(
    <div className="fixed inset-0 z-[130] pointer-events-none">
      {/* Animated Glowing Spotlight Ring around Real Live UI Element */}
      {rect && (
        <div
          className="fixed rounded-[18px] transition-all duration-300 ease-out pointer-events-none"
          style={{
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            boxShadow: '0 0 0 9999px rgba(18, 28, 22, 0.56), 0 0 0 3px #E5A32B, 0 0 24px rgba(229, 163, 43, 0.65)',
            border: '2px solid #F8CB6A'
          }}
        >
          <span
            className="absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shadow-md animate-bounce"
            style={{ background: '#E5A32B', color: '#18241C' }}
          >
            Tap / Look Here
          </span>
        </div>
      )}

      {/* Sleek Floating Dark Forest Coach Card */}
      <div
        className={`fixed inset-x-0 px-3.5 flex justify-center pointer-events-none transition-all duration-300 ${
          placeCardAtTop ? 'top-4' : 'bottom-5'
        }`}
      >
        <div
          className="w-full max-w-[436px] rounded-[22px] p-4 space-y-3 pointer-events-auto anim-in"
          style={{
            background: 'linear-gradient(155deg, #223227 0%, #152018 100%)',
            border: '1px solid rgba(248, 203, 106, 0.35)',
            boxShadow: '0 20px 48px rgba(12, 20, 15, 0.48)',
            color: '#FFFDF9'
          }}
        >
          {/* Header Row: Demo Name + Step Badge + Close */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wide"
                  style={{ background: 'rgba(229, 163, 43, 0.2)', color: '#F8CB6A' }}
                >
                  {step.badge || `Step ${stepIndex + 1} of ${totalSteps}`}
                </span>
                <span className="text-[11px] text-white/55 truncate">
                  Guide #{demo.number}
                </span>
              </div>
              <h4 className="font-serif-display text-[17px] font-semibold text-[#FFFDF9] mt-1 leading-snug">
                {step.title}
              </h4>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 press"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#FFFDF9' }}
              aria-label="Close guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Clear Step Explanation */}
          <p className="text-[13px] text-white/80 leading-relaxed">{step.instruction}</p>

          {/* Progress Dots + Controls */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              {demo.steps.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onStepChange(idx)}
                  className="h-1.5 rounded-full transition-all"
                  style={{
                    width: idx === stepIndex ? '20px' : '6px',
                    background: idx === stepIndex ? '#E5A32B' : 'rgba(255,255,255,0.28)'
                  }}
                  aria-label={`Go to step ${idx + 1}`}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoPlay((v) => !v)}
                className="h-9 px-2.5 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 press"
                style={{
                  background: autoPlay ? 'rgba(229,163,43,0.22)' : 'rgba(255,255,255,0.1)',
                  color: autoPlay ? '#F8CB6A' : '#FFFDF9'
                }}
                title={autoPlay ? 'Pause auto-play' : 'Auto-play walkthrough'}
              >
                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{autoPlay ? 'Playing' : 'Auto'}</span>
              </button>

              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={() => onStepChange(stepIndex - 1)}
                  className="w-9 h-9 rounded-[10px] flex items-center justify-center press"
                  style={{ background: 'rgba(255,255,255,0.1)', color: '#FFFDF9' }}
                  aria-label="Previous step"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isLast) onExit();
                  else onStepChange(stepIndex + 1);
                }}
                className="h-9 px-3.5 rounded-[10px] text-[12.5px] font-semibold inline-flex items-center gap-1 press"
                style={{ background: '#E5A32B', color: '#18241C' }}
              >
                <span>{isLast ? 'Done ✓' : 'Next'}</span>
                {!isLast && <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
