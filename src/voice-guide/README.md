# Voice Guide (`react-voice-guide`) — Open-Source Zero-Blur Audio Walkthroughs

Lightweight, MIT-licensed React engine for **zero-blur, voice-guided interactive walkthroughs** in mobile-first PWAs and web apps.

Instead of darkening or blurring the screen with intrusive modal overlays, **Voice Guide** keeps your real UI 100% crisp and interactive while:
1. Speaking natural regional-language voiceovers (pre-generated MP3s via Gemini Flash TTS with zero runtime API cost + automatic Web Speech fallback).
2. Pulsing a gentle, non-blocking beacon (`pointer-events: none`) right around the live button being explained.
3. Giving users a compact floating Mini Audio Player with **Auto-Play** (hands-free step-to-step transitions) and **Step-by-Step** (wait for user) modes.

## Quick Usage

```tsx
import {
  VoiceGuidePlayer,
  VoiceGuideCatalogSheet,
  type VoiceGuide,
  type VoiceGuideMode
} from './voice-guide';

// 1. Define your guides (audioSrc optional — falls back cleanly to SpeechSynthesis)
const guides: VoiceGuide<{ tab: string }>[] = [
  {
    id: 'getting-started',
    number: 1,
    category: 'setup',
    title: 'Getting Started',
    subtitle: 'Import your first list in 30 seconds',
    duration: '20s',
    lang: 'te-IN',
    steps: [
      {
        id: 'step-1',
        caption: 'Tap Import at the top-right',
        voiceText: 'Tap the Import button at the top-right to get started.',
        audioSrc: 'guides-audio/getting-started_0.mp3',
        targetSelector: '[data-tour="import-btn"]',
        action: { tab: 'home' }
      }
    ]
  }
];

// 2. Render the floating player anywhere in your app root
<VoiceGuidePlayer
  guide={activeGuide}
  stepIndex={stepIndex}
  mode={mode}
  onModeChange={setMode}
  onStepChange={goToStep}
  onClose={closeGuide}
/>
```

## License

MIT — Free to copy, customize, and ship in personal or commercial apps.
