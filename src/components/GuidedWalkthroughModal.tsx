import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Lightbulb,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NavSection, PlatformUser } from '../types/platform.ts';
import { EASE_SETTLE, TypingIndicator } from './ui/MotionPrimitives.tsx';

export interface WalkthroughStep {
  tabId: NavSection;
  title: string;
  headline: string;
  explanation: string;
  uses: string[];
  quickTip: string;
}

interface GuidedWalkthroughModalProps {
  mode: 'closed' | 'prompt' | 'tour';
  user: PlatformUser;
  onStartTour: () => void;
  onSkipOrFinish: () => void;
  onSwitchTab: (tab: NavSection) => void;
}

export function GuidedWalkthroughModal({
  mode,
  user,
  onStartTour,
  onSkipOrFinish,
  onSwitchTab,
}: GuidedWalkthroughModalProps) {
  const [steps, setSteps] = useState<WalkthroughStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [loadingSteps, setLoadingSteps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const speechEpochRef = useRef(0);
  const voiceEnabledRef = useRef(voiceEnabled);

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  function stopVoice() {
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
    setIsSpeaking(false);
  }

  useEffect(() => {
    const handleGlobalStop = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }>).detail;
      if (detail?.source !== 'walkthrough') {
        stopVoice();
      }
    };
    window.addEventListener('scholaris:stop-voice', handleGlobalStop);
    return () => {
      window.removeEventListener('scholaris:stop-voice', handleGlobalStop);
      stopVoice();
    };
  }, []);

  function speakViaSynth(text: string, myEpoch: number) {
    if (myEpoch !== speechEpochRef.current || !voiceEnabledRef.current) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    utteranceRef.current = utterance;
    utterance.onstart = () => {
      if (myEpoch === speechEpochRef.current) setIsSpeaking(true);
    };
    utterance.onend = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      if (myEpoch === speechEpochRef.current) setIsSpeaking(false);
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      if (myEpoch === speechEpochRef.current) setIsSpeaking(false);
    };
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  async function speakStep(step: WalkthroughStep, forcePlay = false) {
    stopVoice();
    if (!forcePlay && !voiceEnabledRef.current) return;

    window.dispatchEvent(new CustomEvent('scholaris:stop-voice', { detail: { source: 'walkthrough' } }));
    const myEpoch = ++speechEpochRef.current;
    const narration = `${step.title}. ${step.explanation} ${step.quickTip}`;

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    setIsSpeaking(true);

    try {
      const res = await authFetch('/api/ai/voice-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: narration }),
        signal: controller.signal,
      });

      if (myEpoch !== speechEpochRef.current || (!forcePlay && !voiceEnabledRef.current)) {
        return;
      }

      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string | null; mimeType?: string | null };
        if (myEpoch !== speechEpochRef.current || (!forcePlay && !voiceEnabledRef.current)) {
          return;
        }
        if (data.audioBase64) {
          const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
          audioRef.current = audio;
          audio.onended = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch === speechEpochRef.current) setIsSpeaking(false);
          };
          audio.onerror = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (myEpoch === speechEpochRef.current) speakViaSynth(narration, myEpoch);
          };
          try {
            await audio.play();
            return;
          } catch {
            if (audioRef.current === audio) audioRef.current = null;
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

    if (myEpoch !== speechEpochRef.current || (!forcePlay && !voiceEnabledRef.current)) {
      return;
    }
    speakViaSynth(narration, myEpoch);
  }

  // Load AI-tailored walkthrough steps whenever tour mode activates
  useEffect(() => {
    if (mode !== 'tour') {
      stopVoice();
      return;
    }

    let cancelled = false;
    async function fetchWalkthrough() {
      setError(null);
      setStepIndex(0);
      if (steps.length > 0) {
        onSwitchTab(steps[0].tabId);
        void speakStep(steps[0]);
        return;
      }
      setLoadingSteps(true);
      try {
        const res = await authFetch('/api/ai/walkthrough', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load AI walkthrough.');
        if (cancelled) return;
        const loaded: WalkthroughStep[] = data.steps || [];
        setSteps(loaded);
        if (loaded.length > 0) {
          onSwitchTab(loaded[0].tabId);
          void speakStep(loaded[0]);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to generate walkthrough.');
        }
      } finally {
        if (!cancelled) setLoadingSteps(false);
      }
    }

    void fetchWalkthrough();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  function goToStep(nextIdx: number) {
    if (nextIdx < 0 || nextIdx >= steps.length) return;
    setStepIndex(nextIdx);
    const target = steps[nextIdx];
    onSwitchTab(target.tabId);
    void speakStep(target);
  }

  function handleSkip() {
    stopVoice();
    onSkipOrFinish();
  }

  useEffect(() => {
    if (mode === 'closed') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  const currentStep = steps[stepIndex];
  const firstName = user.fullName.split(' ')[0] || user.fullName;

  return (
    <AnimatePresence>
      {mode === 'prompt' && (
        <div
          key="walkthrough-prompt"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.22, ease: EASE_SETTLE }}
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl dark:bg-[#111827] dark:border-[#1E293B] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0 dark:bg-[#1E3A8A]/30 dark:text-[#60A5FA]">
                <Compass className="h-5 w-5" />
              </div>
              <button
                type="button"
                onClick={handleSkip}
                aria-label="Skip guided tour"
                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <p className="font-mono text-[11px] font-semibold text-[#2563EB]">
                AI Workspace Go-Through · {user.role.toUpperCase()}
              </p>
              <h2 className="font-display text-lg font-bold mt-1">
                Want an AI walkthrough of every tab, {firstName}?
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1.5 leading-relaxed">
                Our AI guide will walk through all 11 tabs—showing each screen live and explaining what it does and how you can use it. You can skip at any time or replay it later from the sidebar.
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:bg-[#0B1120] dark:hover:text-white whitespace-nowrap"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Skip for Now
              </button>
              <button
                type="button"
                onClick={onStartTour}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Start AI Go-Through
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {mode === 'tour' && (
        <div
          key="walkthrough-tour"
          className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 pointer-events-none"
        >
          <motion.section
            aria-label="AI Guided Walkthrough"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.24, ease: EASE_SETTLE }}
            className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] dark:bg-[#0B1120] dark:border-[#1E293B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-8 w-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">
                    AI Go-Through {currentStep ? `· ${currentStep.title}` : ''}
                  </p>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] tabular-nums">
                    {loadingSteps
                      ? 'Preparing personalized explanations...'
                      : steps.length > 0
                        ? `Tab ${stepIndex + 1} of ${steps.length}${isSpeaking ? ' · Reading aloud' : ''}`
                        : 'Platform overview'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceEnabled;
                    setVoiceEnabled(next);
                    if (!next) {
                      stopVoice();
                    } else if (currentStep) {
                      void speakStep(currentStep, true);
                    }
                  }}
                  title={voiceEnabled ? 'Mute walkthrough voice' : 'Enable walkthrough voice'}
                  aria-label={voiceEnabled ? 'Mute walkthrough voice' : 'Enable walkthrough voice'}
                  className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[11px] font-semibold text-[#475569] hover:text-[#0F172A] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white whitespace-nowrap"
                >
                  {voiceEnabled ? <Volume2 className="h-3.5 w-3.5 text-[#2563EB]" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Muted'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSkip}
                  className="h-8 px-3 inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white text-[11px] font-semibold text-[#475569] hover:text-[#EF4444] hover:border-[#EF4444]/40 dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8] whitespace-nowrap"
                >
                  <SkipForward className="h-3 w-3" />
                  Skip
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 max-h-[55dvh] overflow-y-auto">
              {loadingSteps ? (
                <div className="py-6 flex flex-col items-center justify-center gap-2">
                  <TypingIndicator label="AI is preparing your personalized tour across every tab..." />
                </div>
              ) : error ? (
                <div className="space-y-3">
                  <p className="rounded-lg border border-[#EF4444]/40 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
                    {error}
                  </p>
                  <button
                    type="button"
                    onClick={handleSkip}
                    className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold"
                  >
                    Close Walkthrough
                  </button>
                </div>
              ) : currentStep ? (
                <motion.div
                  key={currentStep.tabId}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: EASE_SETTLE }}
                  className="space-y-3.5"
                >
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {currentStep.headline}
                    </h3>
                    <p className="text-xs text-[#334155] dark:text-[#CBD5E1] mt-1.5 leading-relaxed">
                      {currentStep.explanation}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                      How to use {currentStep.title}
                    </p>
                    <div className="space-y-1.5">
                      {currentStep.uses.map((useItem, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 text-xs text-[#0F172A] dark:text-[#E2E8F0]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                          <span>{useItem}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#475569] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]">
                    <Lightbulb className="h-3.5 w-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Tip:</strong> {currentStep.quickTip}
                    </span>
                  </div>
                </motion.div>
              ) : null}
            </div>

            {/* Step Progress & Controls */}
            {!loadingSteps && steps.length > 0 && (
              <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-[#F8FAFC] dark:bg-[#0B1120] dark:border-[#1E293B] space-y-3">
                <div className="grid grid-cols-11 gap-1.5" role="tablist" aria-label="Walkthrough steps">
                  {steps.map((s, idx) => {
                    const active = idx === stepIndex;
                    const visited = idx < stepIndex;
                    return (
                      <button
                        key={s.tabId}
                        type="button"
                        onClick={() => goToStep(idx)}
                        title={`${idx + 1}. ${s.title}`}
                        aria-label={`Jump to ${s.title}`}
                        className={`h-1.5 rounded-full transition-colors ${
                          active
                            ? 'bg-[#2563EB]'
                            : visited
                              ? 'bg-[#10B981]'
                              : 'bg-[#CBD5E1] hover:bg-[#94A3B8] dark:bg-[#334155]'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={stepIndex === 0}
                      onClick={() => goToStep(stepIndex - 1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold disabled:opacity-40 dark:bg-[#111827] dark:border-[#1E293B] whitespace-nowrap"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back
                    </button>

                    {currentStep && (
                      <button
                        type="button"
                        onClick={() => void speakStep(currentStep, true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-medium text-[#475569] hover:text-[#2563EB] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8] whitespace-nowrap"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        Replay Voice
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {stepIndex < steps.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => goToStep(stepIndex + 1)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] whitespace-nowrap"
                      >
                        Next Tab
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSkip}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#10B981] text-white text-xs font-semibold hover:bg-[#059669] whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Finish Tour
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
