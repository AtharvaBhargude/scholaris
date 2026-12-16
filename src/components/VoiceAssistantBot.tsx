import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Bot,
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useVoiceActionRequest } from '../lib/VoiceActionContext.tsx';
import type { NavSection, PlatformUser } from '../types/platform.ts';
import type { VoiceAction, VoiceActionTab, VoiceActionValue } from '../types/voice.ts';
import { EASE_SETTLE, TypingIndicator } from './ui/MotionPrimitives.tsx';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal?: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type BotState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface BotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  switchedTab?: NavSection | null;
  tabLabel?: string;
  pendingActionId?: string;
}

const TAB_LABELS: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  admission: 'AI Admission Assistant',
  students: 'Student Management',
  quizzes: 'Quizzes & Attendance',
  practice: 'Practice Tests',
  performance: 'Performance Prediction',
  resume: 'Resume Analyzer',
  career: 'Career Recommendations',
  learning: 'Learning Paths',
  interview: 'Interview Preparation',
  settings: 'Settings',
  'developer-dashboard': 'Platform Metrics',
  'developer-reports': 'User Reports',
};

const QUICK_VOICE_PROMPTS = [
  'Summarize this tab',
  'I have 91 percentile, which college is best?',
  'Open mock interviews',
];

function isVoiceActionTab(value: string): value is VoiceActionTab {
  return value === 'dashboard' ||
    value === 'admission' ||
    value === 'students' ||
    value === 'quizzes' ||
    value === 'practice' ||
    value === 'performance' ||
    value === 'resume' ||
    value === 'career' ||
    value === 'learning' ||
    value === 'interview' ||
    value === 'settings';
}

function getConfirmationIntent(text: string): 'confirm' | 'cancel' | null {
  const normalized = text.toLowerCase().replace(/[.,!?]/g, '').trim();
  if (
    /^(yes|yeah|yep|correct)( please)?( go ahead| do it| create it| update it| save| submit| confirm)?( now)?$/.test(normalized) ||
    /^(confirm|go ahead|do it|save|create it|update it|submit|proceed)( please| now)?$/.test(normalized)
  ) {
    return 'confirm';
  }
  if (/^(no|nope|cancel|stop|never mind|nevermind|dont|do not)( please| it)?$/.test(normalized)) {
    return 'cancel';
  }
  return null;
}

function ListeningBars({ active, colorClass = 'bg-white' }: { active: boolean; colorClass?: string }) {
  const heights = [0.45, 0.9, 0.65, 1];
  return (
    <span className="inline-flex items-center justify-center gap-[3px] h-4" aria-hidden="true">
      {heights.map((maxScale, idx) => (
        <motion.span
          key={idx}
          className={`w-[2.5px] h-4 rounded-full origin-center ${colorClass}`}
          animate={
            active
              ? { scaleY: [0.3, maxScale, 0.35] }
              : { scaleY: 0.35 }
          }
          transition={
            active
              ? {
                  duration: 0.65,
                  repeat: Infinity,
                  repeatType: 'reverse',
                  delay: idx * 0.11,
                  ease: 'easeInOut',
                }
              : { duration: 0.2 }
          }
        />
      ))}
    </span>
  );
}

