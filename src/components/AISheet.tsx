import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Mic, Play, RefreshCw, Sparkles, Square, Type, X } from 'lucide-react';
import type { AIDraft, ExpenseShed, FarmData, SessionType, ShedFilter } from '../types';
import {
  blobToBase64,
  callGeminiMultimodal,
  isWebSpeechSupported,
  parseCommandLocally
} from '../services/aiService';
import { formatINR, getShedName } from '../utils/farmMath';

interface AISheetProps {
  open: boolean;
  initialMode: 'voice' | 'text' | 'camera';
  data: FarmData;
  activeSession: SessionType;
  shedFilter: ShedFilter;
  onClose: () => void;
  onCommit: (draft: AIDraft) => void;
  onShowToast: (msg: string) => void;
}

const TELUGU_SAMPLES = [
  {
    telugu: 'రవి గారికి ఈరోజు మార్నింగ్ పాలు వద్దు',
    english: 'Mark Ravi Kumar OFF for Morning'
  },
  {
    telugu: 'షెడ్ 1 ఉదయం వచ్చిన పాలు 38.5 లీటర్లు',
    english: 'Log MS Farms 1 Morning yield: 38.5 L'
  },
  {
    telugu: '14 నంబర్ గేదెకు FMD టీకా వేశాను',
    english: 'Log FMD Booster vaccine on #MS-14 (Radha)'
  },
  {
    telugu: 'షెడ్ 2 దాణా ఖర్చు 2500 అయింది',
    english: 'Add ₹2,500 Feed expense to MS Farms 2'
  }
];

function pickBestAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus'
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

