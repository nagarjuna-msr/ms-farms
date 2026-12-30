import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  MessageSquare,
  Mic,
  RotateCcw,
  Send,
  Volume2,
  X,
  Zap
} from 'lucide-react';
import type { AIDraft, ExpenseShed, FarmData, FarmSettings, SessionType, ShedFilter } from '../types';
import {
  blobToBase64,
  callGeminiDecision2,
  callGeminiMultimodal,
  isWebSpeechSupported,
  parseCommandLocally,
  type ChatTurn
} from '../services/aiService';
import { currentMonthISO } from '../data/seed';
import {
  formatINR,
  getHerdVaccineSummary,
  getMonthlyFinances,
  getSessionStats,
  getShedName
} from '../utils/farmMath';

interface AISheetProps {
  open: boolean;
  initialMode: 'voice' | 'text' | 'camera';
  data: FarmData;
  activeDate: string;
  activeSession: SessionType;
  shedFilter: ShedFilter;
  onClose: () => void;
  onCommit: (draft: AIDraft) => void;
  onUpdateSettings: (patch: Partial<FarmSettings>) => void;
  onShowToast: (msg: string) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  voiceDuration?: string;
  draft?: AIDraft;
  actionStatus?: 'pending' | 'saved' | 'discarded' | 'superseded';
  savedSummary?: string;
  engineLabel?: string;
  latencyLabel?: string;
  time: string;
}

const CHAT_STORAGE_KEY = 'ms_farms_chat_v2';
const MAX_CHAT_HISTORY = 12; // 6 user + 6 assistant pairs

const QUICK_PROMPTS = [
  { label: 'ఈరోజు ఫామ్ సమ్మరీ చెప్పు', sub: 'Ask live summary', isQuestion: true },
  { label: 'షెడ్ 1 ఉదయం పాలు 38.5L', sub: 'Log Shed 1 yield', isQuestion: false },
  { label: 'రవి గారికి ఈరోజు పాలు వద్దు', sub: 'Mark Ravi OFF', isQuestion: false },
  { label: 'షెడ్ 2 దాణా ఖర్చు 2500', sub: 'Log Feed expense', isQuestion: false }
];

function pickBestAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

function loadChat(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(-MAX_CHAT_HISTORY);
    }
  } catch {
    // ignore
  }
  return [];
}

function nowStr(): string {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function speakTelugu(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const clean = text.replace(/\*\*/g, '');
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'te-IN';
    u.rate = 1.0;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore
  }
}

