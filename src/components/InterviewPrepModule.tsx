import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from 'recharts';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  FileText,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  EASE_SETTLE,
  TypingIndicator,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';

interface InterviewQuestion {
  id: number;
  questionOrder: number;
  category: string;
  questionText: string;
  idealPoints: string[];
}

interface InterviewResponse {
  id: number;
  questionId: number;
  answerText: string;
  scores: {
    relevance: number;
    technicalAccuracy: number;
    clarity: number;
    communication: number;
    problemSolving: number;
    structure: number;
  };
  feedback: string;
  improvedAnswerExample: string;
  followUpQuestion: string;
  spokenReview?: string;
}

interface InterviewSession {
  id: number;
  targetRole: string;
  difficulty: string;
  interviewType: string;
  overallScore: number | null;
  finalFeedback: string | null;
  status: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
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
}

type InterviewMode = 'offline' | 'live';
type LiveVoiceStage = 'idle' | 'asking' | 'listening' | 'evaluating' | 'reviewing';

function LiveWaveBars({ active, colorClass = 'bg-white' }: { active: boolean; colorClass?: string }) {
  const scales = [0.4, 0.95, 0.6, 1, 0.5];
  return (
    <span className="inline-flex items-center gap-[3px] h-4" aria-hidden="true">
      {scales.map((maxVal, idx) => (
        <motion.span
          key={idx}
          className={`w-[2.5px] h-4 rounded-full origin-center ${colorClass}`}
          animate={active ? { scaleY: [0.3, maxVal, 0.35] } : { scaleY: 0.35 }}
          transition={
            active
              ? {
                  duration: 0.6,
                  repeat: Infinity,
                  repeatType: 'reverse',
                  delay: idx * 0.1,
                  ease: 'easeInOut',
                }
              : { duration: 0.2 }
          }
        />
      ))}
    </span>
  );
}

