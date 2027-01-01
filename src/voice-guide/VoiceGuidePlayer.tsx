import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import type { VoiceGuide, VoiceGuideMode } from './types';
import { VoiceGuideAudioEngine } from './audioEngine';
import { VoiceGuideBeacon } from './VoiceGuideBeacon';

interface VoiceGuidePlayerProps<TAction = Record<string, unknown>> {
  guide: VoiceGuide<TAction> | null;
  stepIndex: number;
  mode: VoiceGuideMode;
  /** True when a modal/drawer is open so the mini-bar tucks cleanly to the very bottom */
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
  const engineRef = useRef<VoiceGuideAudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new VoiceGuideAudioEngine();

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stepFinished, setStepFinished] = useState(false);
  const autoAdvanceTimer = useRef<number | null>(null);

  const step = guide ? guide.steps[stepIndex] || null : null;
  const totalSteps = guide ? guide.steps.length : 0;
  const isLast = stepIndex >= totalSteps - 1;

  // Keep latest mode & callbacks accessible inside audio onEnd without re-triggering playback
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const onStepChangeRef = useRef(onStepChange);
  onStepChangeRef.current = onStepChange;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clearAutoTimer = () => {
    if (autoAdvanceTimer.current) {
      window.clearTimeout(autoAdvanceTimer.current);
      autoAdvanceTimer.current = null;
    }
  };

  const startCurrentStepAudio = () => {
    if (!guide || !step || !engineRef.current) return;
    clearAutoTimer();
    setStepFinished(false);
    setProgress(0);

    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const audioUrl = step.audioSrc ? `${normalizedBase}${step.audioSrc.replace(/^\//, '')}` : undefined;

    engineRef.current.playStep(
      { audioUrl, fallbackText: step.voiceText, lang: guide.lang || 'te-IN' },
      {
        onProgress: (p) => setProgress(p),
        onStateChange: (isPlay) => setPlaying(isPlay),
        onEnd: () => {
          setStepFinished(true);
          if (modeRef.current === 'auto') {
            autoAdvanceTimer.current = window.setTimeout(() => {
              if (stepIndex + 1 < totalSteps) {
                onStepChangeRef.current(stepIndex + 1);
              } else {
                onCloseRef.current();
              }
            }, 1800);
          }
        }
      }
    );
  };

  // Auto-play voice immediately whenever guide or step changes
  useEffect(() => {
    if (!guide || !step) {
      clearAutoTimer();
      engineRef.current?.stop();
      setPlaying(false);
      setProgress(0);
      return;
    }
    startCurrentStepAudio();
    return () => {
      clearAutoTimer();
      engineRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide?.id, stepIndex]);

  // If user switches from Wait -> Auto while current step already finished, advance smoothly!
  useEffect(() => {
    if (mode === 'auto' && stepFinished && guide) {
      clearAutoTimer();
      autoAdvanceTimer.current = window.setTimeout(() => {
        if (stepIndex + 1 < totalSteps) onStepChange(stepIndex + 1);
        else onClose();
      }, 1200);
    } else if (mode === 'manual') {
      clearAutoTimer();
    }
    return clearAutoTimer;
  }, [mode, stepFinished, guide, stepIndex, totalSteps, onStepChange, onClose]);

  if (!guide || !step || typeof document === 'undefined') return null;

  const handleTogglePlay = () => {
    if (!engineRef.current) return;
    if (playing) {
      clearAutoTimer();
      engineRef.current.pause();
    } else if (stepFinished || progress >= 0.99) {
      startCurrentStepAudio();
    } else {
      void engineRef.current.resume();
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  return (
    <>
      {/* 1. ZERO-BLUR Pulse Beacon right on the real button */}
      <VoiceGuideBeacon
        targetSelector={step.targetSelector}
        stepNumber={stepIndex + 1}
        totalSteps={totalSteps}
        active={Boolean(guide)}
      />

      {/* 2. Sleek Compact Floating Audio Guide Mini-Player */}
      {createPortal(
        <div
          className={`fixed inset-x-0 z-[135] px-3 flex justify-center pointer-events-none transition-all duration-200 ${
            modalOpen ? 'bottom-3' : 'bottom-[82px]'
          }`}
          role="region"
          aria-label="Voice Guide Player"
        >
          <div
            className="w-full max-w-[436px] rounded-[20px] overflow-hidden pointer-events-auto anim-in"
            style={{
              background: 'rgba(24, 36, 28, 0.96)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              border: '1px solid rgba(248, 203, 106, 0.28)',
              boxShadow: '0 14px 36px rgba(15, 24, 18, 0.36)',
              color: '#FFFDF9'
            }}
          >
            {/* Slim Top Audio Progress Line */}
            <div className="h-[2.5px] w-full bg-white/10">
              <div
                className="h-full transition-[width] duration-150"
                style={{ width: `${Math.round(progress * 100)}%`, background: '#E5A32B' }}
              />
            </div>

            <div className="px-3.5 py-2.5 space-y-2">
              {/* Row 1: Animated Equalizer + Live 1-Line Spoken Telugu Caption + Close */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {/* Live Equalizer Indicator */}
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center gap-[2.5px] shrink-0"
                    style={{ background: 'rgba(229, 163, 43, 0.18)' }}
                  >
                    {playing ? (
                      <>
                        <span className="w-[2.5px] h-3 rounded-full bg-[#F8CB6A] animate-pulse" />
                        <span className="w-[2.5px] h-4 rounded-full bg-[#F8CB6A] animate-pulse" style={{ animationDelay: '150ms' }} />
                        <span className="w-[2.5px] h-2.5 rounded-full bg-[#F8CB6A] animate-pulse" style={{ animationDelay: '300ms' }} />
                      </>
                    ) : (
                      <Volume2 className="w-4 h-4 text-[#F8CB6A]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[#F8CB6A]">
                      <span>
                        Step {stepIndex + 1}/{totalSteps}
                      </span>
                      <span className="text-white/35">·</span>
                      <span className="text-white/65 truncate font-telugu">{guide.title}</span>
                    </div>
                    <div className="text-[13px] font-telugu font-semibold text-[#FFFDF9] leading-snug line-clamp-2 mt-0.5">
                      {step.caption}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 press"
                  style={{ background: 'rgba(255,255,255,0.1)', color: 'rgba(255,253,249,0.8)' }}
                  aria-label="Close voice guide"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Row 2: Compact Media Controls + Auto / Wait Mode Switch */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                {/* Auto vs Step-by-Step Wait Mode Pill */}
                <div
                  className="inline-flex rounded-full p-0.5 text-[11px] font-semibold"
                  style={{ background: 'rgba(255,255,255,0.08)' }}
                >
                  <button
                    type="button"
                    onClick={() => onModeChange('auto')}
                    className="px-2.5 h-7 rounded-full transition-all press"
                    style={{
                      background: mode === 'auto' ? '#E5A32B' : 'transparent',
                      color: mode === 'auto' ? '#18241C' : 'rgba(255,253,249,0.7)'
                    }}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    onClick={() => onModeChange('manual')}
                    className="px-2.5 h-7 rounded-full transition-all press"
                    style={{
                      background: mode === 'manual' ? '#FFFDF9' : 'transparent',
                      color: mode === 'manual' ? '#18241C' : 'rgba(255,253,249,0.7)'
                    }}
                  >
                    Step-by-Step
                  </button>
                </div>

                {/* Playback Transport Controls */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="w-8 h-8 rounded-full flex items-center justify-center press"
                    style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,253,249,0.85)' }}
                    aria-label={muted ? 'Unmute voice' : 'Mute voice'}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    disabled={stepIndex === 0}
                    onClick={() => onStepChange(Math.max(0, stepIndex - 1))}
                    className="w-8 h-8 rounded-full flex items-center justify-center press disabled:opacity-30"
                    style={{ background: 'rgba(255,255,255,0.08)', color: '#FFFDF9' }}
                    aria-label="Previous step"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="w-9 h-9 rounded-full flex items-center justify-center press"
                    style={{ background: '#1F7A52', color: '#FFFDF9' }}
                    aria-label={playing ? 'Pause voice' : stepFinished ? 'Replay step' : 'Play voice'}
                  >
                    {playing ? (
                      <Pause className="w-4 h-4" />
                    ) : stepFinished ? (
                      <RotateCcw className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isLast) onClose();
                      else onStepChange(stepIndex + 1);
                    }}
                    className="h-8 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 press"
                    style={{
                      background: isLast ? '#E5A32B' : 'rgba(255,255,255,0.14)',
                      color: isLast ? '#18241C' : '#FFFDF9'
                    }}
                    aria-label={isLast ? 'Finish guide' : 'Next step'}
                  >
                    <span>{isLast ? 'Done' : 'Next'}</span>
                    {!isLast && <SkipForward className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
