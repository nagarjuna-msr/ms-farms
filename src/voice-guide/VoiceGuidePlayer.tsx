import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import type { VoiceGuide, VoiceGuideMode } from './types';
import { sharedVoiceGuideEngine } from './audioEngine';
import { VoiceGuideBeacon } from './VoiceGuideBeacon';

interface VoiceGuidePlayerProps<TAction = Record<string, unknown>> {
  guide: VoiceGuide<TAction> | null;
  stepIndex: number;
  mode: VoiceGuideMode;
  /** True when a modal/drawer is open so the floating pill sits cleanly at the very top */
  modalOpen?: boolean;
  /** Optional base URL prefix for static audio files (defaults to import.meta.env.BASE_URL) */
  baseUrl?: string;
  onModeChange: (mode: VoiceGuideMode) => void;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
}

export function VoiceGuidePlayer<TAction = Record<string, unknown>>({
  guide,
  stepIndex,
  mode,
  modalOpen = false,
  baseUrl = import.meta.env.BASE_URL || '/',
  onModeChange,
  onStepChange,
  onClose
}: VoiceGuidePlayerProps<TAction>) {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stepFinished, setStepFinished] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [expandedCaption, setExpandedCaption] = useState(false);

  const autoAdvanceTimer = useRef<number | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const onStepChangeRef = useRef(onStepChange);
  onStepChangeRef.current = onStepChange;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const step = guide ? guide.steps[stepIndex] || null : null;
  const totalSteps = guide ? guide.steps.length : 0;
  const isLast = stepIndex >= totalSteps - 1;

  const clearAutoTimer = () => {
    if (autoAdvanceTimer.current) {
      window.clearTimeout(autoAdvanceTimer.current);
      autoAdvanceTimer.current = null;
    }
  };

  const scheduleAutoAdvance = (delayMs: number, currentIdx: number, total: number) => {
    clearAutoTimer();
    autoAdvanceTimer.current = window.setTimeout(() => {
      autoAdvanceTimer.current = null;
      if (modeRef.current !== 'auto') return;
      if (currentIdx + 1 < total) {
        onStepChangeRef.current(currentIdx + 1);
      } else {
        onCloseRef.current();
      }
    }, delayMs);
  };

  const startCurrentStepAudio = () => {
    if (!guide || !step) return;
    clearAutoTimer();
    setStepFinished(false);
    setProgress(0);

    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const audioUrl = step.audioSrc ? `${normalizedBase}${step.audioSrc.replace(/^\//, '')}` : undefined;
    const capturedIdx = stepIndex;
    const capturedTotal = totalSteps;

    sharedVoiceGuideEngine.playStep(
      { audioUrl, fallbackText: step.voiceText, lang: guide.lang || 'te-IN' },
      {
        onProgress: (p) => setProgress(p),
        onStateChange: (isPlay) => setPlaying(isPlay),
        onEnd: () => {
          setStepFinished(true);
          if (modeRef.current === 'auto') {
            scheduleAutoAdvance(1400, capturedIdx, capturedTotal);
          }
        }
      }
    );
  };

  // Start narration whenever guide or step changes
  useEffect(() => {
    if (!guide || !step) {
      clearAutoTimer();
      sharedVoiceGuideEngine.stop();
      setPlaying(false);
      setProgress(0);
      setMinimized(false);
      setExpandedCaption(false);
      return;
    }
    setExpandedCaption(false);
    startCurrentStepAudio();
    return () => {
      clearAutoTimer();
      sharedVoiceGuideEngine.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide?.id, stepIndex]);

  // If user switches Manual -> Auto after current step already finished, advance cleanly
  // (Notice: NO unstable callbacks in deps so App re-renders NEVER cancel the auto timer!)
  useEffect(() => {
    if (!guide) return;
    if (mode === 'manual') {
      clearAutoTimer();
    } else if (mode === 'auto' && stepFinished && !autoAdvanceTimer.current) {
      scheduleAutoAdvance(900, stepIndex, totalSteps);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, stepFinished, guide?.id, stepIndex, totalSteps]);

  if (!guide || !step || typeof document === 'undefined') return null;

  const handleTogglePlay = () => {
    if (playing) {
      clearAutoTimer();
      sharedVoiceGuideEngine.pause();
    } else if (stepFinished || progress >= 0.99) {
      startCurrentStepAudio();
    } else {
      void sharedVoiceGuideEngine.resume();
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    sharedVoiceGuideEngine.setMuted(next);
  };

  // Top-anchored positioning: NEVER overlaps bottom nav, AI Orb, PasteImportSheet footer, or AISheet composer!
  const topPositionClass = modalOpen
    ? 'top-[max(8px,env(safe-area-inset-top))]'
    : 'top-[calc(64px+env(safe-area-inset-top))]';

  return (
    <>
      {/* 1. ZERO-BLUR Pulse Beacon right on the real button */}
      <VoiceGuideBeacon
        targetSelector={step.targetSelector}
        stepNumber={stepIndex + 1}
        totalSteps={totalSteps}
        active={Boolean(guide)}
      />

      {/* 2. Feather-Light, Non-Intrusive Top-Anchored Floating Guide Pill (distinct frosted white-emerald look) */}
      {createPortal(
        minimized ? (
          /* Minimized 1-tap corner chip — leaves 98% of the live app completely open! */
          <div
            className={`fixed right-3 ${topPositionClass} z-[135] flex items-center gap-1.5 pointer-events-auto anim-in`}
            role="region"
            aria-label="Voice Guide Minimized"
          >
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="h-9 pl-2.5 pr-3 rounded-full inline-flex items-center gap-1.5 text-[12px] font-bold press"
              style={{
                background: 'rgba(255, 255, 255, 0.96)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                border: '1.5px solid #1F7A52',
                boxShadow: '0 8px 24px rgba(23, 34, 26, 0.18)',
                color: '#17221A'
              }}
              aria-label="Expand voice guide"
            >
              <span
                className={`w-2 h-2 rounded-full ${playing ? 'animate-pulse' : ''}`}
                style={{ background: '#1F7A52' }}
              />
              <Headphones className="w-3.5 h-3.5 text-[#1F7A52]" />
              <span className="tabular">
                {stepIndex + 1}/{totalSteps}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center press"
              style={{
                background: 'rgba(255, 255, 255, 0.95)',
                border: '1px solid rgba(23, 34, 26, 0.14)',
                boxShadow: '0 4px 12px rgba(23, 34, 26, 0.12)',
                color: '#4E5D52'
              }}
              aria-label="Close voice guide"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          /* Compact Single-Row Floating Pill (Frosted White + Emerald Accent — unmistakably separate from app) */
          <div
            className={`fixed inset-x-0 ${topPositionClass} z-[135] px-3 flex justify-center pointer-events-none transition-all duration-200`}
            role="region"
            aria-label="Voice Guide Player"
          >
            <div
              className="w-full max-w-[436px] rounded-[22px] overflow-hidden pointer-events-auto anim-in"
              style={{
                background: 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                border: '1.5px solid rgba(31, 122, 82, 0.52)',
                boxShadow: '0 10px 28px rgba(23, 34, 26, 0.16), 0 1px 3px rgba(31, 122, 82, 0.12)',
                color: '#17221A'
              }}
            >
              {/* Main Ultra-Slim Single Row */}
              <div className="px-2 py-1.5 flex items-center gap-1.5">
                {/* Play / Pause / Replay */}
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-[#FFFDF9] press"
                  style={{ background: '#1F7A52' }}
                  aria-label={playing ? 'Pause voice' : stepFinished ? 'Replay step' : 'Play voice'}
                >
                  {playing ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : stepFinished ? (
                    <RotateCcw className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
                  )}
                </button>

                {/* Step Badge + 1-line Telugu Caption (tap to expand/collapse extra details) */}
                <button
                  type="button"
                  onClick={() => setExpandedCaption((v) => !v)}
                  className="min-w-0 flex-1 text-left px-1"
                  title="Tap to see full guide line & options"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular shrink-0"
                      style={{ background: '#E6F4EC', color: '#1F7A52' }}
                    >
                      {stepIndex + 1}/{totalSteps}
                    </span>
                    <span className="text-[12.5px] font-telugu font-semibold text-[#17221A] truncate">
                      {step.caption}
                    </span>
                  </div>
                </button>

                {/* Compact Inline Controls: Auto/Step + Prev + Next/Done + Minimize + Close */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onModeChange(mode === 'auto' ? 'manual' : 'auto')}
                    className="h-7 px-2 rounded-full text-[10.5px] font-bold press"
                    style={{
                      background: mode === 'auto' ? '#FEF3D6' : '#F2EFE9',
                      color: mode === 'auto' ? '#9C6108' : '#4E5D52'
                    }}
                    title="Toggle Auto-Play or Step-by-Step"
                  >
                    {mode === 'auto' ? 'Auto' : 'Step'}
                  </button>

                  <button
                    type="button"
                    disabled={stepIndex === 0}
                    onClick={() => onStepChange(Math.max(0, stepIndex - 1))}
                    className="w-7 h-7 rounded-full flex items-center justify-center press disabled:opacity-30"
                    style={{ background: '#F2EFE9', color: '#17221A' }}
                    aria-label="Previous step"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      clearAutoTimer();
                      if (isLast) onClose();
                      else onStepChange(stepIndex + 1);
                    }}
                    className="h-7 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-0.5 press"
                    style={{
                      background: isLast ? '#1F7A52' : '#17221A',
                      color: '#FFFDF9'
                    }}
                    aria-label={isLast ? 'Finish guide' : 'Next step'}
                  >
                    <span>{isLast ? 'Done' : 'Next'}</span>
                    {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setMinimized(true)}
                    className="w-7 h-7 rounded-full flex items-center justify-center press"
                    style={{ background: '#F2EFE9', color: '#4E5D52' }}
                    aria-label="Minimize voice guide"
                    title="Minimize to corner chip"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="w-7 h-7 rounded-full flex items-center justify-center press"
                    style={{ background: '#FDECE8', color: '#B4442E' }}
                    aria-label="Close voice guide"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Optional Expanded Full Telugu Caption + Mute Row (only if user taps the pill text) */}
              {expandedCaption && (
                <div
                  className="px-3.5 py-2 border-t flex items-center justify-between gap-2 text-[12px]"
                  style={{ borderColor: 'rgba(23, 34, 26, 0.08)', background: 'rgba(247, 244, 238, 0.6)' }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[10.5px] font-semibold text-[#1F7A52] font-telugu truncate">
                      {guide.title}
                    </div>
                    <div className="text-[12.5px] font-telugu font-medium text-[#17221A] leading-snug mt-0.5">
                      {step.caption}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 press"
                    style={{ background: '#FFFFFF', border: '1px solid rgba(23,34,26,0.1)', color: '#17221A' }}
                    aria-label={muted ? 'Unmute voice' : 'Mute voice'}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {/* Delicate 2px Progress Hairline along the bottom */}
              <div className="h-[2.5px] w-full bg-[#E6F4EC]">
                <div
                  className="h-full transition-[width] duration-150"
                  style={{ width: `${Math.round(progress * 100)}%`, background: '#1F7A52' }}
                />
              </div>
            </div>
          </div>
        ),
        document.body
      )}
    </>
  );
}