export function InterviewPrepModule() {
  const [interviewMode, setInterviewMode] = useState<InterviewMode>('offline');
  const [targetRole, setTargetRole] = useState('Machine Learning Engineer');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [interviewType, setInterviewType] = useState('Mixed Technical & Behavioral');

  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [activeSession, setActiveSession] = useState<InterviewSession | null>(null);
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [responses, setResponses] = useState<InterviewResponse[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answerText, setAnswerText] = useState('');

  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [interviewWindowOpen, setInterviewWindowOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [liveVoiceEnabled, setLiveVoiceEnabled] = useState(true);
  const [autoListenAfterQuestion, setAutoListenAfterQuestion] = useState(true);
  const [liveStage, setLiveStage] = useState<LiveVoiceStage>('idle');
  const [liveTranscriptPreview, setLiveTranscriptPreview] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const speechEpochRef = useRef(0);
  const windowOpenRef = useRef(false);
  const liveVoiceEnabledRef = useRef(liveVoiceEnabled);
  const autoListenRef = useRef(autoListenAfterQuestion);
  const interviewModeRef = useRef(interviewMode);
  const finalVoiceTextRef = useRef('');

  useEffect(() => {
    liveVoiceEnabledRef.current = liveVoiceEnabled;
  }, [liveVoiceEnabled]);

  useEffect(() => {
    autoListenRef.current = autoListenAfterQuestion;
  }, [autoListenAfterQuestion]);

  useEffect(() => {
    interviewModeRef.current = interviewMode;
  }, [interviewMode]);

  useEffect(() => {
    windowOpenRef.current = interviewWindowOpen;
  }, [interviewWindowOpen]);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const hasRec = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    const hasMedia = Boolean(
      typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined',
    );
    setVoiceSupported(hasRec || hasMedia);
    loadSessions();

    const handleGlobalStopVoice = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }>).detail;
      if (detail?.source !== 'interview') {
        stopAllVoicePlayback();
      }
    };
    window.addEventListener('scholaris:stop-voice', handleGlobalStopVoice);

    return () => {
      window.removeEventListener('scholaris:stop-voice', handleGlobalStopVoice);
      windowOpenRef.current = false;
      stopAllVoicePlayback();
      stopAllVoiceCapture();
    };
  }, []);

  useEffect(() => {
    if (!interviewWindowOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        closeInterviewWindow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interviewWindowOpen]);

  function closeInterviewWindow() {
    windowOpenRef.current = false;
    stopAllVoicePlayback();
    stopAllVoiceCapture();
    setInterviewWindowOpen(false);
  }

  function stopAllVoicePlayback() {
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
    setLiveStage((prev) => (prev === 'asking' || prev === 'reviewing' ? 'idle' : prev));
  }

  function stopAllVoiceCapture() {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore if stopped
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
    setListening(false);
  }

  function speakViaBrowserSynth(
    text: string,
    stage: 'asking' | 'reviewing',
    myEpoch: number,
    onFinished?: () => void,
  ) {
    if (
      myEpoch !== speechEpochRef.current ||
      !windowOpenRef.current ||
      !liveVoiceEnabledRef.current
    ) {
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setLiveStage('idle');
      if (windowOpenRef.current) onFinished?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utteranceRef.current = utterance;
    utterance.onstart = () => {
      if (myEpoch === speechEpochRef.current && windowOpenRef.current) {
        setLiveStage(stage);
      }
    };
    utterance.onend = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      if (myEpoch !== speechEpochRef.current || !windowOpenRef.current) return;
      setLiveStage('idle');
      onFinished?.();
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      if (myEpoch !== speechEpochRef.current || !windowOpenRef.current) return;
      setLiveStage('idle');
      onFinished?.();
    };
    setLiveStage(stage);
    window.speechSynthesis.speak(utterance);
  }

  async function speakInterviewPrompt(
    text: string,
    stage: 'asking' | 'reviewing',
    onFinished?: () => void,
  ) {
    stopAllVoicePlayback();
    window.dispatchEvent(new CustomEvent('scholaris:stop-voice', { detail: { source: 'interview' } }));
    const myEpoch = ++speechEpochRef.current;

    if (!liveVoiceEnabledRef.current || !windowOpenRef.current || !text.trim()) {
      setLiveStage('idle');
      if (windowOpenRef.current && !text.trim()) onFinished?.();
      return;
    }

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    setLiveStage(stage);

    try {
      const res = await authFetch('/api/ai/voice-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });

      if (myEpoch !== speechEpochRef.current || !windowOpenRef.current || !liveVoiceEnabledRef.current) {
        return;
      }

      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string | null; mimeType?: string | null };
        if (myEpoch !== speechEpochRef.current || !windowOpenRef.current || !liveVoiceEnabledRef.current) {
          return;
        }
        if (data.audioBase64) {
          const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
          audioRef.current = audio;
          audio.onended = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch !== speechEpochRef.current || !windowOpenRef.current) return;
            setLiveStage('idle');
            onFinished?.();
          };
          audio.onerror = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch !== speechEpochRef.current || !windowOpenRef.current) return;
            speakViaBrowserSynth(text, stage, myEpoch, onFinished);
          };
          try {
            await audio.play();
            return;
          } catch {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch !== speechEpochRef.current || !windowOpenRef.current) return;
            speakViaBrowserSynth(text, stage, myEpoch, onFinished);
            return;
          }
        }
      }
    } catch {
      if (myEpoch !== speechEpochRef.current || !windowOpenRef.current || controller.signal.aborted) {
        return;
      }
      // Fallback smoothly to browser SpeechSynthesis
    } finally {
      if (ttsAbortRef.current === controller) {
        ttsAbortRef.current = null;
      }
    }

    if (myEpoch !== speechEpochRef.current || !windowOpenRef.current || !liveVoiceEnabledRef.current) {
      return;
    }
    speakViaBrowserSynth(text, stage, myEpoch, onFinished);
  }

  async function loadSessions() {
    try {
      const res = await authFetch('/api/ai/interview/sessions');
      const data = await res.json();
      if (res.ok) setSessions(data.sessions || []);
    } catch {
      // handled cleanly
    }
  }

  async function openSession(id: number) {
    stopAllVoicePlayback();
    stopAllVoiceCapture();
    try {
      const res = await authFetch(`/api/ai/interview/report/${id}`);
      const data = await res.json();
      if (res.ok) {
        const sess = data.session as InterviewSession;
        setActiveSession(sess);
        setQuestions(data.questions || []);
        setResponses(data.responses || []);
        setCurrentIdx(0);
        setAnswerText('');
        if (sess.interviewType.startsWith('Live Voice ·')) {
          setInterviewMode('live');
        } else {
          setInterviewMode('offline');
        }
        windowOpenRef.current = true;
        setInterviewWindowOpen(true);
      }
    } catch {
      // handled cleanly
    }
  }

  async function handleStartSession(e: FormEvent) {
    e.preventDefault();
    setError(null);
    stopAllVoicePlayback();
    stopAllVoiceCapture();
    setStarting(true);

    const formattedType =
      interviewMode === 'live' ? `Live Voice · ${interviewType}` : interviewType;

    try {
      const res = await authFetch('/api/ai/interview/start', {
        method: 'POST',
        body: JSON.stringify({ targetRole, difficulty, interviewType: formattedType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start interview.');
      const nextQuestions = (data.questions || []) as InterviewQuestion[];
      setActiveSession(data.session);
      setQuestions(nextQuestions);
      setResponses([]);
      setCurrentIdx(0);
      setAnswerText('');
      setLiveTranscriptPreview('');
      windowOpenRef.current = true;
      setInterviewWindowOpen(true);
      await loadSessions();

      if (interviewMode === 'live' && nextQuestions[0] && windowOpenRef.current) {
        const firstPrompt = `Question 1. ${nextQuestions[0].questionText}`;
        void speakInterviewPrompt(firstPrompt, 'asking', () => {
          if (autoListenRef.current && interviewModeRef.current === 'live' && windowOpenRef.current) {
            startVoiceCapture(true);
          }
        });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start interview.');
    } finally {
      setStarting(false);
    }
  }

  async function evaluateAnswerText(rawAnswer: string) {
    const currentQ = questions[currentIdx];
    const trimmed = rawAnswer.trim();
    if (!activeSession || !currentQ || !trimmed) return;

    setError(null);
    stopAllVoicePlayback();
    stopAllVoiceCapture();
    setSubmitting(true);
    if (interviewMode === 'live') setLiveStage('evaluating');

    try {
      const res = await authFetch('/api/ai/interview/answer', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: activeSession.id,
          questionId: currentQ.id,
          answerText: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Evaluation failed.');
      const savedResp: InterviewResponse = {
        ...data.response,
        spokenReview: data.spokenReview || data.response.feedback,
      };
      setResponses((prev) => [...prev.filter((r) => r.questionId !== currentQ.id), savedResp]);
      setActiveSession(data.session);
      setAnswerText('');
      setLiveTranscriptPreview('');
      await loadSessions();

      if (interviewModeRef.current === 'live') {
        const avg = Math.round(
          (savedResp.scores.relevance +
            savedResp.scores.technicalAccuracy +
            savedResp.scores.clarity +
            savedResp.scores.communication +
            savedResp.scores.problemSolving +
            savedResp.scores.structure) /
            6,
        );
        const verbalCritique =
          savedResp.spokenReview ||
          `You scored ${avg} out of 100. ${savedResp.feedback} To improve, try incorporating: ${savedResp.improvedAnswerExample}`;
        void speakInterviewPrompt(`Overall score ${avg} out of 100. ${verbalCritique}`, 'reviewing');
      } else {
        setLiveStage('idle');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit answer.');
      setLiveStage('idle');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAnswer(e: FormEvent) {
    e.preventDefault();
    await evaluateAnswerText(answerText);
  }

  async function startMediaRecorderCapture(autoSubmitOnStop: boolean) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is unavailable in this browser. You can type your answer below.');
      setLiveStage('idle');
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
        setListening(false);
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) {
          setLiveStage('idle');
          return;
        }
        setLiveStage('evaluating');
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
            throw new Error(data.error || 'Could not transcribe voice clearly. Please try again.');
          }
          const combined = `${answerText.trim()} ${data.text.trim()}`.trim();
          setAnswerText(combined);
          setLiveTranscriptPreview('');
          if (autoSubmitOnStop && interviewModeRef.current === 'live') {
            await evaluateAnswerText(combined);
          } else {
            setLiveStage('idle');
          }
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : 'Audio transcription failed.');
          setLiveStage('idle');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
      if (interviewMode === 'live') setLiveStage('listening');
      setLiveTranscriptPreview('Recording your voice answer... click Stop when finished.');
    } catch {
      setError('Microphone permission denied. Enable microphone access or type your answer.');
      setLiveStage('idle');
    }
  }

  function startVoiceCapture(autoSubmitInLiveMode = false) {
    setError(null);
    stopAllVoicePlayback();
    stopAllVoiceCapture();

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      void startMediaRecorderCapture(autoSubmitInLiveMode);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      finalVoiceTextRef.current = answerText.trim();

      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += `${event.results[i][0].transcript} `;
        }
        const merged = `${finalVoiceTextRef.current} ${transcript.trim()}`.trim();
        setLiveTranscriptPreview(transcript.trim());
        setAnswerText(merged);
      };

      rec.onerror = (ev) => {
        const code = ev.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setError('Microphone permission blocked. Allow mic access or type below.');
        } else if (code === 'no-speech') {
          setError('No speech detected. Click the mic and speak clearly.');
        }
        setListening(false);
        setLiveStage('idle');
        recognitionRef.current = null;
      };

      rec.onend = () => {
        setListening(false);
        setLiveTranscriptPreview('');
        recognitionRef.current = null;
        setLiveStage((prev) => (prev === 'listening' ? 'idle' : prev));
      };

      recognitionRef.current = rec;
      rec.start();
      setListening(true);
      if (interviewMode === 'live') setLiveStage('listening');
    } catch {
      void startMediaRecorderCapture(autoSubmitInLiveMode);
    }
  }

  function toggleVoiceCapture() {
    if (listening) {
      stopAllVoiceCapture();
      setLiveStage('idle');
      return;
    }
    startVoiceCapture(false);
  }

  function handleLiveStopAndEvaluate() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      return;
    }
    stopAllVoiceCapture();
    if (answerText.trim()) {
      void evaluateAnswerText(answerText);
    } else {
      setLiveStage('idle');
    }
  }

  function goToQuestion(idx: number) {
    stopAllVoicePlayback();
    stopAllVoiceCapture();
    setCurrentIdx(idx);
    setAnswerText('');
    setLiveTranscriptPreview('');
    const targetQ = questions[idx];
    const alreadyAnswered = targetQ ? responses.some((r) => r.questionId === targetQ.id) : false;
    if (interviewMode === 'live' && targetQ && !alreadyAnswered) {
      void speakInterviewPrompt(`Question ${idx + 1}. ${targetQ.questionText}`, 'asking', () => {
        if (autoListenRef.current && interviewModeRef.current === 'live') {
          startVoiceCapture(true);
        }
      });
    }
  }

  const currentQuestion = questions[currentIdx];
  const currentResponse = currentQuestion
    ? responses.find((r) => r.questionId === currentQuestion.id)
    : undefined;

  const currentAvgScore = currentResponse
    ? Math.round(
        (currentResponse.scores.relevance +
          currentResponse.scores.technicalAccuracy +
          currentResponse.scores.clarity +
          currentResponse.scores.communication +
          currentResponse.scores.problemSolving +
          currentResponse.scores.structure) /
          6,
      )
    : null;

  const radarData =
    responses.length > 0
      ? [
          {
            metric: 'Relevance',
            score: Math.round(responses.reduce((s, r) => s + r.scores.relevance, 0) / responses.length),
          },
          {
            metric: 'Accuracy',
            score: Math.round(responses.reduce((s, r) => s + r.scores.technicalAccuracy, 0) / responses.length),
          },
          {
            metric: 'Clarity',
            score: Math.round(responses.reduce((s, r) => s + r.scores.clarity, 0) / responses.length),
          },
          {
            metric: 'Communication',
            score: Math.round(responses.reduce((s, r) => s + r.scores.communication, 0) / responses.length),
          },
          {
            metric: 'Problem Solving',
            score: Math.round(responses.reduce((s, r) => s + r.scores.problemSolving, 0) / responses.length),
          },
          {
            metric: 'Structure',
            score: Math.round(responses.reduce((s, r) => s + r.scores.structure, 0) / responses.length),
          },
        ]
      : [];

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <p className="text-xs font-medium text-[#2563EB]">Module 07 · Offline &amp; Live Voice AI Mock Interviews</p>
        <h1 className="mt-1 font-display text-2xl font-bold">AI Interview Preparation Assistant</h1>
        <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
          Choose Offline mode for self-paced typed/dictated practice, or Live Voice AI mode where the bot asks questions aloud, listens to your spoken answers, evaluates how you did, and suggests improvements.
        </p>
      </div>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interview Setup Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleStartSession}
            className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <h2 className="font-display text-base font-semibold">Configure Mock Interview</h2>

            {/* Interview Mode Selector: Offline vs Live Voice AI */}
            <div>
              <label className="block text-xs font-medium mb-1.5">Interview Mode</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopAllVoicePlayback();
                    stopAllVoiceCapture();
                    setInterviewMode('offline');
                  }}
                  className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                    interviewMode === 'offline'
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#0F172A] dark:bg-[#1E3A8A]/25 dark:border-[#3B82F6] dark:text-white'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#2563EB]/40 dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                    Offline Mode
                  </div>
                  <span className="text-[11px] opacity-85">Written / self-paced Q&amp;A</span>
                </button>

                <button
                  type="button"
                  onClick={() => setInterviewMode('live')}
                  className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                    interviewMode === 'live'
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#0F172A] dark:bg-[#1E3A8A]/25 dark:border-[#3B82F6] dark:text-white'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#2563EB]/40 dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Mic className="h-3.5 w-3.5 text-[#EF4444]" />
                    Live Voice AI
                  </div>
                  <span className="text-[11px] opacity-85">Voice bot asks &amp; reviews</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Target Job Role</label>
              <input
                type="text"
                required
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              >
                <option>Foundational</option>
                <option>Intermediate</option>
                <option>Senior / Advanced</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Interview Format</label>
              <select
                value={interviewType}
                onChange={(e) => setInterviewType(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              >
                <option>Mixed Technical &amp; Behavioral</option>
                <option>Technical &amp; System Design</option>
                <option>Coding &amp; Algorithms</option>
                <option>HR &amp; Behavioral (STAR)</option>
                <option>Scenario-Based Problem Solving</option>
              </select>
            </div>

            {interviewMode === 'live' && (
              <label className="flex items-start gap-2 text-xs text-[#475569] dark:text-[#94A3B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoListenAfterQuestion}
                  onChange={(e) => setAutoListenAfterQuestion(e.target.checked)}
                  className="mt-0.5 rounded border-[#CBD5E1] text-[#2563EB]"
                />
                <span>Automatically start my microphone after the AI interviewer finishes asking each question</span>
              </label>
            )}

            <motion.button
              type="submit"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.14, ease: EASE_SETTLE }}
              disabled={starting}
              className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              {starting
                ? 'Opening Interview Window...'
                : interviewMode === 'live'
                  ? 'Start Live Voice AI Interview'
                  : 'Start Offline Interview'}
            </motion.button>
          </form>
        </div>

        {/* Right: Mode Overview + Resume + Past Sessions (never renders interview below options) */}
        <div className="lg:col-span-7 space-y-5">
          {activeSession && questions.length > 0 && !interviewWindowOpen && (
            <div className="rounded-xl border border-[#2563EB]/40 bg-[#EFF6FF] p-4 flex flex-wrap items-center justify-between gap-3 dark:bg-[#1E3A8A]/20 dark:border-[#3B82F6]/40">
              <div>
                <p className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                  Active Session Ready
                </p>
                <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  {activeSession.targetRole} · {responses.length}/{questions.length} Answered
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  windowOpenRef.current = true;
                  setInterviewWindowOpen(true);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
              >
                Reopen Interview Window
              </button>
            </div>
          )}

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center dark:bg-[#111827] dark:border-[#1E293B]">
            {interviewMode === 'live' ? (
              <Bot className="h-10 w-10 text-[#2563EB] mx-auto mb-3" />
            ) : (
              <MessageSquare className="h-9 w-9 text-[#2563EB] mx-auto mb-3" />
            )}
            <h2 className="font-display text-lg font-semibold">
              {interviewMode === 'live' ? 'Launch Live Voice AI Interview' : 'Launch Your Offline Mock Interview'}
            </h2>
            <p className="mt-1.5 text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
              {interviewMode === 'live'
                ? 'Starting the interview opens a dedicated Voice AI room where the interviewer speaks questions aloud, listens to your spoken answer, tells you how you did, and explains improvements.'
                : 'Starting the interview opens a focused Q&A window where you can type or dictate answers for rubric scoring and stronger answer examples.'}
            </p>
          </div>

          {sessions.length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 dark:bg-[#111827] dark:border-[#1E293B]">
              <p className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                Past Interview Sessions (click to open in window)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sessions.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openSession(s.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg text-xs border transition-colors ${
                      activeSession?.id === s.id
                        ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-[#0B1120]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB]/50 dark:bg-[#0B1120] dark:border-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{s.targetRole}</span>
                      <span className="font-mono font-semibold text-[#10B981] tabular-nums shrink-0">
                        {s.overallScore !== null ? `${s.overallScore}/100` : s.status}
                      </span>
                    </div>
                    <p className="text-[#475569] dark:text-[#94A3B8] mt-0.5 truncate">
                      {s.difficulty} · {s.interviewType}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Fullscreen Interview Window */}
      <AnimatePresence>
        {interviewWindowOpen && activeSession && questions.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center"
            role="dialog"
            aria-modal="true"
            aria-label="Mock Interview Session Window"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.22, ease: EASE_SETTLE }}
              className="w-full max-w-5xl max-h-[92dvh] rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] shadow-2xl flex flex-col overflow-hidden dark:bg-[#0B1120] dark:border-[#1E293B]"
            >
              {/* Sticky Window Header Bar */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-white border-b border-[#E2E8F0] dark:bg-[#111827] dark:border-[#1E293B]">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={closeInterviewWindow}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:border-[#2563EB] dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Options
                  </button>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#2563EB] truncate">
                      {interviewMode === 'live' ? 'Live Voice AI Interview Window' : 'Offline Mock Interview Window'} · {activeSession.difficulty}
                    </p>
                    <h2 className="font-display text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {activeSession.targetRole}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="inline-flex rounded-lg border border-[#E2E8F0] p-0.5 text-[11px] dark:border-[#1E293B]">
                    <button
                      type="button"
                      onClick={() => {
                        interviewModeRef.current = 'offline';
                        stopAllVoicePlayback();
                        stopAllVoiceCapture();
                        setInterviewMode('offline');
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        interviewMode === 'offline'
                          ? 'bg-[#0F172A] text-white dark:bg-[#334155]'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      Offline
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        interviewModeRef.current = 'live';
                        setInterviewMode('live');
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        interviewMode === 'live'
                          ? 'bg-[#2563EB] text-white'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      Live Voice
                    </button>
                  </div>

                  <span className="text-xs font-mono font-semibold text-[#475569] dark:text-[#94A3B8] tabular-nums">
                    {responses.length} / {questions.length}
                  </span>

                  <button
                    type="button"
                    onClick={closeInterviewWindow}
                    aria-label="Close interview window"
                    className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#475569] hover:text-[#0F172A] hover:border-[#EF4444] dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Interview Room Body */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300">
                    {error}
                  </div>
                )}

                {/* Question Navigation Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-5 py-3.5 dark:bg-[#111827] dark:border-[#1E293B]">
                  <div className="flex flex-wrap items-center gap-2">
                    {questions.map((q, idx) => {
                      const answered = responses.some((r) => r.questionId === q.id);
                      return (
                        <motion.button
                          key={q.id}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => goToQuestion(idx)}
                          className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md border transition-colors ${
                            currentIdx === idx
                              ? 'bg-[#2563EB] border-[#2563EB] text-white'
                              : answered
                                ? 'border-[#10B981] text-[#10B981]'
                                : 'border-[#E2E8F0] text-[#475569] hover:border-[#2563EB] dark:border-[#1E293B]'
                          }`}
                        >
                          Q{idx + 1}
                        </motion.button>
                      );
                    })}
                  </div>

                  <span className="text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
                    {responses.length} of {questions.length} Questions Evaluated
                  </span>
                </div>

                {/* LIVE VOICE AI INTERVIEW ROOM PANEL */}
                {interviewMode === 'live' && currentQuestion && (
                  <div className="rounded-xl border border-[#2563EB]/30 bg-gradient-to-br from-[#EFF6FF] via-white to-[#F8FAFC] p-6 space-y-5 dark:from-[#0F172A] dark:via-[#111827] dark:to-[#0B1120] dark:border-[#2563EB]/40">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="relative flex items-center justify-center">
                          {(liveStage === 'listening' || liveStage === 'asking' || liveStage === 'reviewing') && (
                            <motion.span
                              aria-hidden="true"
                              initial={{ scale: 1, opacity: 0.55 }}
                              animate={{ scale: 1.55, opacity: 0 }}
                              transition={{ duration: 1.3, repeat: Infinity, ease: 'easeOut' }}
                              className={`absolute inset-0 rounded-full pointer-events-none ${
                                liveStage === 'listening' ? 'bg-[#EF4444]' : 'bg-[#2563EB]'
                              }`}
                            />
                          )}
                          <div
                            className={`relative z-10 h-11 w-11 rounded-full flex items-center justify-center text-white shadow-md ${
                              liveStage === 'listening'
                                ? 'bg-[#EF4444]'
                                : liveStage === 'evaluating'
                                  ? 'bg-[#F59E0B]'
                                  : 'bg-[#2563EB]'
                            }`}
                          >
                            {liveStage === 'listening' || liveStage === 'asking' || liveStage === 'reviewing' ? (
                              <LiveWaveBars active />
                            ) : (
                              <Bot className="h-5 w-5" />
                            )}
                          </div>
                        </div>

                        <div>
                          <p className="font-display text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                            Live Voice AI Interviewer
                          </p>
                          <p className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">
                            {liveStage === 'asking'
                              ? 'Asking question aloud...'
                              : liveStage === 'listening'
                                ? 'Listening to your spoken answer...'
                                : liveStage === 'evaluating'
                                  ? 'Evaluating your answer & preparing improvements...'
                                  : liveStage === 'reviewing'
                                    ? 'Speaking evaluation & improvements...'
                                    : currentResponse
                                      ? 'Answer evaluated — review feedback or move to next question'
                                      : 'Ready — click Speak Your Answer or Replay Question'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void speakInterviewPrompt(
                              `Question ${currentIdx + 1}. ${currentQuestion.questionText}`,
                              'asking',
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#2563EB] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#F8FAFC]"
                        >
                          <Volume2 className="h-3.5 w-3.5 text-[#2563EB]" />
                          Speak Question
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const next = !liveVoiceEnabled;
                            setLiveVoiceEnabled(next);
                            if (!next) stopAllVoicePlayback();
                          }}
                          aria-label={liveVoiceEnabled ? 'Mute AI interviewer voice' : 'Unmute AI interviewer voice'}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#475569] hover:text-[#0F172A] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8]"
                        >
                          {liveVoiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                        </button>

                        {(liveStage === 'asking' || liveStage === 'reviewing') && (
                          <button
                            type="button"
                            onClick={stopAllVoicePlayback}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0F172A] px-2.5 py-1.5 text-xs font-semibold text-white"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            Stop Audio
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Active Question Card */}
                <AnimatePresence mode="wait">
                  {currentQuestion && (
                    <motion.div
                      key={`${interviewMode}-${currentQuestion.id}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2, ease: EASE_SETTLE }}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5 dark:bg-[#111827] dark:border-[#1E293B]"
                    >
                      <div>
                        <p className="text-xs font-medium text-[#2563EB]">
                          Question {currentIdx + 1} · {currentQuestion.category}
                        </p>
                        <h3 className="mt-2 font-display text-lg font-semibold leading-snug">
                          {currentQuestion.questionText}
                        </h3>
                      </div>

                      {!currentResponse ? (
                        interviewMode === 'live' ? (
                          <div className="space-y-4">
                            {/* Primary Live Voice Answer Controls */}
                            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-4 dark:bg-[#0B1120] dark:border-[#1E293B]">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                {!listening ? (
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => startVoiceCapture(false)}
                                    className="inline-flex items-center gap-2.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                                  >
                                    <Mic className="h-4 w-4" />
                                    Speak Your Answer
                                  </button>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-2.5">
                                    <button
                                      type="button"
                                      onClick={handleLiveStopAndEvaluate}
                                      className="inline-flex items-center gap-2 rounded-lg bg-[#EF4444] hover:bg-red-600 px-4 py-2.5 text-sm font-semibold text-white"
                                    >
                                      <LiveWaveBars active />
                                      Finish Speaking &amp; Get AI Review
                                    </button>
                                    <button
                                      type="button"
                                      onClick={toggleVoiceCapture}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#475569] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8]"
                                    >
                                      <MicOff className="h-3.5 w-3.5" />
                                      Pause Mic
                                    </button>
                                  </div>
                                )}

                                {submitting && <TypingIndicator label="Evaluating spoken response..." />}
                              </div>

                              {liveTranscriptPreview && (
                                <p className="text-xs font-medium text-[#EF4444] dark:text-[#FCA5A5]">
                                  Live capture: {liveTranscriptPreview}
                                </p>
                              )}

                              <div>
                                <label className="block text-[11px] font-medium text-[#475569] dark:text-[#94A3B8] mb-1">
                                  Captured Voice Transcript (editable before evaluating)
                                </label>
                                <textarea
                                  rows={4}
                                  value={answerText}
                                  onChange={(e) => setAnswerText(e.target.value)}
                                  placeholder="Click 'Speak Your Answer' above and speak clearly into your microphone, or type/edit here..."
                                  className="w-full rounded-lg border border-[#E2E8F0] bg-white p-3 text-sm focus:outline-none focus:border-[#2563EB] dark:bg-[#111827] dark:border-[#1E293B]"
                                />
                              </div>

                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  disabled={submitting || !answerText.trim()}
                                  onClick={() => void evaluateAnswerText(answerText)}
                                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#10B981] hover:bg-emerald-600 rounded-lg disabled:opacity-45"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  {submitting ? 'Evaluating Answer...' : 'Evaluate & Hear Feedback'}
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <form onSubmit={handleSubmitAnswer} className="space-y-3">
                            <textarea
                              rows={5}
                              required
                              value={answerText}
                              onChange={(e) => setAnswerText(e.target.value)}
                              placeholder="Structure your answer clearly (e.g., Situation, Task, Action, Result or system trade-offs)..."
                              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-sm focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B]"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              {voiceSupported ? (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.96 }}
                                  onClick={toggleVoiceCapture}
                                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                                    listening
                                      ? 'border-red-500 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                                      : 'border-[#E2E8F0] text-[#0F172A] hover:border-[#2563EB] dark:border-[#1E293B] dark:text-[#F8FAFC]'
                                  }`}
                                >
                                  {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                                  <span>{listening ? 'Stop Dictation' : 'Voice Answer (Speech-to-Text)'}</span>
                                  {listening && <LiveWaveBars active colorClass="bg-red-600 dark:bg-red-300" />}
                                </motion.button>
                              ) : (
                                <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                                  Voice dictation unavailable in this browser
                                </span>
                              )}

                              <motion.button
                                type="submit"
                                whileHover={{ y: -1 }}
                                whileTap={{ scale: 0.98 }}
                                transition={{ duration: 0.14, ease: EASE_SETTLE }}
                                disabled={submitting || !answerText.trim()}
                                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50"
                              >
                                <Send className="h-4 w-4" />
                                {submitting ? 'Evaluating Answer...' : 'Submit Answer'}
                              </motion.button>
                            </div>
                          </form>
                        )
                      ) : (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.24, ease: EASE_SETTLE }}
                          className="space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] p-4 text-sm dark:bg-[#0B1120]">
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                                Your Response {currentAvgScore !== null ? `· Overall ${currentAvgScore}/100` : ''}
                              </p>
                              <p className="text-[#0F172A] dark:text-[#F8FAFC]">{currentResponse.answerText}</p>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                void speakInterviewPrompt(
                                  currentResponse.spokenReview ||
                                    `${currentResponse.feedback}. Suggested improvement: ${currentResponse.improvedAnswerExample}`,
                                  'reviewing',
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#2563EB] hover:border-[#2563EB] shrink-0 dark:bg-[#111827] dark:border-[#1E293B]"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                              Hear AI Review
                            </button>
                          </div>

                          <motion.div
                            variants={containerStagger}
                            initial="hidden"
                            animate="visible"
                            className="grid grid-cols-3 sm:grid-cols-6 gap-2"
                          >
                            {[
                              { label: 'Relevance', val: currentResponse.scores.relevance },
                              { label: 'Accuracy', val: currentResponse.scores.technicalAccuracy },
                              { label: 'Clarity', val: currentResponse.scores.clarity },
                              { label: 'Comm.', val: currentResponse.scores.communication },
                              { label: 'Solving', val: currentResponse.scores.problemSolving },
                              { label: 'Structure', val: currentResponse.scores.structure },
                            ].map((sc, idx) => (
                              <motion.div
                                key={sc.label}
                                variants={itemFadeUp}
                                className="rounded-lg border border-[#E2E8F0] p-2.5 text-center space-y-1.5 dark:border-[#1E293B]"
                              >
                                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{sc.label}</p>
                                <p className="font-mono text-sm font-bold tabular-nums text-[#2563EB]">
                                  <AnimatedNumber value={sc.val} />
                                </p>
                                <AnimatedProgressBar percent={sc.val} heightClass="h-1" delay={idx * 0.04} />
                              </motion.div>
                            ))}
                          </motion.div>

                          <div className="space-y-3 text-xs leading-relaxed">
                            <div>
                              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                How Your Answer Was (Evaluator Feedback)
                              </p>
                              <p className="mt-1 text-[#475569] dark:text-[#94A3B8]">{currentResponse.feedback}</p>
                            </div>
                            <div>
                              <p className="font-semibold text-[#10B981]">
                                Improvements &amp; Stronger Answer Example
                              </p>
                              <p className="mt-1 text-[#475569] dark:text-[#94A3B8]">
                                {currentResponse.improvedAnswerExample}
                              </p>
                            </div>
                            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:bg-[#0B1120] dark:border-[#1E293B]">
                              <p className="font-semibold text-[#2563EB]">AI Follow-Up Question</p>
                              <p className="mt-1 text-[#0F172A] dark:text-[#F8FAFC]">{currentResponse.followUpQuestion}</p>
                            </div>
                          </div>

                          {currentIdx < questions.length - 1 && (
                            <motion.button
                              type="button"
                              whileHover={{ x: 2 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => goToQuestion(currentIdx + 1)}
                              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
                            >
                              {interviewMode === 'live'
                                ? `Ask Question ${currentIdx + 2} by Voice →`
                                : `Continue to Question ${currentIdx + 2} →`}
                            </motion.button>
                          )}
                        </motion.div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Final Performance Report */}
                <AnimatePresence>
                  {radarData.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.28, ease: EASE_SETTLE }}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center dark:bg-[#111827] dark:border-[#1E293B]"
                    >
                      <div className="md:col-span-6">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#10B981]">
                          <CheckCircle2 className="h-4 w-4" />
                          {activeSession.status === 'completed' ? 'Final Session Report' : 'Live Session Progress'}
                        </div>
                        <h3 className="mt-1 font-display text-lg font-bold">
                          {activeSession.overallScore !== null
                            ? `Overall Score: ${activeSession.overallScore}/100`
                            : 'Rubric Competency Profile'}
                        </h3>
                        <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
                          {activeSession.finalFeedback ||
                            'Answer all remaining questions in this session to finalize your comprehensive performance score.'}
                        </p>
                      </div>
                      <div className="md:col-span-6 h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <RadarChart data={radarData}>
                            <PolarGrid stroke="#E2E8F0" />
                            <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11, fill: '#475569' }} />
                            <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} />
                            <Radar dataKey="score" stroke="#2563EB" fill="#2563EB" fillOpacity={0.22} />
                          </RadarChart>
                        </ResponsiveContainer>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
