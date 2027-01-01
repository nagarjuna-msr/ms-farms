export type VoiceGuideMode = 'auto' | 'manual';

export interface VoiceGuideStep<TAction = Record<string, unknown>> {
  id: string;
  /** Short 1-line spoken-language caption shown in the mini audio bar */
  caption: string;
  /** Full natural voiceover script (also used for Web Speech fallback if offline) */
  voiceText: string;
  /** Path to pre-generated MP3/WAV clip (relative to app base URL, e.g. "guides-audio/demo_0.mp3") */
  audioSrc?: string;
  /** Optional CSS selector for gentle zero-blur pulse beacon on the live UI element */
  targetSelector?: string;
  /** Optional app-specific navigation / modal action executed when this step activates */
  action?: TAction;
}

export interface VoiceGuide<TAction = Record<string, unknown>> {
  id: string;
  number: number;
  category: string;
  /** Primary display title (e.g. spoken Telugu) */
  title: string;
  /** Secondary short subtitle */
  subtitle: string;
  /** Optional compact English label for clarity */
  englishLabel?: string;
  /** Estimated listening duration (e.g. "25s") */
  duration: string;
  /** Language BCP-47 code for speech synthesis fallback (e.g. "te-IN") */
  lang?: string;
  steps: Array<VoiceGuideStep<TAction>>;
}