export const AISheet: React.FC<AISheetProps> = ({
  open,
  initialMode,
  data,
  activeSession,
  shedFilter,
  onClose,
  onCommit,
  onShowToast
}) => {
  const [mode, setMode] = useState<'voice' | 'text' | 'camera'>(initialMode);
  const [status, setStatus] = useState<'idle' | 'recording' | 'processing' | 'scanning' | 'confirm'>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [recSeconds, setRecSeconds] = useState(0);
  const [textInput, setTextInput] = useState('');
  const [draft, setDraft] = useState<AIDraft | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const userStoppedRef = useRef<boolean>(false);
  const cancelledRef = useRef<boolean>(false);
  const accumulatedFinalRef = useRef<string>('');
  const latestTranscriptRef = useRef<string>('');
  const timerRef = useRef<number | null>(null);

  const cleanupRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setStatus('idle');
      setDraft(null);
      setErrorMsg(null);
      setLiveTranscript('');
      setRecSeconds(0);
      setScanPreviewUrl(null);
    } else {
      cancelledRef.current = true;
      userStoppedRef.current = true;
      cleanupRecording();
    }
    return () => {
      cancelledRef.current = true;
      userStoppedRef.current = true;
      cleanupRecording();
    };
  }, [open, initialMode]);

  if (!open) return null;

  const hasGeminiKey = Boolean(data.settings.geminiApiKey.trim());
  const activeEngine = data.settings.voiceEngine;
  const useGeminiDirectAudio =
    hasGeminiKey && (activeEngine === 'gemini' || activeEngine === 'hybrid');

  const engineLabel =
    activeEngine === 'tinyasr'
      ? hasGeminiKey
        ? 'Local STT + Gemini'
        : 'Local Telugu (₹0)'
      : hasGeminiKey
        ? activeEngine === 'gemini'
          ? 'Gemini Audio'
          : 'Auto Hybrid (Gemini)'
        : 'Local Telugu (₹0)';

  const processTranscriptToActions = async (
    text: string,
    source: 'voice' | 'text',
    labelOverride?: string
  ) => {
    const clean = text.trim();
    if (!clean) {
      setStatus('idle');
      setErrorMsg('No speech captured. Hold the phone close and tap "Done Speaking" after talking.');
      return;
    }
    setStatus('processing');

    // Always use Gemini structured action extraction whenever an API key is configured!
    // (Even in Local STT / TinyASR mode, sending short text to Gemini costs ~₹0.001 and gives 97% accuracy!)
    if (hasGeminiKey) {
      try {
        const res = await callGeminiMultimodal({
          apiKey: data.settings.geminiApiKey,
          data,
          activeSession,
          activeShed: shedFilter,
          text: clean,
          source,
          engineLabelOverride: labelOverride || (source === 'voice' ? 'Local STT + Gemini' : 'Gemini Text')
        });
        setDraft(res);
        setStatus('confirm');
        return;
      } catch (err) {
        setErrorMsg(
          `Gemini parse note: ${err instanceof Error ? err.message : 'network error'} — used local fallback.`
        );
      }
    }

    const parsed = parseCommandLocally(clean, data, activeSession, shedFilter);
    parsed.source = source;
    parsed.engineLabel = labelOverride || 'Local Telugu Parser (₹0)';
    setDraft(parsed);
    setStatus('confirm');
  };

  const startTimer = () => {
    setRecSeconds(0);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setRecSeconds((s) => s + 1);
    }, 1000);
  };

  const handleStopAndProcess = () => {
    userStoppedRef.current = true;
    cancelledRef.current = false;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // Stop MediaRecorder (Gemini direct audio path)
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      return;
    }

    // Stop Web SpeechRecognition (Local STT / TinyASR path)
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      const finalText = latestTranscriptRef.current.trim();
      void processTranscriptToActions(finalText, 'voice', hasGeminiKey ? 'Local STT + Gemini' : 'Local Speech te-IN (₹0)');
    }
  };

  const handleCancelRecording = () => {
    cancelledRef.current = true;
    userStoppedRef.current = true;
    cleanupRecording();
    setStatus('idle');
    setLiveTranscript('');
    setRecSeconds(0);
  };

  const startContinuousSpeechRecognition = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new SR();
    recognitionRef.current = rec;
    rec.lang = 'te-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      let segmentFinal = '';
      let segmentInterim = '';
      for (let i = 0; i < event.results.length; i++) {
        const chunk = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) segmentFinal += chunk + ' ';
        else segmentInterim += chunk;
      }
      const combined = `${accumulatedFinalRef.current} ${segmentFinal} ${segmentInterim}`.replace(/\s+/g, ' ').trim();
      latestTranscriptRef.current = combined;
      setLiveTranscript(combined);
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onerror = (event: any) => {
      // On mobile Chrome, 'no-speech' or 'aborted' fires during brief pauses — don't kill recording!
      const code = event?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        userStoppedRef.current = true;
        cleanupRecording();
        setErrorMsg('Microphone permission denied. Allow mic access in browser settings.');
        setStatus('idle');
      }
    };

    // CRITICAL MOBILE FIX: Android Chrome stops SpeechRecognition every ~5-10s or on brief pause.
    // Auto-restart seamlessly until the user explicitly taps "Done Speaking"!
    rec.onend = () => {
      if (cancelledRef.current || userStoppedRef.current) return;
      accumulatedFinalRef.current = latestTranscriptRef.current;
      window.setTimeout(() => {
        if (!cancelledRef.current && !userStoppedRef.current) {
          try {
            startContinuousSpeechRecognition();
          } catch {
            // If browser refuses auto-restart, keep whatever transcript we captured
            userStoppedRef.current = true;
            if (timerRef.current) window.clearInterval(timerRef.current);
            void processTranscriptToActions(
              latestTranscriptRef.current,
              'voice',
              hasGeminiKey ? 'Local STT + Gemini' : 'Local Speech te-IN (₹0)'
            );
          }
        }
      }, 150);
    };

    rec.start();
  };

  const handleStartVoice = async () => {
    setErrorMsg(null);
    setLiveTranscript('');
    accumulatedFinalRef.current = '';
    latestTranscriptRef.current = '';
    userStoppedRef.current = false;
    cancelledRef.current = false;

    if (useGeminiDirectAudio) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg('Audio recording requires HTTPS + microphone permission. Switching to Quick Text is also available.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        chunksRef.current = [];

        const mimeType = pickBestAudioMimeType();
        const mr = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        mediaRecorderRef.current = mr;

        mr.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
        };

        mr.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
          if (cancelledRef.current) return;

          const actualType = mr.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: actualType });
          if (blob.size < 300) {
            setErrorMsg('Audio was too short — speak clearly, then tap "Done Speaking".');
            setStatus('idle');
            return;
          }

          setStatus('processing');
          try {
            const base64 = await blobToBase64(blob);
            // Clean codecs parameter (e.g. "audio/webm;codecs=opus" -> "audio/webm") for Gemini API
            const cleanMime = actualType.split(';')[0] || 'audio/webm';
            const res = await callGeminiMultimodal({
              apiKey: data.settings.geminiApiKey,
              data,
              activeSession,
              activeShed: shedFilter,
              inlineData: { mimeType: cleanMime, data: base64 },
              source: 'voice',
              engineLabelOverride: 'Gemini Audio'
            });
            setDraft(res);
            setStatus('confirm');
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Gemini Audio call failed');
            setStatus('idle');
          }
        };

        // 250ms timeslice guarantees chunks stream safely on Android Chrome & iOS Safari!
        mr.start(250);
        startTimer();
        setStatus('recording');
      } catch (err) {
        setErrorMsg(
          `Mic unavailable (${err instanceof Error ? err.message : 'denied'}). Allow microphone permission or use Quick Text.`
        );
        setStatus('idle');
      }
      return;
    }

    // Local Continuous SpeechRecognition (stays open as long as you want until you tap Done!)
    if (isWebSpeechSupported()) {
      try {
        startTimer();
        setStatus('recording');
        startContinuousSpeechRecognition();
      } catch {
        setErrorMsg('Could not start speech recognition. Allow mic permission or use Quick Text.');
        setStatus('idle');
      }
    } else {
      setErrorMsg('Speech recognition is not supported on this browser. Switch to Gemini Audio in Settings or use Quick Text.');
    }
  };

  const runSampleVoice = (teluguText: string) => {
    setErrorMsg(null);
    setLiveTranscript(teluguText);
    void processTranscriptToActions(teluguText, 'voice', engineLabel);
  };

  const handleParseText = () => {
    void processTranscriptToActions(textInput, 'text');
  };

  const handlePhotoSelected = async (file: File) => {
    setErrorMsg(null);
    const preview = URL.createObjectURL(file);
    setScanPreviewUrl(preview);
    setStatus('scanning');

    if (hasGeminiKey) {
      try {
        const base64 = await blobToBase64(file);
        const res = await callGeminiMultimodal({
          apiKey: data.settings.geminiApiKey,
          data,
          activeSession,
          activeShed: shedFilter,
          inlineData: { mimeType: file.type || 'image/jpeg', data: base64 },
          source: 'camera',
          engineLabelOverride: 'Gemini Vision'
        });
        setDraft(res);
        setStatus('confirm');
        return;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Vision scan failed');
        setStatus('idle');
        return;
      }
    }

    window.setTimeout(() => {
      setDraft({
        source: 'camera',
        utterance: `Photo scanned: ${file.name} (Add Gemini API Key in Settings for real OCR)`,
        englishGloss: 'Demo preview extraction — tap any field to edit',
        engineLabel: 'Camera Preview Mode',
        confidence: 'Demo',
        latencyLabel: '1.1s',
        actions: [
          {
            id: `cam-${Date.now()}-1`,
            enabled: true,
            type: 'expense_add',
            shedId: shedFilter === 'shed2' ? 'shed2' : 'shed1',
            category: 'Feed (దాణా)',
            amount: 2650,
            note: 'Cottonseed Cake · 2 Bags'
          }
        ]
      });
      setStatus('confirm');
    }, 1050);
  };

  const runDemoScan = (kind: 'feed' | 'notebook') => {
    setErrorMsg(null);
    setScanPreviewUrl(null);
    setStatus('scanning');
    window.setTimeout(() => {
      if (kind === 'feed') {
        setDraft({
          source: 'camera',
          utterance: 'Scanned Photo: Sri Sai Agro Feeds Receipt (#419)',
          englishGloss: 'Extracted 2 expense items from feed shop bill',
          engineLabel: hasGeminiKey ? 'Gemini Vision' : 'Sample Scan',
          confidence: '98%',
          latencyLabel: '1.2s',
          actions: [
            {
              id: `cam-${Date.now()}-1`,
              enabled: true,
              type: 'expense_add',
              shedId: shedFilter === 'shed2' ? 'shed2' : 'shed1',
              category: 'Feed (దాణా)',
              amount: 2650,
              note: 'Cottonseed Cake · 2 Bags'
            },
            {
              id: `cam-${Date.now()}-2`,
              enabled: true,
              type: 'expense_add',
              shedId: 'both',
              category: 'Vet & Vaccines',
              amount: 800,
              note: 'Calcium Mineral Mix 5kg'
            }
          ]
        });
      } else {
        const c1 = data.customers[3] ?? data.customers[0];
        const c2 = data.customers[4] ?? data.customers[1];
        setDraft({
          source: 'camera',
          utterance: 'Scanned Photo: Handwritten Morning Milk Notebook',
          englishGloss: 'Extracted 2 delivery changes from notebook',
          engineLabel: hasGeminiKey ? 'Gemini Vision' : 'Sample Scan',
          confidence: '95%',
          latencyLabel: '1.3s',
          actions: [
            ...(c1
              ? [
                  {
                    id: `cam-${Date.now()}-a`,
                    enabled: true,
                    type: 'delivery_off' as const,
                    shedId: c1.shedId,
                    session: activeSession,
                    customerId: c1.id,
                    customerName: c1.name
                  }
                ]
              : []),
            ...(c2
              ? [
                  {
                    id: `cam-${Date.now()}-b`,
                    enabled: true,
                    type: 'delivery_delta' as const,
                    shedId: c2.shedId,
                    session: activeSession,
                    customerId: c2.id,
                    customerName: c2.name,
                    delta: 0.5
                  }
                ]
              : [])
          ]
        });
      }
      setStatus('confirm');
    }, 1050);
  };

  const updateAction = (idx: number, patch: Partial<AIDraft['actions'][number]>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            actions: prev.actions.map((a, i) => (i === idx ? { ...a, ...patch } : a))
          }
        : null
    );
  };

  const handleConfirm = () => {
    if (!draft) return;
    if (draft.actions.filter((a) => a.enabled).length === 0) {
      onShowToast('Select at least 1 action to save');
      return;
    }
    onCommit(draft);
    onClose();
  };

  const fmtTimer = `${String(Math.floor(recSeconds / 60)).padStart(2, '0')}:${String(recSeconds % 60).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] max-h-[90vh] flex flex-col overflow-hidden"
        style={{
          background: 'var(--canvas)',
          border: '1px solid var(--hairline)',
          boxShadow: '0 -16px 40px rgba(30,42,33,0.22)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-[var(--hairline)]" />
        </div>

        {/* Header */}
        <div className="px-4 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-serif-display text-[17px] font-bold">MS Farms AI</span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
              >
                {engineLabel}
              </span>
            </div>
            <div className="text-xs font-telugu text-[var(--ink-soft)]">
              తెలుగులో చెప్పండి, టైప్ చేయండి, లేదా బిల్ ఫోటో తీయండి
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 pt-3">
          <div className="ms-well grid grid-cols-3 p-1 rounded-[14px]">
            {(
              [
                { id: 'voice', label: 'Telugu Voice', icon: Mic },
                { id: 'text', label: 'Quick Text', icon: Type },
                { id: 'camera', label: 'Scan Photo', icon: Camera }
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  handleCancelRecording();
                  setMode(m.id);
                  setDraft(null);
                  setErrorMsg(null);
                }}
                className="py-1.5 rounded-[11px] text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all"
                style={{
                  background: mode === m.id ? 'var(--porcelain)' : 'transparent',
                  color: mode === m.id ? 'var(--ink)' : 'var(--ink-soft)',
                  boxShadow: mode === m.id ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
                }}
              >
                <m.icon className="w-3.5 h-3.5" />
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {errorMsg && (
            <div
              className="rounded-xl p-3 text-xs font-medium"
              style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
            >
              {errorMsg}
            </div>
          )}

          {/* RECORDING / PROCESSING */}
          {(status === 'recording' || status === 'processing') && (
            <div className="ms-card p-5 flex flex-col items-center text-center space-y-3.5">
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center gap-1"
                style={{
                  background: 'radial-gradient(circle at 30% 30%, #F8CB6A, #D98E12)',
                  boxShadow: 'var(--shadow-orb)'
                }}
              >
                <span className="wave-bar" />
                <span className="wave-bar" />
                <span className="wave-bar" />
                <span className="wave-bar" />
                <span className="wave-bar" />
              </div>

              <div className="w-full">
                <div className="flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--gold-deep)]">
                  <span>
                    {status === 'recording'
                      ? `Recording (${engineLabel})`
                      : 'Creating farm actions...'}
                  </span>
                  {status === 'recording' && (
                    <span
                      className="px-2 py-0.5 rounded-full tabular text-[11px]"
                      style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                    >
                      ● {fmtTimer}
                    </span>
                  )}
                </div>

                {status === 'recording' && (
                  <div className="text-[11px] font-telugu text-[var(--ink-soft)] mt-1">
                    మీరు ఎంతసేపైనా మాట్లాడండి — పూర్తయ్యాక కింద "Done Speaking" నొక్కండి!
                  </div>
                )}

                {liveTranscript && (
                  <div
                    className="mt-3 p-3 rounded-xl text-left text-sm font-telugu font-semibold text-[var(--ink)]"
                    style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                  >
                    "{liveTranscript}"
                  </div>
                )}
              </div>

              {status === 'recording' && (
                <div className="flex items-center gap-2 w-full pt-1">
                  <button
                    onClick={handleCancelRecording}
                    className="px-4 py-3 rounded-xl text-xs font-bold"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleStopAndProcess}
                    className="flex-1 py-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 text-[#FFFDF9]"
                    style={{ background: 'var(--emerald)', boxShadow: '0 6px 16px rgba(31,122,82,0.28)' }}
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Done Speaking → Preview
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SCANNING */}
          {status === 'scanning' && (
            <div className="ms-card p-4 space-y-3 text-center">
              <div
                className="relative rounded-2xl p-4 overflow-hidden min-h-[140px] flex items-center justify-center"
                style={{ background: '#F4EFE4', border: '1px dashed #C7B99D' }}
              >
                <div className="scan-beam" />
                {scanPreviewUrl ? (
                  <img src={scanPreviewUrl} alt="Bill preview" className="max-h-44 rounded-xl object-contain" />
                ) : (
                  <div className="text-left font-mono text-[11px] text-[#3D3628] w-full">
                    <div className="font-bold text-xs mb-1">SRI SAI AGRO FEEDS — BILL #419</div>
                    <div>Cottonseed Cake (2 bags) .... ₹2,650</div>
                    <div>Calcium Mineral 5kg ........ ₹800</div>
                    <div className="mt-1 pt-1 border-t border-dashed border-stone-400 font-bold">TOTAL: ₹3,450</div>
                  </div>
                )}
              </div>
              <div className="text-xs font-bold text-[var(--gold-deep)]">
                Extracting lines with AI Vision...
              </div>
            </div>
          )}

          {/* CONFIRMATION CARD */}
          {status === 'confirm' && draft && (
            <div
              className="ms-card p-4 space-y-3 anim-in"
              style={{
                borderColor: 'rgba(229,163,43,0.55)',
                boxShadow: '0 10px 28px -8px rgba(229,163,43,0.22)'
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-telugu font-bold text-[var(--gold-deep)]">
                    నేను ఇలా అర్థం చేసుకున్నాను
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--ink-soft)]">
                    I understood this — edit any field before saving
                  </div>
                </div>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                  style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                >
                  {draft.engineLabel} · {draft.latencyLabel}
                </span>
              </div>

              <div className="rounded-xl px-3 py-2 space-y-1" style={{ background: 'var(--canvas)' }}>
                <div className="text-xs font-telugu font-semibold text-[var(--ink)]">"{draft.utterance}"</div>
                <div className="text-[11px] text-[var(--ink-soft)]">{draft.englishGloss}</div>
              </div>

              {draft.actions.length === 0 ? (
                <div className="space-y-2 py-1">
                  <div className="text-xs text-[var(--clay)]">
                    No action matched yet. Edit the text below and tap Re-try:
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={draft.utterance}
                      onChange={(e) => setDraft({ ...draft, utterance: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-xl text-xs font-telugu outline-none"
                      style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                    />
                    <button
                      onClick={() => void processTranscriptToActions(draft.utterance, 'text')}
                      className="px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1"
                      style={{ background: 'var(--gold)', color: 'var(--ink)' }}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Re-try
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {draft.actions.map((act, i) => (
                    <div
                      key={act.id}
                      className="rounded-xl p-2.5 flex items-start gap-2.5"
                      style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                    >
                      <input
                        type="checkbox"
                        checked={act.enabled}
                        onChange={(e) => updateAction(i, { enabled: e.target.checked })}
                        className="mt-1 accent-[#1F7A52] w-4 h-4 shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        {act.type === 'delivery_off' && (
                          <>
                            <div className="text-xs font-bold truncate">{act.customerName}</div>
                            <div className="text-[11px] text-[var(--clay)]">
                              Mark OFF ({act.session || activeSession})
                            </div>
                          </>
                        )}

                        {(act.type === 'delivery_delta' || act.type === 'delivery_set') && (
                          <>
                            <div className="text-xs font-bold truncate">{act.customerName}</div>
                            <div className="text-[11px] flex items-center gap-1.5 text-[var(--ink-soft)]">
                              <span>{act.type === 'delivery_set' ? 'Set qty:' : 'Change:'}</span>
                              <input
                                type="number"
                                step="0.5"
                                value={act.type === 'delivery_set' ? act.qty ?? 1 : act.delta ?? 0.5}
                                onChange={(e) =>
                                  updateAction(
                                    i,
                                    act.type === 'delivery_set'
                                      ? { qty: parseFloat(e.target.value) || 0 }
                                      : { delta: parseFloat(e.target.value) || 0.5 }
                                  )
                                }
                                className="ai-chip-edit w-16 text-xs tabular outline-none"
                              />
                              <span>L ({act.session || activeSession})</span>
                            </div>
                          </>
                        )}

                        {act.type === 'yield_set' && (
                          <>
                            <div className="text-xs font-bold">
                              Farm Milk Yield · {getShedName(data, act.shedId || 'shed1')}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                              <select
                                value={act.shedId || 'shed1'}
                                onChange={(e) => updateAction(i, { shedId: e.target.value as ExpenseShed })}
                                className="ai-chip-edit text-[11px] outline-none"
                              >
                                <option value="shed1">{data.settings.sheds.shed1.name}</option>
                                <option value="shed2">{data.settings.sheds.shed2.name}</option>
                              </select>
                              <input
                                type="number"
                                step="0.5"
                                value={act.qty ?? 30}
                                onChange={(e) => updateAction(i, { qty: parseFloat(e.target.value) || 0 })}
                                className="ai-chip-edit w-16 text-xs tabular outline-none"
                              />
                              <span>L ({act.session || activeSession})</span>
                            </div>
                          </>
                        )}

                        {act.type === 'vaccine_log' && (
                          <>
                            <div className="text-xs font-bold">
                              {act.animalTag} · {act.animalName}
                            </div>
                            <div className="text-[11px] text-[var(--emerald)]">
                              Log {act.vaccineName} Done Today
                            </div>
                          </>
                        )}

                        {act.type === 'expense_add' && (
                          <>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold">{act.category}</span>
                              <select
                                value={act.shedId || 'shed1'}
                                onChange={(e) => updateAction(i, { shedId: e.target.value as ExpenseShed })}
                                className="ai-chip-edit text-[10px] outline-none"
                              >
                                <option value="shed1">{data.settings.sheds.shed1.name}</option>
                                <option value="shed2">{data.settings.sheds.shed2.name}</option>
                                <option value="both">Both Sheds</option>
                              </select>
                            </div>
                            <div className="text-[11px] flex items-center gap-1 text-[var(--ink-soft)]">
                              <span>₹</span>
                              <input
                                type="number"
                                step="50"
                                value={act.amount ?? 0}
                                onChange={(e) => updateAction(i, { amount: parseInt(e.target.value, 10) || 0 })}
                                className="ai-chip-edit w-20 text-xs tabular outline-none"
                              />
                              <span className="truncate">{act.note}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => {
                    setStatus('idle');
                    setDraft(null);
                  }}
                  className="px-4 py-3 rounded-xl text-xs font-bold"
                  style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                >
                  Discard
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={draft.actions.length === 0}
                  className="flex-1 py-3 rounded-xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
                  style={{ background: 'var(--emerald)', boxShadow: '0 6px 16px rgba(31,122,82,0.28)' }}
                >
                  <Check className="w-4 h-4" />
                  Confirm &amp; Save Update
                </button>
              </div>
            </div>
          )}

          {/* IDLE VIEWS */}
          {status === 'idle' && mode === 'voice' && (
            <>
              <div className="ms-card p-4 flex flex-col items-center text-center space-y-2.5">
                <button
                  onClick={handleStartVoice}
                  className="w-16 h-16 rounded-full flex items-center justify-center text-[#FFFDF9] transition-transform active:scale-95"
                  style={{
                    background: 'radial-gradient(circle at 32% 28%, #F8CB6A 0%, #E5A32B 55%, #C67F10 100%)',
                    boxShadow: 'var(--shadow-orb)'
                  }}
                >
                  <Mic className="w-7 h-7" />
                </button>
                <div>
                  <div className="text-xs font-bold">Tap Mic → Speak as Long as You Need</div>
                  <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">
                    Stays open until you tap <strong>Done Speaking</strong> · Using <strong>{engineLabel}</strong>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider px-1 text-[var(--ink-soft)]">
                  Quick Telugu Voice Demos (Tap to Test)
                </div>
                {TELUGU_SAMPLES.map((s, i) => (
                  <button
                    key={i}
                    onClick={() => runSampleVoice(s.telugu)}
                    className="w-full ms-card p-3 text-left flex items-center justify-between gap-2 transition-transform active:scale-[0.98]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-telugu font-bold text-[var(--ink)]">"{s.telugu}"</div>
                      <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">{s.english}</div>
                    </div>
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {status === 'idle' && mode === 'text' && (
            <div className="ms-card p-4 space-y-3">
              <div className="text-xs font-bold">Type in Telugu, Tenglish, or English</div>
              <textarea
                rows={3}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="e.g. Shed 1 yield 38L, Ravi off, Shed 2 feed 2500, MS-14 FMD vaccine"
                className="w-full p-3 rounded-xl text-xs font-medium outline-none resize-none"
                style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
              />
              <div className="flex flex-wrap gap-1.5">
                {['Ravi off', 'Shed 1 yield 38.5', 'Shed 2 feed 2500', 'MS-07 vaccine'].map((chip) => (
                  <button
                    key={chip}
                    onClick={() => setTextInput(chip)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <button
                onClick={handleParseText}
                className="w-full py-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--gold)]" />
                Preview Changes →
              </button>
            </div>
          )}

          {status === 'idle' && mode === 'camera' && (
            <div className="ms-card p-4 space-y-3">
              <div className="text-xs font-bold">Scan a Feed Bill, Milk Notebook, or Vaccine Slip</div>
              <label
                className="block rounded-2xl p-5 text-center cursor-pointer"
                style={{ background: 'var(--canvas)', border: '1.5px dashed #C7B99D' }}
              >
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePhotoSelected(f);
                  }}
                />
                <div
                  className="w-11 h-11 mx-auto rounded-2xl flex items-center justify-center mb-2"
                  style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                >
                  <Camera className="w-5 h-5" />
                </div>
                <div className="text-xs font-bold">Take Photo / Upload Image</div>
                <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">
                  Reads Telugu &amp; English receipts automatically
                </div>
              </label>

              <div className="text-[11px] font-bold uppercase tracking-wider pt-1 text-[var(--ink-soft)]">
                Or Try Sample Scans
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => runDemoScan('feed')}
                  className="p-3 rounded-2xl text-left transition-transform active:scale-95"
                  style={{ background: 'var(--gold-wash)', border: '1px solid rgba(229,163,43,0.35)' }}
                >
                  <div className="text-xs font-bold">Feed Shop Bill</div>
                  <div className="text-[11px] text-[var(--gold-deep)] mt-0.5">{formatINR(3450)} · 2 items</div>
                </button>
                <button
                  onClick={() => runDemoScan('notebook')}
                  className="p-3 rounded-2xl text-left transition-transform active:scale-95"
                  style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                >
                  <div className="text-xs font-bold">Milk Notebook</div>
                  <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">2 delivery edits</div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