export function VoiceAssistantBot({
  activeNav,
  user,
  onSwitchTab,
}: {
  activeNav: NavSection;
  user: PlatformUser;
  onSwitchTab: (tab: NavSection) => void;
}) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [botState, setBotState] = useState<BotState>('idle');
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [inputText, setInputText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>(QUICK_VOICE_PROMPTS);
  const [pendingAction, setPendingAction] = useState<VoiceAction | null>(null);
  const [messages, setMessages] = useState<BotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi ${user.fullName.split(' ')[0]}, I am your Scholaris voice assistant. Tap the mic to ask any question or say a tab name like Resume Analyzer or Interview Prep to switch right away.`,
    },
  ]);

  const activeNavRef = useRef<NavSection>(activeNav);
  const voiceEnabledRef = useRef(voiceOutputEnabled);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const speechEpochRef = useRef(0);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const finalSpeechRef = useRef('');
  const messagesRef = useRef<BotMessage[]>(messages);
  const pendingActionRef = useRef<VoiceAction | null>(null);
  const actionIdRef = useRef(0);
  const requestVoiceAction = useVoiceActionRequest();

  useEffect(() => {
    activeNavRef.current = activeNav;
  }, [activeNav]);

  useEffect(() => {
    voiceEnabledRef.current = voiceOutputEnabled;
  }, [voiceOutputEnabled]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    pendingActionRef.current = pendingAction;
  }, [pendingAction]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, botState, interimText, panelOpen]);

  useEffect(() => {
    const handleGlobalStopVoice = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }>).detail;
      if (detail?.source !== 'assistant') {
        stopAllAudio();
      }
    };
    window.addEventListener('scholaris:stop-voice', handleGlobalStopVoice);

    return () => {
      window.removeEventListener('scholaris:stop-voice', handleGlobalStopVoice);
      stopAllAudio();
      stopCaptureHardware();
    };
  }, []);

  useEffect(() => {
    if (!panelOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (botState === 'listening') stopListening();
        stopAllAudio();
        setPanelOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [panelOpen, botState]);

  function stopAllAudio() {
    speechEpochRef.current += 1;

    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }

    if (audioRef.current) {
      const audio = audioRef.current;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    }

    if (utteranceRef.current) {
      utteranceRef.current.onstart = null;
      utteranceRef.current.onend = null;
      utteranceRef.current.onerror = null;
      utteranceRef.current = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setBotState((prev) => (prev === 'speaking' ? 'idle' : prev));
  }

  function stopCaptureHardware() {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore if already stopped
    }
    recognitionRef.current = null;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }

  function speakViaBrowserSynth(text: string, myEpoch: number) {
    if (myEpoch !== speechEpochRef.current || !voiceEnabledRef.current) {
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setBotState('idle');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    utteranceRef.current = utterance;
    utterance.onstart = () => {
      if (myEpoch === speechEpochRef.current) setBotState('speaking');
    };
    utterance.onend = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      if (myEpoch === speechEpochRef.current) setBotState('idle');
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      if (myEpoch === speechEpochRef.current) setBotState('idle');
    };
    setBotState('speaking');
    window.speechSynthesis.speak(utterance);
  }

  async function speakText(text: string) {
    stopAllAudio();
    window.dispatchEvent(new CustomEvent('scholaris:stop-voice', { detail: { source: 'assistant' } }));
    const myEpoch = ++speechEpochRef.current;

    if (!voiceEnabledRef.current || !text.trim()) {
      setBotState('idle');
      return;
    }

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    setBotState('speaking');

    try {
      const res = await authFetch('/api/ai/voice-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });

      if (myEpoch !== speechEpochRef.current || !voiceEnabledRef.current) {
        return;
      }

      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string | null; mimeType?: string | null };
        if (myEpoch !== speechEpochRef.current || !voiceEnabledRef.current) {
          return;
        }
        if (data.audioBase64) {
          const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
          audioRef.current = audio;
          audio.onended = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch === speechEpochRef.current) setBotState('idle');
          };
          audio.onerror = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch === speechEpochRef.current) speakViaBrowserSynth(text, myEpoch);
          };
          try {
            await audio.play();
            return;
          } catch {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch === speechEpochRef.current) speakViaBrowserSynth(text, myEpoch);
            return;
          }
        }
      }
    } catch {
      if (myEpoch !== speechEpochRef.current || controller.signal.aborted) {
        return;
      }
    } finally {
      if (ttsAbortRef.current === controller) {
        ttsAbortRef.current = null;
      }
    }

    if (myEpoch !== speechEpochRef.current || !voiceEnabledRef.current) {
      return;
    }
    speakViaBrowserSynth(text, myEpoch);
  }

  async function confirmPendingAction() {
    const action = pendingActionRef.current;
    if (!action) return;
    pendingActionRef.current = null;
    setPendingAction(null);
    setSuggestions(QUICK_VOICE_PROMPTS);
    setBotState('thinking');

    let result: { ok: boolean; message: string };
    if (!requestVoiceAction) {
      result = { ok: false, message: 'Voice actions are unavailable in this session.' };
    } else {
      try {
        result = await requestVoiceAction(action);
      } catch (error: unknown) {
        result = {
          ok: false,
          message: error instanceof Error ? error.message : 'The requested action failed.',
        };
      }
    }

    const reply = result.ok
      ? `Done. ${result.message}`
      : `I couldn't complete that. ${result.message}`;
    setMessages((prev) => [...prev, { id: `assistant-result-${Date.now()}`, role: 'assistant', text: reply }]);
    await speakText(reply);
  }

  async function cancelPendingAction() {
    if (!pendingActionRef.current) return;
    pendingActionRef.current = null;
    setPendingAction(null);
    setSuggestions(QUICK_VOICE_PROMPTS);
    const reply = 'Cancelled. Nothing was changed.';
    setMessages((prev) => [...prev, { id: `assistant-cancel-${Date.now()}`, role: 'assistant', text: reply }]);
    await speakText(reply);
  }

  async function submitPrompt(rawText: string) {
    const query = rawText.trim();
    if (!query) return;

    const pending = pendingActionRef.current;
    if (pending) {
      const intent = getConfirmationIntent(query);
      if (intent) {
        setInputText('');
        setInterimText('');
        const userMsg: BotMessage = { id: `u-${Date.now()}`, role: 'user', text: query };
        setMessages((prev) => [...prev, userMsg]);
        if (intent === 'confirm') {
          await confirmPendingAction();
        } else {
          await cancelPendingAction();
        }
        return;
      }
      pendingActionRef.current = null;
      setPendingAction(null);
    }

    setErrorNotice(null);
    setInterimText('');
    setInputText('');
    stopAllAudio();

    const userMsg: BotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
    };

    const nextHistory = [...messagesRef.current, userMsg];
    setMessages(nextHistory);
    setBotState('thinking');

    try {
      const liveMainText =
        typeof document !== 'undefined'
          ? (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 2800)
          : '';

      const res = await authFetch('/api/ai/voice-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          activeTab: activeNavRef.current,
          pageContext: liveMainText,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, message: m.text })),
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        targetTab?: NavSection | null;
        tabLabel?: string;
        suggestedPrompts?: string[];
        voiceAction?: {
          targetTab?: string;
          operation?: string;
          summary?: string;
          fields?: Record<string, VoiceActionValue>;
        } | null;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Unable to reach voice assistant.');
      }

      const actionTargetTab = data.voiceAction?.targetTab || '';
      const voiceAction: VoiceAction | null =
        isVoiceActionTab(actionTargetTab) &&
        typeof data.voiceAction?.operation === 'string' &&
        typeof data.voiceAction.summary === 'string' &&
        data.voiceAction.summary.trim().length > 0
          ? {
              id: `voice-action-${Date.now()}-${++actionIdRef.current}`,
              targetTab: actionTargetTab,
              operation: data.voiceAction.operation,
              summary: data.voiceAction.summary.trim(),
              fields: data.voiceAction.fields || {},
            }
          : null;
      const replyText = voiceAction
        ? `${voiceAction.summary} Should I proceed? Say yes to confirm or no to cancel.`
        : data.reply || 'Done.';
      const switchedTab = data.targetTab && TAB_LABELS[data.targetTab] ? data.targetTab : null;

      if (!voiceAction && switchedTab && switchedTab !== activeNavRef.current) {
        onSwitchTab(switchedTab);
      }

      const assistantMsg: BotMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        switchedTab: voiceAction ? null : switchedTab,
        tabLabel: !voiceAction && switchedTab ? TAB_LABELS[switchedTab] : undefined,
        pendingActionId: voiceAction?.id,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (voiceAction) {
        pendingActionRef.current = voiceAction;
        setPendingAction(voiceAction);
        setSuggestions([]);
      } else if (data.suggestedPrompts && data.suggestedPrompts.length > 0) {
        setSuggestions(data.suggestedPrompts);
      }

      await speakText(replyText);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Voice assistant request failed.';
      setErrorNotice(errMsg);
      setBotState('idle');
    }
  }

  async function startMediaRecorderFallback() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorNotice('Voice capture is unavailable in this browser. You can type your question below.');
      setBotState('idle');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) {
          setBotState('idle');
          return;
        }
        setBotState('thinking');
        try {
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const audioBase64 = btoa(binary);
          const res = await authFetch('/api/ai/voice-transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !data.text?.trim()) {
            throw new Error(data.error || 'Could not catch that clearly. Please try again.');
          }
          await submitPrompt(data.text);
        } catch (err: unknown) {
          setErrorNotice(err instanceof Error ? err.message : 'Audio transcription failed.');
          setBotState('idle');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setBotState('listening');
      setInterimText('Listening via microphone... click the mic icon again when done speaking.');
    } catch {
      setErrorNotice('Microphone permission was denied. Allow mic access or type below.');
      setBotState('idle');
    }
  }

  function startListening() {
    setErrorNotice(null);
    stopAllAudio();
    stopCaptureHardware();

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      void startMediaRecorderFallback();
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';
      finalSpeechRef.current = '';

      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript;
        }
        finalSpeechRef.current = combined.trim();
        setInterimText(combined.trim());
      };

      recognition.onerror = (event) => {
        const code = event.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setErrorNotice('Microphone access is blocked. Please enable mic permissions or type below.');
        } else if (code === 'no-speech') {
          setErrorNotice('No speech detected. Tap the mic and speak clearly.');
        } else if (code !== 'aborted') {
          // Network or transient speech recognition issue: offer clean message
          setErrorNotice('Live speech recognition paused. Tap mic again or type your question.');
        }
        recognitionRef.current = null;
        setInterimText('');
        setBotState('idle');
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        const captured = finalSpeechRef.current.trim();
        finalSpeechRef.current = '';
        setInterimText('');
        if (captured) {
          void submitPrompt(captured);
        } else {
          setBotState((prev) => (prev === 'listening' ? 'idle' : prev));
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setBotState('listening');
    } catch {
      void startMediaRecorderFallback();
    }
  }

  function stopListening() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
      return;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      setBotState('idle');
    }
  }

  function handleLauncherClick() {
    if (!panelOpen) {
      setPanelOpen(true);
      startListening();
      return;
    }
    if (botState === 'listening') {
      stopListening();
    } else if (botState === 'speaking') {
      stopAllAudio();
    } else if (botState === 'idle') {
      startListening();
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!inputText.trim() || botState === 'thinking') return;
    void submitPrompt(inputText);
  }

  const stateLabel =
    botState === 'listening'
      ? 'Listening...'
      : botState === 'thinking'
        ? 'Thinking...'
        : botState === 'speaking'
          ? 'Speaking...'
          : 'Ready';

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end gap-2.5 max-h-[calc(100dvh-2rem)] pointer-events-none">
      {/* Expanded Voice Assistant Panel */}
      <AnimatePresence>
        {panelOpen && (
          <motion.section
            key="voice-assistant-panel"
            aria-label="Scholaris Voice Assistant"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.22, ease: EASE_SETTLE }}
            className="pointer-events-auto origin-bottom-right w-[calc(100vw-2rem)] sm:w-[376px] max-h-[min(540px,calc(100dvh-6.75rem))] flex flex-col rounded-xl border border-[#E2E8F0] bg-white shadow-2xl overflow-hidden dark:border-[#1E293B] dark:bg-[#111827]"
          >
            {/* Header (pinned, never compressed or cut off) */}
            <div className="shrink-0 relative z-10 px-4 py-3 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-2 bg-[#F8FAFC] dark:bg-[#0B1120]">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    botState === 'listening'
                      ? 'bg-[#EF4444] text-white'
                      : botState === 'speaking'
                        ? 'bg-[#10B981] text-white'
                        : 'bg-[#2563EB] text-white'
                  }`}
                >
                  {botState === 'listening' || botState === 'speaking' ? (
                    <ListeningBars active />
                  ) : (
                    <Bot className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    Scholaris Voice Bot
                  </p>
                  <p className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8] truncate">
                    {stateLabel} · {TAB_LABELS[activeNav]}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceOutputEnabled;
                    setVoiceOutputEnabled(next);
                    if (!next) stopAllAudio();
                  }}
                  title={voiceOutputEnabled ? 'Mute voice answers' : 'Enable voice answers'}
                  aria-label={voiceOutputEnabled ? 'Mute voice answers' : 'Enable voice answers'}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A] hover:border-[#CBD5E1] transition-colors dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#94A3B8] dark:hover:text-white"
                >
                  {voiceOutputEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (botState === 'listening') stopListening();
                    stopAllAudio();
                    setPanelOpen(false);
                  }}
                  title="Close voice assistant"
                  aria-label="Close voice assistant"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#EF4444] hover:border-[#EF4444]/40 transition-colors dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#94A3B8] dark:hover:text-[#FCA5A5]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages Area (scrollable flex body) */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
              {messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: EASE_SETTLE }}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#2563EB] text-white'
                        : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#F8FAFC]'
                    }`}
                  >
                    <p>{msg.text}</p>

                    {msg.role === 'assistant' && msg.switchedTab && (
                      <button
                        type="button"
                        onClick={() => onSwitchTab(msg.switchedTab!)}
                        className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                      >
                        <span>Opened {msg.tabLabel}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}

                    {msg.role === 'assistant' &&
                      msg.pendingActionId &&
                      pendingAction?.id === msg.pendingActionId && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setMessages((prev) => [...prev, {
                                id: `u-confirm-${Date.now()}`,
                                role: 'user',
                                text: 'Confirm',
                              }]);
                              void confirmPendingAction();
                            }}
                            className="rounded-md bg-[#2563EB] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                          >
                            Yes, proceed
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMessages((prev) => [...prev, {
                                id: `u-cancel-${Date.now()}`,
                                role: 'user',
                                text: 'Cancel',
                              }]);
                              void cancelPendingAction();
                            }}
                            className="rounded-md border border-[#E2E8F0] px-2.5 py-1.5 text-[11px] font-semibold text-[#475569] hover:border-red-300 hover:text-red-600 dark:border-[#1E293B] dark:text-[#94A3B8]"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                  </div>

                  {msg.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() => void speakText(msg.text)}
                      className="mt-1 px-1 text-[10px] font-medium text-[#64748B] hover:text-[#2563EB] inline-flex items-center gap-1 transition-colors dark:text-[#94A3B8]"
                    >
                      <Volume2 className="h-3 w-3" />
                      Play voice
                    </button>
                  )}
                </motion.div>
              ))}

              {/* Live Voice Listening Preview */}
              <AnimatePresence>
                {botState === 'listening' && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="rounded-xl border border-[#EF4444]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B] dark:bg-[#7F1D1D]/20 dark:border-[#EF4444]/40 dark:text-[#FCA5A5]"
                  >
                    <div className="flex items-center gap-2 font-semibold mb-1">
                      <ListeningBars active colorClass="bg-[#EF4444]" />
                      <span>Listening to your voice...</span>
                    </div>
                    <p className="text-[11px] opacity-90">
                      {interimText || 'Speak naturally — ask any question or say a tab to open.'}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {botState === 'thinking' && (
                <div className="px-1">
                  <TypingIndicator label="Thinking..." />
                </div>
              )}

              {errorNotice && (
                <p className="rounded-lg border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#92400E] dark:bg-[#78350F]/20 dark:text-[#FDE68A]">
                  {errorNotice}
                </p>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Suggested Follow-Ups */}
            {suggestions.length > 0 && (
              <div className="shrink-0 max-h-[76px] overflow-y-auto px-4 pb-2 flex flex-wrap gap-1.5">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={botState === 'thinking'}
                    onClick={() => void submitPrompt(prompt)}
                    className="px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[11px] text-[#475569] hover:border-[#2563EB]/50 hover:text-[#2563EB] transition-colors text-left dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#94A3B8] dark:hover:text-white disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {/* Voice + Text Controls */}
            <form
              onSubmit={handleFormSubmit}
              className="shrink-0 p-3 border-t border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => (botState === 'listening' ? stopListening() : startListening())}
                disabled={botState === 'thinking'}
                aria-label={botState === 'listening' ? 'Stop listening' : 'Start voice input'}
                className={`relative h-9 w-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  botState === 'listening'
                    ? 'bg-[#EF4444] text-white'
                    : 'bg-[#EFF6FF] text-[#2563EB] hover:bg-[#DBEAFE] dark:bg-[#1E293B] dark:text-[#60A5FA]'
                }`}
              >
                {botState === 'listening' ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  botState === 'listening'
                    ? 'Listening...'
                    : pendingAction
                      ? 'Say yes to proceed or no to cancel...'
                      : 'Ask anything or switch tabs...'
                }
                className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#F8FAFC]"
              />

              {botState === 'speaking' ? (
                <button
                  type="button"
                  onClick={stopAllAudio}
                  aria-label="Stop speaking"
                  className="h-9 px-2.5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold flex items-center gap-1 shrink-0 dark:bg-[#334155]"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim() || botState === 'thinking'}
                  aria-label="Send message"
                  className="h-9 w-9 rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-45 flex items-center justify-center shrink-0 transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              )}
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Bottom-Right Floating Trigger Button with Distinct Listening Animation */}
      <div className="shrink-0 pointer-events-auto flex items-center gap-2.5">
        <AnimatePresence>
          {(botState === 'listening' || botState === 'speaking') && (
            <motion.button
              type="button"
              key="voice-status-chip"
              initial={{ opacity: 0, x: 10, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 10, scale: 0.94 }}
              transition={{ duration: 0.2, ease: EASE_SETTLE }}
              onClick={() => setPanelOpen(true)}
              className={`px-3 py-1.5 rounded-full shadow-lg text-xs font-semibold flex items-center gap-2 border whitespace-nowrap ${
                botState === 'listening'
                  ? 'bg-[#EF4444] text-white border-[#DC2626]'
                  : 'bg-[#0F172A] text-white border-[#1E293B] dark:bg-[#1E293B]'
              }`}
            >
              <ListeningBars active />
              <span>{botState === 'listening' ? 'Listening...' : 'Speaking...'}</span>
            </motion.button>
          )}
        </AnimatePresence>

        <div className="relative flex items-center justify-center">
          {/* Concentric Acoustic Listening Rings — active only when user clicks & bot is listening */}
          {botState === 'listening' && (
            <>
              <motion.span
                aria-hidden="true"
                initial={{ scale: 1, opacity: 0.6 }}
                animate={{ scale: 1.75, opacity: 0 }}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full bg-[#EF4444] pointer-events-none"
              />
              <motion.span
                aria-hidden="true"
                initial={{ scale: 1, opacity: 0.5 }}
                animate={{ scale: 1.5, opacity: 0 }}
                transition={{ duration: 1.4, delay: 0.5, repeat: Infinity, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full bg-[#EF4444] pointer-events-none"
              />
            </>
          )}

          {botState === 'speaking' && (
            <motion.span
              aria-hidden="true"
              initial={{ scale: 1, opacity: 0.45 }}
              animate={{ scale: 1.5, opacity: 0 }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }}
              className="absolute inset-0 rounded-full bg-[#10B981] pointer-events-none"
            />
          )}

          <motion.button
            type="button"
            onClick={handleLauncherClick}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            animate={botState === 'listening' ? { scale: [1, 1.06, 1] } : { scale: 1 }}
            transition={
              botState === 'listening'
                ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.18, ease: EASE_SETTLE }
            }
            aria-label={
              botState === 'listening'
                ? 'Voice bot is listening — click to stop'
                : botState === 'speaking'
                  ? 'Voice bot is speaking — click to stop'
                  : 'Open AI voice assistant and start listening'
            }
            title={
              botState === 'listening'
                ? 'Listening... click to stop'
                : 'AI Voice Assistant — click to speak'
            }
            className={`relative z-10 h-13 w-13 rounded-full shadow-xl flex items-center justify-center border transition-colors ${
              botState === 'listening'
                ? 'bg-[#EF4444] border-[#DC2626] text-white'
                : botState === 'speaking'
                  ? 'bg-[#10B981] border-[#059669] text-white'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8] border-[#1D4ED8] text-white'
            }`}
          >
            {botState === 'listening' ? (
              <ListeningBars active />
            ) : botState === 'speaking' ? (
              <Volume2 className="h-5 w-5" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </motion.button>
        </div>
      </div>
    </div>
  );
}