function renderRichText(text: string) {
  // Support **bold** segments cleanly without dangerouslySetInnerHTML
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-[var(--ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const AISheet: React.FC<AISheetProps> = ({
  open,
  initialMode,
  data,
  activeDate,
  activeSession,
  shedFilter,
  onClose,
  onCommit,
  onUpdateSettings,
  onShowToast
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(loadChat);
  const [fastResult, setFastResult] = useState<{
    draft: AIDraft;
    status: 'pending' | 'saved' | 'discarded';
  } | null>(null);
  const [inputText, setInputText] = useState('');
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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

  const hasGeminiKey = Boolean(data.settings.geminiApiKey.trim());
  const isChatMode = Boolean(data.settings.toggles.aiReplyEnabled);
  const useDecisionsRouter = data.settings.toggles.useDecisionsRouter !== false;
  const activeEngine = data.settings.voiceEngine;
  const useGeminiDirectAudio =
    hasGeminiKey && (activeEngine === 'gemini' || activeEngine === 'hybrid');

  // Live snapshot summary strip for Chat mode
  const todayStats = getSessionStats(data, activeDate, activeSession, shedFilter);
  const monthFin = getMonthlyFinances(data, currentMonthISO(), shedFilter);
  const vacSummary = getHerdVaccineSummary(data, shedFilter);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-MAX_CHAT_HISTORY)));
    } catch {
      // ignore
    }
  }, [messages]);

  useEffect(() => {
    if (open && isChatMode) {
      window.setTimeout(() => canvasEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  }, [open, isChatMode, messages.length, busyLabel]);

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
      setErrorMsg(null);
      setBusyLabel(null);
      if (initialMode === 'camera') {
        window.setTimeout(() => fileInputRef.current?.click(), 200);
      }
    } else {
      cancelledRef.current = true;
      userStoppedRef.current = true;
      cleanupRecording();
      setRecording(false);
      setLiveTranscript('');
    }
    return () => {
      cancelledRef.current = true;
      userStoppedRef.current = true;
      cleanupRecording();
    };
  }, [open, initialMode]);

  if (!open) return null;

  const setModeChat = (chatOn: boolean) => {
    onUpdateSettings({ toggles: { ...data.settings.toggles, aiReplyEnabled: chatOn } });
    setErrorMsg(null);
    if (chatOn) setFastResult(null);
  };

  const handleClearChat = () => {
    setMessages([]);
    localStorage.removeItem(CHAT_STORAGE_KEY);
    onShowToast('కొత్త సంభాషణ మొదలైంది · New chat started');
  };

  const getGeminiChatHistory = (): ChatTurn[] => {
    return messages.slice(-6).map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      text:
        m.role === 'user'
          ? m.text
          : `${m.text}${m.draft?.englishGloss ? ` [${m.draft.englishGloss}]` : ''}`
    }));
  };

  // ==================== UNIFIED MESSAGE SUBMISSION ====================
  const handleSendText = async (rawText: string, source: 'voice' | 'text', voiceDur?: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    setErrorMsg(null);
    setInputText('');

    if (isChatMode) {
      // CHAT ON: Append user bubble immediately & supersede any old pending cards
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: clean,
        voiceDuration: voiceDur,
        time: nowStr()
      };
      setMessages((prev) =>
        [
          ...prev.map((m) =>
            m.actionStatus === 'pending' ? { ...m, actionStatus: 'superseded' as const } : m
          ),
          userMsg
        ].slice(-MAX_CHAT_HISTORY)
      );
      setBusyLabel('ఆలోచిస్తున్నాను...');

      let res: AIDraft;
      if (hasGeminiKey) {
        try {
          res = await callGeminiMultimodal({
            apiKey: data.settings.geminiApiKey,
            data,
            activeDate,
            activeSession,
            activeShed: shedFilter,
            text: clean,
            source,
            includeReply: true,
            chatHistory: getGeminiChatHistory(),
            engineLabelOverride: 'Telugu Chat AI'
          });
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Network error — using offline assistant');
          res = parseCommandLocally(clean, data, activeSession, shedFilter);
        }
      } else {
        res = parseCommandLocally(clean, data, activeSession, shedFilter);
      }

      setBusyLabel(null);
      const replyText =
        res.assistantReply ||
        (res.actions.length > 0
          ? `సరే అండి! కింద ఉన్న వివరాలు చెక్ చేసి Confirm కొట్టండి.`
          : res.englishGloss);

      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        draft: res.actions.length > 0 ? res : undefined,
        actionStatus: res.actions.length > 0 ? 'pending' : undefined,
        engineLabel: res.engineLabel,
        latencyLabel: res.latencyLabel,
        time: nowStr()
      };
      setMessages((prev) => [...prev, botMsg].slice(-MAX_CHAT_HISTORY));
      return;
    }

    // FAST ACTION MODE (Chat OFF): Decision-2 Smart Router first (0 output tokens · ~0.5s)!
    setFastResult(null);
    setBusyLabel(useDecisionsRouter && hasGeminiKey ? 'Decision-2 విశ్లేషిస్తోంది...' : 'ప్రాసెస్ అవుతోంది...');

    let res: AIDraft | null = null;
    if (hasGeminiKey && useDecisionsRouter) {
      try {
        const dec = await callGeminiDecision2({
          apiKey: data.settings.geminiApiKey,
          data,
          activeDate,
          activeSession,
          activeShed: shedFilter,
          text: clean,
          source
        });
        if (dec.handled && dec.draft) res = dec.draft;
      } catch {
        // escalate cleanly
      }
    }

    if (!res && hasGeminiKey) {
      try {
        setBusyLabel('Gemini Smart Escalation...');
        res = await callGeminiMultimodal({
          apiKey: data.settings.geminiApiKey,
          data,
          activeDate,
          activeSession,
          activeShed: shedFilter,
          text: clean,
          source,
          includeReply: false,
          engineLabelOverride: 'Smart Escalation'
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Network error — used local parser');
      }
    }

    if (!res) {
      res = parseCommandLocally(clean, data, activeSession, shedFilter);
    }

    setBusyLabel(null);
    setFastResult({ draft: res, status: 'pending' });
  };

  // ==================== VOICE RECORDING (CONTINUOUS · MANUAL STOP) ====================
  const startTimer = () => {
    setRecSeconds(0);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const startContinuousSpeech = () => {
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
      let segFinal = '';
      let segInterim = '';
      for (let i = 0; i < event.results.length; i++) {
        const chunk = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) segFinal += chunk + ' ';
        else segInterim += chunk;
      }
      const combined = `${accumulatedFinalRef.current} ${segFinal} ${segInterim}`.replace(/\s+/g, ' ').trim();
      latestTranscriptRef.current = combined;
      setLiveTranscript(combined);
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onerror = (event: any) => {
      if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
        userStoppedRef.current = true;
        cleanupRecording();
        setRecording(false);
        setErrorMsg('మైక్ పర్మిషన్ ఇవ్వండి · Allow microphone access in browser settings.');
      }
    };

    rec.onend = () => {
      if (cancelledRef.current || userStoppedRef.current) return;
      accumulatedFinalRef.current = latestTranscriptRef.current;
      window.setTimeout(() => {
        if (!cancelledRef.current && !userStoppedRef.current) {
          try {
            startContinuousSpeech();
          } catch {
            // keep captured transcript ready to send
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
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('Audio recording requires HTTPS + microphone permission.');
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
          setRecording(false);
          if (cancelledRef.current) return;

          const durLabel = formatTimer(recSeconds);
          const actualType = mr.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: actualType });
          if (blob.size < 300) {
            setErrorMsg('వాయిస్ చాలా చిన్నగా ఉంది — స్పష్టంగా మాట్లాడి Send నొక్కండి.');
            return;
          }

          setBusyLabel(isChatMode ? 'తెలుగు ఆడియో వింటున్నాను...' : 'Gemini Audio ప్రాసెస్...');
          try {
            const base64 = await blobToBase64(blob);
            const cleanMime = actualType.split(';')[0] || 'audio/webm';
            const res = await callGeminiMultimodal({
              apiKey: data.settings.geminiApiKey,
              data,
              activeDate,
              activeSession,
              activeShed: shedFilter,
              inlineData: { mimeType: cleanMime, data: base64 },
              source: 'voice',
              includeReply: isChatMode,
              chatHistory: isChatMode ? getGeminiChatHistory() : undefined,
              engineLabelOverride: isChatMode ? 'Telugu Chat Audio' : 'Gemini Audio'
            });
            setBusyLabel(null);

            if (isChatMode) {
              const userMsg: ChatMessage = {
                id: `u-${Date.now()}`,
                role: 'user',
                text: res.utterance,
                voiceDuration: durLabel,
                time: nowStr()
              };
              const botMsg: ChatMessage = {
                id: `a-${Date.now() + 1}`,
                role: 'assistant',
                text:
                  res.assistantReply ||
                  (res.actions.length > 0
                    ? 'సరే అండి! కింద వివరాలు చెక్ చేసి Confirm కొట్టండి.'
                    : res.englishGloss),
                draft: res.actions.length > 0 ? res : undefined,
                actionStatus: res.actions.length > 0 ? 'pending' : undefined,
                engineLabel: res.engineLabel,
                latencyLabel: res.latencyLabel,
                time: nowStr()
              };
              setMessages((prev) =>
                [
                  ...prev.map((m) =>
                    m.actionStatus === 'pending' ? { ...m, actionStatus: 'superseded' as const } : m
                  ),
                  userMsg,
                  botMsg
                ].slice(-MAX_CHAT_HISTORY)
              );
            } else {
              setFastResult({ draft: res, status: 'pending' });
            }
          } catch (err) {
            setBusyLabel(null);
            setErrorMsg(err instanceof Error ? err.message : 'Gemini Audio call failed');
          }
        };

        mr.start(250);
        startTimer();
        setRecording(true);
      } catch {
        setErrorMsg('మైక్ పర్మిషన్ అందుబాటులో లేదు. Browser settings లో Allow చేయండి.');
      }
      return;
    }

    if (isWebSpeechSupported()) {
      try {
        startTimer();
        setRecording(true);
        startContinuousSpeech();
      } catch {
        setErrorMsg('Speech recognition failed to start. Try typing below.');
        setRecording(false);
      }
    } else {
      setErrorMsg('Speech recognition unsupported on this browser — switch to Gemini Audio in Settings or type below.');
    }
  };

  const handleStopAndSendVoice = () => {
    userStoppedRef.current = true;
    cancelledRef.current = false;
    const dur = formatTimer(recSeconds);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setRecording(false);
      const finalText = latestTranscriptRef.current.trim();
      setLiveTranscript('');
      if (!finalText) {
        setErrorMsg('వాయిస్ వినిపించలేదు — మళ్ళీ ట్రై చేయండి.');
        return;
      }
      void handleSendText(finalText, 'voice', dur);
    }
  };

  const handleCancelVoice = () => {
    cancelledRef.current = true;
    userStoppedRef.current = true;
    cleanupRecording();
    setRecording(false);
    setLiveTranscript('');
    setRecSeconds(0);
  };

  // ==================== PHOTO / BILL SCAN ====================
  const handlePhotoUpload = async (file: File) => {
    setErrorMsg(null);
    setBusyLabel('బిల్ / ఫోటో స్కాన్ చేస్తోంది...');

    let res: AIDraft;
    if (hasGeminiKey) {
      try {
        const base64 = await blobToBase64(file);
        res = await callGeminiMultimodal({
          apiKey: data.settings.geminiApiKey,
          data,
          activeDate,
          activeSession,
          activeShed: shedFilter,
          inlineData: { mimeType: file.type || 'image/jpeg', data: base64 },
          source: 'camera',
          includeReply: isChatMode,
          chatHistory: isChatMode ? getGeminiChatHistory() : undefined,
          engineLabelOverride: 'Gemini Vision'
        });
      } catch (err) {
        setBusyLabel(null);
        setErrorMsg(err instanceof Error ? err.message : 'Photo scan failed');
        return;
      }
    } else {
      res = {
        source: 'camera',
        utterance: `Photo: ${file.name} (Add Gemini Key in Settings for real OCR)`,
        englishGloss: 'Demo receipt extraction',
        assistantReply: 'బిల్ ఫోటో తీసుకున్నాను (రియల్ OCR కోసం Settings లో Gemini Key పెట్టండి).',
        engineLabel: 'Preview Scan',
        confidence: 'Demo',
        latencyLabel: '0.8s',
        actions: [
          {
            id: `cam-${Date.now()}`,
            enabled: true,
            type: 'expense_add',
            shedId: shedFilter === 'shed2' ? 'shed2' : 'shed1',
            category: 'Feed (దాణా)',
            amount: 2650,
            note: 'Feed Shop Bill'
          }
        ]
      };
    }

    setBusyLabel(null);
    if (isChatMode) {
      setMessages((prev) =>
        [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user' as const, text: `📷 ${file.name}`, time: nowStr() },
          {
            id: `a-${Date.now() + 1}`,
            role: 'assistant' as const,
            text: res.assistantReply || 'ఫోటో చదివాను అండి — కింద వివరాలు చెక్ చేసి Confirm కొట్టండి!',
            draft: res.actions.length > 0 ? res : undefined,
            actionStatus: res.actions.length > 0 ? ('pending' as const) : undefined,
            engineLabel: res.engineLabel,
            latencyLabel: res.latencyLabel,
            time: nowStr()
          }
        ].slice(-MAX_CHAT_HISTORY)
      );
    } else {
      setFastResult({ draft: res, status: 'pending' });
    }
  };

  // ==================== INLINE ACTION CARD EDIT / CONFIRM ====================
  const updateChatDraftAction = (
    msgId: string,
    actIdx: number,
    patch: Partial<AIDraft['actions'][number]>
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.draft
          ? {
              ...m,
              draft: {
                ...m.draft,
                actions: m.draft.actions.map((a, i) => (i === actIdx ? { ...a, ...patch } : a))
              }
            }
          : m
      )
    );
  };

  const confirmChatAction = (msgId: string) => {
    const msg = messages.find((m) => m.id === msgId);
    if (!msg?.draft) return;
    const enabledCount = msg.draft.actions.filter((a) => a.enabled).length;
    if (enabledCount === 0) {
      onShowToast('Select at least 1 item to save');
      return;
    }
    onCommit(msg.draft);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? { ...m, actionStatus: 'saved', savedSummary: msg.draft?.englishGloss || 'Saved' }
          : m
      )
    );
  };

  const discardChatAction = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, actionStatus: 'discarded' } : m))
    );
  };

  const confirmFastAction = () => {
    if (!fastResult) return;
    const enabledCount = fastResult.draft.actions.filter((a) => a.enabled).length;
    if (enabledCount === 0) {
      onShowToast('Select at least 1 item to save');
      return;
    }
    onCommit(fastResult.draft);
    setFastResult({ ...fastResult, status: 'saved' });
    // Auto-reset cleanly after 1.4s so rapid consecutive entries feel effortless!
    window.setTimeout(() => {
      setFastResult((cur) => (cur?.status === 'saved' ? null : cur));
    }, 1500);
  };

  const renderInlineActionCard = (
    draft: AIDraft,
    onEdit: (idx: number, patch: Partial<AIDraft['actions'][number]>) => void,
    onConfirm: () => void,
    onDiscard: () => void
  ) => (
    <div
      className="mt-2.5 rounded-[16px] overflow-hidden"
      style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
    >
      <div
        className="px-3 py-2 flex items-center justify-between border-b"
        style={{ borderColor: 'var(--hairline)', background: 'rgba(239,231,215,0.45)' }}
      >
        <span className="text-[11px] font-bold text-[var(--gold-deep)]">
          Confirm Farm Update
        </span>
        <span
          className="px-2 py-0.5 rounded-full text-[10px] font-bold"
          style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
        >
          {draft.engineLabel} · {draft.latencyLabel}
        </span>
      </div>

      <div className="p-2.5 space-y-2">
        {draft.actions.map((act, i) => (
          <div
            key={act.id}
            className="rounded-xl p-2.5 flex items-start gap-2.5"
            style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
          >
            <input
              type="checkbox"
              checked={act.enabled}
              onChange={(e) => onEdit(i, { enabled: e.target.checked })}
              className="mt-1 accent-[#1F7A52] w-4 h-4 shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-1">
              {act.type === 'delivery_off' && (
                <>
                  <div className="text-xs font-bold truncate">{act.customerName}</div>
                  <div className="text-[11px] text-[var(--clay)] font-semibold">
                    Mark OFF · {act.session || activeSession}
                  </div>
                </>
              )}

              {(act.type === 'delivery_delta' || act.type === 'delivery_set') && (
                <>
                  <div className="text-xs font-bold truncate">{act.customerName}</div>
                  <div className="text-[11px] flex items-center gap-1.5 text-[var(--ink-soft)]">
                    <span>{act.type === 'delivery_set' ? 'Set:' : 'Change:'}</span>
                    <input
                      type="number"
                      step="0.5"
                      value={act.type === 'delivery_set' ? act.qty ?? 1 : act.delta ?? 0.5}
                      onChange={(e) =>
                        onEdit(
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
                    Farm Yield · {getShedName(data, act.shedId || 'shed1')}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                    <select
                      value={act.shedId || 'shed1'}
                      onChange={(e) => onEdit(i, { shedId: e.target.value as ExpenseShed })}
                      className="ai-chip-edit text-[11px] outline-none"
                    >
                      <option value="shed1">{data.settings.sheds.shed1.name}</option>
                      <option value="shed2">{data.settings.sheds.shed2.name}</option>
                    </select>
                    <input
                      type="number"
                      step="0.5"
                      value={act.qty ?? 30}
                      onChange={(e) => onEdit(i, { qty: parseFloat(e.target.value) || 0 })}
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
                  <div className="text-[11px] text-[var(--emerald)] font-semibold">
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
                      onChange={(e) => onEdit(i, { shedId: e.target.value as ExpenseShed })}
                      className="ai-chip-edit text-[10px] outline-none"
                    >
                      <option value="shed1">{data.settings.sheds.shed1.name}</option>
                      <option value="shed2">{data.settings.sheds.shed2.name}</option>
                      <option value="both">Both</option>
                    </select>
                  </div>
                  <div className="text-[11px] flex items-center gap-1 text-[var(--ink-soft)]">
                    <span>₹</span>
                    <input
                      type="number"
                      step="50"
                      value={act.amount ?? 0}
                      onChange={(e) => onEdit(i, { amount: parseInt(e.target.value, 10) || 0 })}
                      className="ai-chip-edit w-20 text-xs tabular outline-none"
                    />
                    <span className="truncate">{act.note}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}

        <div className="flex items-center gap-2 pt-1">
          <button
            onClick={onDiscard}
            className="px-3.5 py-2.5 rounded-xl text-xs font-bold"
            style={{ background: 'var(--canvas-deep)', color: 'var(--clay)' }}
          >
            Discard
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl text-xs font-bold text-[#FFFDF9] inline-flex items-center justify-center gap-1.5 transition-transform active:scale-[0.98]"
            style={{ background: 'var(--emerald)', boxShadow: '0 4px 12px rgba(31,122,82,0.28)' }}
          >
            <Check className="w-4 h-4" />
            Confirm &amp; Save
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-[90dvh] sm:h-[85vh] rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden"
        style={{
          background: 'var(--canvas)',
          border: '1px solid var(--hairline)',
          boxShadow: '0 -16px 40px rgba(30,42,33,0.24)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ==================== SLOT 1: STICKY HEADER ==================== */}
        <div
          className="shrink-0 border-b"
          style={{
            background: 'rgba(255,253,249,0.92)',
            backdropFilter: 'blur(16px)',
            borderColor: 'var(--hairline)'
          }}
        >
          <div className="flex justify-center pt-2 pb-1">
            <div className="w-10 h-1 rounded-full bg-[var(--gold)]/45" />
          </div>

          <div className="px-3.5 pb-2.5 flex items-center justify-between gap-2">
            <span className="font-serif-display text-[15px] font-bold text-[var(--ink)] shrink-0">
              MS Farms AI
            </span>

            {/* Clean Segmented Mode Switcher: Fast (Decision-2) vs Telugu Chat */}
            <div
              className="p-0.5 rounded-full flex items-center"
              style={{ background: 'var(--canvas-deep)', border: '1px solid var(--hairline)' }}
            >
              <button
                onClick={() => setModeChat(false)}
                className="px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition-all"
                style={{
                  background: !isChatMode ? 'var(--porcelain)' : 'transparent',
                  color: !isChatMode ? 'var(--ink)' : 'var(--ink-soft)',
                  boxShadow: !isChatMode ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
                }}
              >
                <Zap className="w-3 h-3 text-[var(--gold-deep)]" />
                Fast
                <span className="text-[9px] text-[var(--emerald)] font-bold">₹0.01</span>
              </button>
              <button
                onClick={() => setModeChat(true)}
                className="px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition-all"
                style={{
                  background: isChatMode ? 'var(--porcelain)' : 'transparent',
                  color: isChatMode ? 'var(--ink)' : 'var(--ink-soft)',
                  boxShadow: isChatMode ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
                }}
              >
                <MessageSquare className="w-3 h-3 text-[var(--emerald)]" />
                <span className="font-telugu">చాట్</span>
                {isChatMode && <span className="w-1.5 h-1.5 rounded-full bg-[var(--gold)]" />}
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isChatMode && messages.length > 0 && (
                <button
                  onClick={handleClearChat}
                  className="w-8 h-8 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                  title="New Chat"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Farm Snapshot Strip (Chat Mode) */}
          {isChatMode && (
            <div
              className="px-4 py-1.5 text-[11px] font-medium flex items-center justify-between tabular"
              style={{ background: 'rgba(31,122,82,0.08)', color: 'var(--emerald)' }}
            >
              <span>
                {activeSession === 'morning' ? 'Morning' : 'Evening'}: <strong>{todayStats.delivered} L</strong>
              </span>
              <span>
                Dues: <strong>{formatINR(monthFin.totalDue)}</strong>
              </span>
              <span>
                Vaccines: <strong>{vacSummary.alertTotal} due</strong>
              </span>
            </div>
          )}
        </div>

        {/* ==================== SLOT 2: CANVAS (ALWAYS MOUNTED) ==================== */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3">
          {errorMsg && (
            <div
              className="rounded-2xl p-3 text-xs font-medium"
              style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
            >
              {errorMsg}
            </div>
          )}

          {/* ---------- MODE B: PERSISTENT TELUGU CHAT ---------- */}
          {isChatMode ? (
            <>
              {messages.length === 0 ? (
                <div className="py-6 flex flex-col items-center text-center space-y-4 anim-in">
                  <div
                    className="w-16 h-16 rounded-full flex items-center justify-center"
                    style={{
                      background: 'linear-gradient(145deg, #27382B 0%, #17221A 100%)',
                      border: '3px solid var(--gold)',
                      boxShadow: '0 8px 24px rgba(229,163,43,0.25)'
                    }}
                  >
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M12 3C12 3 6.5 9.8 6.5 14.3C6.5 17.4 8.96 20 12 20C15.04 20 17.5 17.4 17.5 14.3C17.5 9.8 12 3 12 3Z"
                        fill="#FFFDF9"
                      />
                      <path
                        d="M9.5 14.6C9.5 16 10.6 17.2 12 17.2"
                        stroke="#E5A32B"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                  <div className="space-y-1 max-w-xs">
                    <div className="font-telugu text-[15px] font-bold text-[var(--ink)]">
                      నమస్కారం! నేను మీ MS Farms అసిస్టెంట్.
                    </div>
                    <div className="font-telugu text-xs text-[var(--ink-soft)]">
                      పాలు, దాణా, బాకీలు, వ్యాక్సిన్లు — ఏదైనా తెలుగులో అడగండి లేదా చెప్పండి.
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 w-full pt-1">
                    {QUICK_PROMPTS.map((q, i) => (
                      <button
                        key={i}
                        onClick={() => void handleSendText(q.label, 'text')}
                        className="ms-card p-3 text-left transition-transform active:scale-95"
                        style={{
                          borderLeft: q.isQuestion ? '3px solid var(--gold)' : undefined
                        }}
                      >
                        <div className="font-telugu text-xs font-bold text-[var(--ink)] leading-snug">
                          {q.label}
                        </div>
                        <div className="text-[10px] text-[var(--ink-faint)] mt-1">{q.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="flex justify-end anim-in">
                      <div
                        className="max-w-[82%] rounded-[18px] rounded-br-[6px] px-3.5 py-2.5 text-[13.5px] font-telugu"
                        style={{ background: 'var(--ink)', color: 'var(--canvas)' }}
                      >
                        {m.voiceDuration && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full mb-1 bg-white/15 text-[#F8CB6A]">
                            <Mic className="w-2.5 h-2.5" />
                            {m.voiceDuration}
                          </div>
                        )}
                        <div className="whitespace-pre-line">{m.text}</div>
                        <div className="text-[9px] opacity-60 mt-1 text-right">{m.time}</div>
                      </div>
                    </div>
                  ) : (
                    <div key={m.id} className="flex justify-start anim-in">
                      <div
                        className="max-w-[90%] rounded-[18px] rounded-bl-[6px] px-3.5 py-3 shadow-sm"
                        style={{
                          background: 'var(--porcelain)',
                          border: '1px solid var(--hairline)',
                          borderLeft: '3px solid var(--gold)'
                        }}
                      >
                        <div className="text-[13.5px] font-telugu text-[var(--ink)] whitespace-pre-line leading-relaxed">
                          {renderRichText(m.text)}
                        </div>

                        {/* Inline Action Proposal Card — ONLY rendered when an action exists! */}
                        {m.draft && m.draft.actions.length > 0 && (
                          <>
                            {m.actionStatus === 'pending' &&
                              renderInlineActionCard(
                                m.draft,
                                (idx, patch) => updateChatDraftAction(m.id, idx, patch),
                                () => confirmChatAction(m.id),
                                () => discardChatAction(m.id)
                              )}

                            {m.actionStatus === 'saved' && (
                              <div
                                className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold"
                                style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
                                సేవ్ అయ్యింది · {m.savedSummary}
                              </div>
                            )}

                            {m.actionStatus === 'discarded' && (
                              <div
                                className="mt-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold"
                                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-faint)' }}
                              >
                                Discarded
                              </div>
                            )}

                            {m.actionStatus === 'superseded' && (
                              <div
                                className="mt-2 inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold opacity-65"
                                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                              >
                                సవరించబడింది (Updated below)
                              </div>
                            )}
                          </>
                        )}

                        {/* Bubble Footer: Listen + Copy + Timing */}
                        <div className="mt-2 pt-1.5 border-t border-[var(--hairline)]/60 flex items-center justify-between gap-2 text-[10px] text-[var(--ink-faint)]">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => speakTelugu(m.text)}
                              className="inline-flex items-center gap-1 font-bold text-[var(--gold-deep)]"
                            >
                              <Volume2 className="w-3 h-3" />
                              వినండి
                            </button>
                            <button
                              onClick={() => {
                                navigator.clipboard?.writeText(m.text).catch(() => {});
                                onShowToast('Copied reply');
                              }}
                              className="inline-flex items-center gap-0.5 hover:text-[var(--ink)]"
                            >
                              <Copy className="w-3 h-3" />
                              Copy
                            </button>
                          </div>
                          <span>
                            {m.engineLabel ? `${m.engineLabel} · ` : ''}
                            {m.time}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                )
              )}

              {busyLabel && (
                <div className="flex justify-start anim-in">
                  <div
                    className="rounded-2xl px-3.5 py-2.5 text-xs font-telugu font-semibold inline-flex items-center gap-2"
                    style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--gold-deep)' }}
                  >
                    <span className="w-2 h-2 rounded-full bg-[var(--gold)] animate-pulse" />
                    {busyLabel}
                  </div>
                </div>
              )}
              <div ref={canvasEndRef} />
            </>
          ) : (
            /* ---------- MODE A: FAST ACTION MODE (DECISION-2 · ₹0.008) ---------- */
            <div className="space-y-4 anim-in">
              {busyLabel ? (
                <div className="ms-card p-6 flex flex-col items-center text-center space-y-3">
                  <div
                    className="w-14 h-14 rounded-full flex items-center justify-center gap-1"
                    style={{ background: 'radial-gradient(circle, #F8CB6A, #D98E12)' }}
                  >
                    <span className="wave-bar" />
                    <span className="wave-bar" />
                    <span className="wave-bar" />
                  </div>
                  <div className="text-xs font-bold text-[var(--gold-deep)]">{busyLabel}</div>
                </div>
              ) : fastResult ? (
                <div className="space-y-3 anim-in">
                  {/* Pure Question Answer in Fast Mode (ZERO broken Confirm button!) */}
                  {fastResult.draft.actions.length === 0 ? (
                    <div
                      className="ms-card p-4 space-y-2.5"
                      style={{ borderLeft: '3px solid var(--gold)' }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[var(--gold-deep)]">
                          MS Farms Instant Answer
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                        >
                          {fastResult.draft.engineLabel} · {fastResult.draft.latencyLabel}
                        </span>
                      </div>
                      <div className="text-[13px] font-telugu whitespace-pre-line leading-relaxed text-[var(--ink)]">
                        {renderRichText(fastResult.draft.assistantReply || fastResult.draft.englishGloss)}
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-[var(--hairline)]">
                        <button
                          onClick={() =>
                            speakTelugu(fastResult.draft.assistantReply || fastResult.draft.englishGloss)
                          }
                          className="text-xs font-bold inline-flex items-center gap-1 text-[var(--gold-deep)]"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          వినండి
                        </button>
                        <button
                          onClick={() => setModeChat(true)}
                          className="text-xs font-bold text-[var(--emerald)] underline"
                        >
                          Switch to చాట్ Mode →
                        </button>
                      </div>
                    </div>
                  ) : fastResult.status === 'saved' ? (
                    <div className="ms-card p-6 text-center space-y-2">
                      <div
                        className="w-12 h-12 mx-auto rounded-full flex items-center justify-center text-[#FFFDF9]"
                        style={{ background: 'var(--emerald)' }}
                      >
                        <Check className="w-6 h-6" strokeWidth={2.6} />
                      </div>
                      <div className="text-sm font-telugu font-bold text-[var(--emerald)]">
                        సేవ్ అయ్యింది! · Saved
                      </div>
                      <div className="text-xs text-[var(--ink-soft)]">{fastResult.draft.englishGloss}</div>
                    </div>
                  ) : (
                    <div className="ms-card p-3.5 space-y-2">
                      <div className="rounded-xl px-3 py-2" style={{ background: 'var(--canvas)' }}>
                        <div className="text-xs font-telugu font-bold text-[var(--ink)]">
                          "{fastResult.draft.utterance}"
                        </div>
                        <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">
                          {fastResult.draft.englishGloss}
                        </div>
                      </div>
                      {renderInlineActionCard(
                        fastResult.draft,
                        (idx, patch) =>
                          setFastResult((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  draft: {
                                    ...prev.draft,
                                    actions: prev.draft.actions.map((a, i) =>
                                      i === idx ? { ...a, ...patch } : a
                                    )
                                  }
                                }
                              : null
                          ),
                        confirmFastAction,
                        () => setFastResult(null)
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Fast Mode Idle Centerpiece */
                <div className="py-4 flex flex-col items-center text-center space-y-4">
                  <button
                    onClick={handleStartVoice}
                    className="w-20 h-20 rounded-full flex items-center justify-center text-[#FFFDF9] transition-transform active:scale-95"
                    style={{
                      background: 'radial-gradient(circle at 32% 28%, #F8CB6A 0%, #E5A32B 55%, #C67F10 100%)',
                      boxShadow: 'var(--shadow-orb)'
                    }}
                  >
                    <Mic className="w-8 h-8" />
                  </button>

                  <div className="space-y-1">
                    <div className="font-telugu text-sm font-bold text-[var(--ink)]">
                      నొక్కి తెలుగులో చెప్పండి
                    </div>
                    <div
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold"
                      style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                    >
                      <Zap className="w-3 h-3 text-[var(--gold-deep)]" />
                      {hasGeminiKey
                        ? 'Gemini Decision-2 · 0 Output Tokens · ~₹0.008'
                        : 'Free Local Telugu Mode · ₹0'}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 w-full pt-1">
                    {QUICK_PROMPTS.map((q, i) => (
                      <button
                        key={i}
                        onClick={() => void handleSendText(q.label, 'text')}
                        className="ms-card p-3 text-left transition-transform active:scale-95"
                      >
                        <div className="font-telugu text-xs font-bold text-[var(--ink)] leading-snug">
                          {q.label}
                        </div>
                        <div className="text-[10px] text-[var(--ink-faint)] mt-1">{q.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ==================== SLOT 3: UNIFIED WHATSAPP-GRADE COMPOSER ==================== */}
        <div
          className="shrink-0 px-3 py-2.5 border-t space-y-2"
          style={{ background: 'var(--porcelain)', borderColor: 'var(--hairline)' }}
        >
          {/* Hidden Camera Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handlePhotoUpload(f);
              e.target.value = '';
            }}
          />

          {recording ? (
            /* In-place Morphed Recording Bar (stays open until user taps Send!) */
            <div className="space-y-2 anim-in">
              {liveTranscript && (
                <div
                  className="px-3 py-2 rounded-xl text-xs font-telugu font-semibold text-[var(--ink)] max-h-20 overflow-y-auto"
                  style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                >
                  "{liveTranscript}"
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--clay)] animate-pulse shrink-0" />
                  <span className="text-xs font-bold tabular text-[var(--clay)]">{formatTimer(recSeconds)}</span>
                  <div className="flex items-center gap-0.5 h-5">
                    <span className="w-1 rounded-full bg-[var(--gold)] animate-pulse h-2.5" />
                    <span className="w-1 rounded-full bg-[var(--gold)] animate-pulse h-4" />
                    <span className="w-1 rounded-full bg-[var(--gold)] animate-pulse h-3" />
                    <span className="w-1 rounded-full bg-[var(--gold)] animate-pulse h-5" />
                    <span className="w-1 rounded-full bg-[var(--gold)] animate-pulse h-2.5" />
                  </div>
                  <span className="text-[11px] font-telugu text-[var(--ink-soft)] truncate">
                    మాట్లాడుతున్నారు...
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={handleCancelVoice}
                    className="w-9 h-9 rounded-full flex items-center justify-center"
                    style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                    title="Cancel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    onClick={handleStopAndSendVoice}
                    className="px-3.5 h-9 rounded-full text-xs font-bold inline-flex items-center gap-1.5 text-[#FFFDF9]"
                    style={{ background: 'var(--emerald)' }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Idle Unified Composer: [Camera] [Telugu/English Input] [Mic or Send] */
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendText(inputText, 'text');
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90"
                style={{ background: 'var(--canvas)', color: 'var(--ink-soft)', border: '1px solid var(--hairline)' }}
                title="Scan Bill or Notebook Photo"
              >
                <Camera className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  isChatMode ? 'తెలుగులో అడగండి లేదా చెప్పండి...' : 'త్వరిత నమోదు (ఉదా: రవి ఆఫ్, దాణా 2500)...'
                }
                className="flex-1 h-10 px-4 rounded-full text-xs font-telugu outline-none"
                style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
              />

              {inputText.trim() ? (
                <button
                  type="submit"
                  className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-[#FFFDF9] transition-transform active:scale-90"
                  style={{ background: 'var(--emerald)', boxShadow: '0 4px 12px rgba(31,122,82,0.3)' }}
                  title="Send"
                >
                  <Send className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartVoice}
                  className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-[#FFFDF9] transition-transform active:scale-90"
                  style={{
                    background: 'radial-gradient(circle at 32% 28%, #F8CB6A 0%, #E5A32B 55%, #C67F10 100%)',
                    boxShadow: '0 4px 14px rgba(217,142,18,0.4)'
                  }}
                  title="Speak in Telugu"
                >
                  <Mic className="w-5 h-5" />
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
