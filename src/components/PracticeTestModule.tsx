import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ClipboardCheck,
  History,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { MotionButton, MotionCard, MotionReveal } from './ui/MotionPrimitives.tsx';

interface PracticeQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
  topicTag?: string;
}

interface PracticeTestRecord {
  id: number;
  subject: string;
  difficulty: string;
  questionCount: number;
  questions: PracticeQuestion[];
  selectedAnswers: number[] | null;
  score: number | null;
  percentage: number | null;
  status: 'in_progress' | 'completed';
  createdAt: string;
  completedAt: string | null;
}

interface TopicStat {
  topic: string;
  correct: number;
  total: number;
}

const SUGGESTED_SUBJECTS = [
  'Data Structures & Algorithms',
  'Operating Systems',
  'Database Management Systems',
  'Machine Learning',
  'Computer Networks',
  'Linear Algebra & Probability',
  'Object-Oriented Programming',
  'Organic Chemistry',
];

const QUESTION_COUNT_PRESETS = [5, 10, 15, 20] as const;

export function PracticeTestModule() {
  const [subject, setSubject] = useState('');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [difficulty, setDifficulty] = useState<'Mixed' | 'Easy' | 'Intermediate' | 'Hard'>('Mixed');
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingTestId, setDeletingTestId] = useState<number | null>(null);

  const [history, setHistory] = useState<PracticeTestRecord[]>([]);
  const [activeTest, setActiveTest] = useState<PracticeTestRecord | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [topicBreakdown, setTopicBreakdown] = useState<TopicStat[]>([]);

  async function loadHistory() {
    setLoadingHistory(true);
    try {
      const res = await authFetch('/api/practice-tests');
      const data = await res.json();
      if (res.ok) {
        setHistory(data.tests || []);
      }
    } catch {
      // ignore initial load error
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);

  async function generatePracticeQuiz(targetSubject: string, count: number, diff: string) {
    const cleanSubject = targetSubject.trim();
    if (!cleanSubject) {
      setError('Please enter a subject to generate your practice quiz.');
      return;
    }
    const clampedCount = Math.min(20, Math.max(5, Math.round(count)));

    setError(null);
    setGenerating(true);
    setTopicBreakdown([]);
    try {
      const res = await authFetch('/api/ai/practice-tests/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: cleanSubject,
          questionCount: clampedCount,
          difficulty: diff,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI practice test.');

      const created: PracticeTestRecord = data.test;
      setActiveTest(created);
      setCurrentIdx(0);
      setAnswers(new Array(created.questions.length).fill(-1));
      await loadHistory();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate practice quiz.');
    } finally {
      setGenerating(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void generatePracticeQuiz(subject, questionCount, difficulty);
  }

  async function handleSubmitTest() {
    if (!activeTest || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch(`/api/ai/practice-tests/${activeTest.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedAnswers: answers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit practice test.');

      setActiveTest(data.test);
      setTopicBreakdown(data.topicBreakdown || []);
      await loadHistory();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to grade practice test.');
    } finally {
      setSubmitting(false);
    }
  }

  async function deletePracticeTest(testId: number) {
    if (!window.confirm('Delete this practice test and its review? This cannot be undone.')) return;
    setDeletingTestId(testId);
    setError(null);
    try {
      const res = await authFetch(`/api/practice-tests/${testId}`, { method: 'DELETE' });
      const data = await res.json() as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to delete practice test.');

      setHistory((previous) => previous.filter((test) => test.id !== testId));
      if (activeTest?.id === testId) {
        setActiveTest(null);
        setTopicBreakdown([]);
        setCurrentIdx(0);
        setAnswers([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete practice test.');
    } finally {
      setDeletingTestId(null);
    }
  }

  function openSavedTest(test: PracticeTestRecord) {
    setError(null);
    setActiveTest(test);
    setCurrentIdx(0);
    setAnswers(
      test.selectedAnswers && test.selectedAnswers.length === test.questions.length
        ? test.selectedAnswers
        : new Array(test.questions.length).fill(-1),
    );
    if (test.status === 'completed' && test.selectedAnswers) {
      const map = new Map<string, TopicStat>();
      test.questions.forEach((q, idx) => {
        const tag = q.topicTag || test.subject;
        const cur = map.get(tag) || { topic: tag, correct: 0, total: 0 };
        cur.total += 1;
        if (test.selectedAnswers?.[idx] === q.correctIndex) cur.correct += 1;
        map.set(tag, cur);
      });
      setTopicBreakdown(Array.from(map.values()));
    } else {
      setTopicBreakdown([]);
    }
  }

  const answeredCount = answers.filter((a) => a !== -1).length;

  return (
    <div className="space-y-6">
      <MotionReveal>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">AI Practice Tests</h1>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
              Enter any subject and choose 5 to 20 randomized AI-generated questions for instant self-assessment and detailed explanations.
            </p>
          </div>
          {activeTest && (
            <button
              type="button"
              onClick={() => {
                setActiveTest(null);
                setTopicBreakdown([]);
                setCurrentIdx(0);
                setAnswers([]);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold hover:border-[#2563EB] dark:bg-[#111827] dark:border-[#1E293B] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Practice Tests
            </button>
          )}
        </div>
      </MotionReveal>

      {error && (
        <div className="rounded-lg border border-[#EF4444]/40 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* Generator Setup Card */}
      {!activeTest && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <MotionCard className="lg:col-span-7 p-6 space-y-5">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Sparkles className="h-4 w-4 text-[#2563EB]" />
              Configure Random AI Practice Quiz
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  Subject or Topic
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Operating Systems, Organic Chemistry, Python Asyncio, Macroeconomics"
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {SUGGESTED_SUBJECTS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setSubject(item)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                        subject === item
                          ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] font-semibold dark:bg-[#1E3A8A]/30 dark:text-[#93C5FD]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#2563EB]/50 dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              {/* Question Count 5-20 */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:bg-[#0B1120] dark:border-[#1E293B] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="practice-question-count"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]"
                  >
                    Number of Questions (5 to 20)
                  </label>
                  <span className="font-mono text-sm font-bold text-[#2563EB] tabular-nums">
                    {questionCount} Questions
                  </span>
                </div>

                <input
                  id="practice-question-count"
                  type="range"
                  min={5}
                  max={20}
                  step={1}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full accent-[#2563EB]"
                />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {QUESTION_COUNT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuestionCount(preset)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold tabular-nums border transition-colors ${
                          questionCount === preset
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white text-[#475569] border-[#E2E8F0] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8]'
                        }`}
                      >
                        {preset} Qs
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-[#475569] dark:text-[#94A3B8] tabular-nums">
                    Min 5 · Max 20
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  Difficulty Level
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(['Mixed', 'Easy', 'Intermediate', 'Hard'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDifficulty(level)}
                      className={`py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        difficulty === level
                          ? 'bg-[#0F172A] text-white border-[#0F172A] dark:bg-[#2563EB] dark:border-[#2563EB]'
                          : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:text-[#0F172A] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <MotionButton
                type="submit"
                disabled={generating || !subject.trim()}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {generating
                  ? `Generating ${questionCount} Random Questions...`
                  : `Generate ${questionCount}-Question Practice Test`}
              </MotionButton>
            </form>
          </MotionCard>

          {/* Practice History */}
          <MotionCard className="lg:col-span-5 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <History className="h-4 w-4 text-[#2563EB]" />
                Recent Practice Tests
              </div>
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8] tabular-nums">
                {history.length} saved
              </span>
            </div>

            {loadingHistory ? (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Loading saved practice tests...</p>
            ) : history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center dark:border-[#1E293B]">
                <p className="text-xs font-semibold">No practice attempts yet</p>
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-1">
                  Enter any subject on the left to create your first randomized AI practice quiz.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 flex flex-col gap-3 dark:bg-[#0B1120] dark:border-[#1E293B] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{item.subject}</p>
                      <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5 tabular-nums">
                        {item.questionCount} Qs · {item.difficulty} ·{' '}
                        {item.status === 'completed'
                          ? `${item.score}/${item.questionCount} (${item.percentage}%)`
                          : 'In Progress'}
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-2 shrink-0">
                      <button
                          type="button"
                          onClick={() => openSavedTest(item)}
                          className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[11px] font-semibold hover:border-[#2563EB] hover:text-[#2563EB] dark:bg-[#111827] dark:border-[#1E293B] whitespace-nowrap"
                      >
                          {item.status === 'completed' ? 'Review' : 'Resume'}
                      </button>
                      <button
                          type="button"
                          disabled={deletingTestId === item.id}
                          onClick={() => void deletePracticeTest(item.id)}
                          aria-label={`Delete ${item.subject} practice test`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#64748B] hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:bg-[#111827] dark:border-[#1E293B] dark:hover:border-red-900 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                      >
                          {deletingTestId === item.id ? (
                            <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </MotionCard>
        </div>
      )}

      {/* Active Test Runner (In Progress) */}
      {activeTest && activeTest.status === 'in_progress' && (
        <MotionCard className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
            <div>
              <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                AI Practice Test · {activeTest.difficulty}
              </span>
              <h2 className="text-base font-bold mt-0.5">{activeTest.subject}</h2>
            </div>

            <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
              <span className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] font-semibold dark:bg-[#0B1120] dark:border-[#1E293B]">
                Answered: {answeredCount}/{activeTest.questionCount}
              </span>
            </div>
          </div>

          {/* Question Grid Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeTest.questions.map((q, idx) => {
              const picked = answers[idx] !== -1;
              const current = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={`h-8 w-8 rounded-lg text-xs font-semibold tabular-nums border transition-colors ${
                    current
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : picked
                        ? 'bg-[#ECFDF5] text-[#047857] border-[#10B981]/40 dark:bg-[#064E3B]/30 dark:text-[#6EE7B7]'
                        : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {(() => {
            const q = activeTest.questions[currentIdx];
            if (!q) return null;
            return (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#0B1120] dark:border-[#1E293B]">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono text-[11px] font-semibold text-[#2563EB] tabular-nums">
                      Question {currentIdx + 1} of {activeTest.questionCount}
                    </span>
                    {q.topicTag && (
                      <span className="font-mono text-[11px] text-[#475569] dark:text-[#94A3B8]">
                        {q.topicTag}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold leading-relaxed">{q.question}</p>
                </div>

                <div className="space-y-2.5">
                  {q.options.map((opt, oIdx) => {
                    const selected = answers[currentIdx] === oIdx;
                    return (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() =>
                          setAnswers((prev) => {
                            const next = [...prev];
                            next[currentIdx] = oIdx;
                            return next;
                          })
                        }
                        className={`w-full text-left px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-3 transition-colors ${
                          selected
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF] dark:bg-[#1E3A8A]/30 dark:text-[#93C5FD]'
                            : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] dark:bg-[#111827] dark:border-[#1E293B] dark:hover:bg-[#0B1120]'
                        }`}
                      >
                        <span
                          className={`h-6 w-6 rounded-md flex items-center justify-center font-mono text-[11px] font-bold shrink-0 ${
                            selected
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-[#F1F5F9] text-[#475569] dark:bg-[#1E293B] dark:text-[#94A3B8]'
                          }`}
                        >
                          {String.fromCharCode(65 + oIdx)}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="flex items-center justify-between pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B]">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold disabled:opacity-40 dark:border-[#1E293B]"
            >
              Previous
            </button>

            <div className="flex items-center gap-2">
              {currentIdx < activeTest.questionCount - 1 && (
                <button
                  type="button"
                  onClick={() => setCurrentIdx((i) => Math.min(activeTest.questionCount - 1, i + 1))}
                  className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold dark:bg-[#334155]"
                >
                  Next Question
                </button>
              )}

              <MotionButton
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitTest()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#10B981] text-white text-xs font-semibold hover:bg-[#059669] disabled:opacity-50"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                {submitting ? 'Grading...' : 'Submit Practice Test'}
              </MotionButton>
            </div>
          </div>
        </MotionCard>
      )}

      {/* Completed Practice Test Scorecard + Full Answer Review */}
      {activeTest && activeTest.status === 'completed' && (
        <div className="space-y-6">
          <MotionCard className="p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <span className="font-mono text-[11px] font-semibold text-[#10B981]">
                  Practice Test Completed · {activeTest.difficulty}
                </span>
                <h2 className="text-lg font-bold mt-0.5">{activeTest.subject}</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold tabular-nums dark:bg-[#0B1120] dark:border-[#1E293B]">
                  <Award className="h-4 w-4 text-[#10B981]" />
                  Score: {activeTest.score}/{activeTest.questionCount} ({activeTest.percentage}%)
                </div>

                <button
                  type="button"
                  disabled={deletingTestId === activeTest.id}
                  onClick={() => void deletePracticeTest(activeTest.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Test
                </button>

                <MotionButton
                  type="button"
                  disabled={generating}
                  onClick={() =>
                    void generatePracticeQuiz(
                      activeTest.subject,
                      activeTest.questionCount,
                      activeTest.difficulty,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {generating ? 'Generating...' : 'New Random Set'}
                </MotionButton>
              </div>
            </div>

            {topicBreakdown.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {topicBreakdown.map((t) => {
                  const pct = Math.round((t.correct / Math.max(1, t.total)) * 100);
                  return (
                    <div
                      key={t.topic}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:bg-[#0B1120] dark:border-[#1E293B]"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                        <span className="truncate">{t.topic}</span>
                        <span className="tabular-nums text-[#2563EB]">
                          {t.correct}/{t.total} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#2563EB]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </MotionCard>

          <div className="space-y-3">
            {activeTest.questions.map((q, idx) => {
              const picked = activeTest.selectedAnswers?.[idx] ?? -1;
              const isCorrect = picked === q.correctIndex;
              return (
                <MotionCard key={q.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                        Q{idx + 1} {q.topicTag ? `· ${q.topicTag}` : ''}
                      </span>
                      <p className="text-xs font-bold mt-1">{q.question}</p>
                    </div>
                    {isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981] shrink-0">
                        <CheckCircle2 className="h-4 w-4" />
                        Correct
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#EF4444] shrink-0">
                        <XCircle className="h-4 w-4" />
                        Incorrect
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {q.options.map((opt, oIdx) => {
                      const isAns = oIdx === q.correctIndex;
                      const isUserPick = oIdx === picked;
                      return (
                        <div
                          key={oIdx}
                          className={`px-3 py-2 rounded-lg border ${
                            isAns
                              ? 'border-[#10B981]/50 bg-[#ECFDF5] text-[#047857] font-semibold dark:bg-[#064E3B]/30 dark:text-[#6EE7B7]'
                              : isUserPick
                                ? 'border-[#EF4444]/50 bg-[#FEF2F2] text-[#991B1B] dark:bg-[#7F1D1D]/25 dark:text-[#FCA5A5]'
                                : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]'
                          }`}
                        >
                          {String.fromCharCode(65 + oIdx)}. {opt}
                        </div>
                      );
                    })}
                  </div>

                  {q.explanation && (
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] pt-1">
                      <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Explanation:</strong> {q.explanation}
                    </p>
                  )}
                </MotionCard>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
