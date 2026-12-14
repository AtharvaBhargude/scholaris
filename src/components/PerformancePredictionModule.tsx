import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, CheckCircle2, Info, Sparkles } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PlatformUser } from '../types/platform.ts';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  EASE_SETTLE,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';

interface PerformancePredictionModuleProps {
  user: PlatformUser;
}

interface PredictionReport {
  id: number;
  predictedScoreRange: string;
  predictedGpa: number;
  riskLevel: 'low' | 'moderate' | 'elevated';
  confidenceScore: number;
  modelMetrics: {
    modelName: string;
    r2: number;
    mae: number;
    accuracy: number;
    trainingSamples: number;
  };
  contributingFactors: Array<{
    factor: string;
    value: string;
    impactWeight: number;
    direction: 'positive' | 'neutral' | 'negative';
    explanation: string;
  }>;
  atRiskSubjects: Array<{
    courseCode: string;
    courseTitle: string;
    currentAverage: number;
    attendancePct: number;
    riskNote: string;
  }>;
  aiRecommendations: string[];
  createdAt: string;
}

export function PerformancePredictionModule({ user }: PerformancePredictionModuleProps) {
  const [students, setStudents] = useState<Array<{ id: number; fullName: string; studentCode: string }>>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(user.id);
  const [prediction, setPrediction] = useState<PredictionReport | null>(null);
  const [modelMetrics, setModelMetrics] = useState<PredictionReport['modelMetrics'] | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiWarning, setAiWarning] = useState<string | null>(null);

  useEffect(() => {
    authFetch('/api/students')
      .then((r) => r.json())
      .then((d) => {
        const list = d.students || [];
        setStudents(list);
        if (user.role !== 'student' && list.length > 0) {
          setSelectedStudentId(list[0].id);
        }
      })
      .catch(() => {});
  }, [user.id, user.role]);

  useEffect(() => {
    if (!selectedStudentId) return;
    authFetch(`/api/ai/performance/${selectedStudentId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.modelMetrics) setModelMetrics(d.modelMetrics);
        setPrediction(d.predictions?.[0] ?? null);
      })
      .catch(() => {});
  }, [selectedStudentId]);

  async function handleRunPrediction() {
    setError(null);
    setAiWarning(null);
    setRunning(true);
    try {
      const res = await authFetch('/api/ai/performance/predict', {
        method: 'POST',
        body: JSON.stringify({ studentUserId: selectedStudentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Prediction failed.');
      setPrediction(data.prediction);
      if (data.prediction?.modelMetrics) setModelMetrics(data.prediction.modelMetrics);
      if (data.aiWarning) setAiWarning(data.aiWarning);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to run ML prediction.');
    } finally {
      setRunning(false);
    }
  }

  const activeMetrics = prediction?.modelMetrics || modelMetrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <div>
          <p className="text-xs font-medium text-[#2563EB]">Module 03 · Supervised Random Forest Model</p>
          <h1 className="mt-1 font-display text-2xl font-bold">Student Performance Prediction</h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Analyzes PostgreSQL attendance, assignments, and internal marks to forecast score ranges and subject-level risks.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start">
          {user.role !== 'student' && students.length > 0 && (
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(Number(e.target.value))}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm dark:bg-[#111827] dark:border-[#1E293B]"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.studentCode})
                </option>
              ))}
            </select>
          )}
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_SETTLE }}
            disabled={running}
            onClick={handleRunPrediction}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Activity className={`h-4 w-4 ${running ? 'animate-spin' : ''}`} />
            {running ? 'Running ML Pipeline...' : 'Run Prediction'}
          </motion.button>
        </div>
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

      <AnimatePresence>
        {aiWarning && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 flex items-center justify-between gap-3 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-200"
          >
            <span>{aiWarning}</span>
            <button
              type="button"
              onClick={handleRunPrediction}
              disabled={running}
              className="font-semibold underline shrink-0"
            >
              Retry AI Tips
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Model Transparency & Evaluation Metrics */}
      {activeMetrics && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <div>
            <span className="text-[#475569] dark:text-[#94A3B8]">Model Architecture</span>
            <p className="mt-1 font-medium text-[#0F172A] dark:text-[#F8FAFC]">{activeMetrics.modelName}</p>
          </div>
          <div>
            <span className="text-[#475569] dark:text-[#94A3B8]">Holdout R² Score</span>
            <p className="mt-1 font-mono font-semibold text-sm tabular-nums text-[#2563EB]">
              <AnimatedNumber value={activeMetrics.r2} decimals={2} />
            </p>
          </div>
          <div>
            <span className="text-[#475569] dark:text-[#94A3B8]">Mean Absolute Error</span>
            <p className="mt-1 font-mono font-semibold text-sm tabular-nums">
              ±<AnimatedNumber value={activeMetrics.mae} decimals={2} suffix=" pts" />
            </p>
          </div>
          <div>
            <span className="text-[#475569] dark:text-[#94A3B8]">Risk Classification Acc.</span>
            <p className="mt-1 font-mono font-semibold text-sm tabular-nums text-[#10B981]">
              <AnimatedNumber value={activeMetrics.accuracy} decimals={1} suffix="%" /> (n={activeMetrics.trainingSamples} train)
            </p>
          </div>
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        {!prediction ? (
          <motion.div
            key="empty-pred"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <Activity className="h-9 w-9 text-[#2563EB] mx-auto mb-3" />
            <h2 className="font-display text-lg font-semibold">No Prediction Generated Yet</h2>
            <p className="mt-1.5 text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
              Click &ldquo;Run Prediction&rdquo; to evaluate real attendance, coursework, and midterm scores through the trained Random Forest ensemble.
            </p>
          </motion.div>
        ) : (
          <motion.div
            key={`pred-${prediction.id}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: EASE_SETTLE }}
            className="space-y-6"
          >
            {/* Prediction Summary Strip */}
            <motion.div
              variants={containerStagger}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-1 md:grid-cols-3 gap-4"
            >
              <motion.div
                variants={itemFadeUp}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Predicted Final Score Range</p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#2563EB]">
                  {prediction.predictedScoreRange}
                </p>
                <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                  Ensemble confidence:{' '}
                  <span className="font-mono">
                    <AnimatedNumber value={Math.round(prediction.confidenceScore * 100)} suffix="%" />
                  </span>
                </p>
              </motion.div>

              <motion.div
                variants={itemFadeUp}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Projected Term GPA</p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                  <AnimatedNumber value={prediction.predictedGpa} decimals={2} />{' '}
                  <span className="text-xs font-normal">/ 10</span>
                </p>
                <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">Statistical projection, not a guarantee</p>
              </motion.div>

              <motion.div
                variants={itemFadeUp}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Academic Risk Indicator</p>
                <div className="mt-2 flex items-center gap-2">
                  {prediction.riskLevel === 'low' ? (
                    <span className="inline-flex items-center gap-1.5 font-display text-xl font-bold text-[#10B981]">
                      <CheckCircle2 className="h-5 w-5" />
                      Low Risk
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-display text-xl font-bold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-5 w-5" />
                      {prediction.riskLevel === 'elevated' ? 'Elevated Risk' : 'Moderate Risk'}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                  Based on attendance &amp; assessment velocity
                </p>
              </motion.div>
            </motion.div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Explainable Feature Attribution */}
              <div className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]">
                <h2 className="font-display text-base font-semibold">Feature Attribution &amp; Contributing Factors</h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mb-4">
                  How each academic input influences the model&apos;s projected range
                </p>
                <div className="space-y-4">
                  {prediction.contributingFactors.map((f, idx) => (
                    <div key={f.factor} className="pb-3.5 border-b border-[#E2E8F0] last:border-0 last:pb-0 dark:border-[#1E293B]">
                      <div className="flex items-center justify-between text-sm mb-1.5">
                        <span className="font-medium">{f.factor}</span>
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {f.value} · Weight {f.impactWeight}%
                        </span>
                      </div>
                      <AnimatedProgressBar
                        percent={Math.min(100, f.impactWeight * 2)}
                        colorClass={
                          f.direction === 'positive'
                            ? 'bg-[#10B981]'
                            : f.direction === 'negative'
                              ? 'bg-amber-500'
                              : 'bg-[#2563EB]'
                        }
                        delay={idx * 0.05}
                      />
                      <p className="mt-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">{f.explanation}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Subject Chart + AI Recommendations */}
              <div className="lg:col-span-5 space-y-6">
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]">
                  <h2 className="font-display text-base font-semibold mb-3">Subject-Wise Current Averages</h2>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={prediction.atRiskSubjects} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis dataKey="courseCode" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Bar dataKey="currentAverage" name="Current Avg (%)" fill="#2563EB" radius={[4, 4, 0, 0]} barSize={32} animationDuration={650} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 dark:bg-[#111827] dark:border-[#1E293B]">
                  <div className="flex items-center gap-2 mb-3">
                    <Sparkles className="h-4 w-4 text-[#2563EB]" />
                    <h2 className="font-display text-base font-semibold">Personalized Improvement Actions</h2>
                  </div>
                  {prediction.aiRecommendations.length === 0 ? (
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      AI study tips were temporarily unavailable during this run. Click &ldquo;Run Prediction&rdquo; to refresh personalized tips.
                    </p>
                  ) : (
                    <ul className="space-y-2.5 text-xs leading-relaxed text-[#0F172A] dark:text-[#F8FAFC]">
                      {prediction.aiRecommendations.map((rec, i) => (
                        <motion.li
                          key={i}
                          initial={{ opacity: 0, x: -4 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.2, delay: i * 0.05, ease: EASE_SETTLE }}
                          className="flex items-start gap-2"
                        >
                          <span className="font-mono text-[#2563EB] font-semibold">{i + 1}.</span>
                          <span>{rec}</span>
                        </motion.li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {/* Subject Risk Table */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]">
              <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">Subject-Level Diagnostic Breakdown</h2>
                <span className="inline-flex items-center gap-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                  <Info className="h-3.5 w-3.5" />
                  Forecasts are statistical estimates, not guaranteed final grades
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F8FAFC] text-left text-xs text-[#475569] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                    <tr>
                      <th className="px-6 py-3 font-medium">Course</th>
                      <th className="px-6 py-3 font-medium text-right">Current Avg</th>
                      <th className="px-6 py-3 font-medium text-right">Attendance</th>
                      <th className="px-6 py-3 font-medium">Diagnostic Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {prediction.atRiskSubjects.map((sub) => (
                      <tr key={sub.courseCode} className="hover:bg-[#F8FAFC]/60 transition-colors dark:hover:bg-[#0B1120]/40">
                        <td className="px-6 py-3.5">
                          <span className="font-mono text-xs font-semibold text-[#2563EB] mr-2">{sub.courseCode}</span>
                          <span className="font-medium">{sub.courseTitle}</span>
                        </td>
                        <td className="px-6 py-3.5 font-mono text-right tabular-nums">{sub.currentAverage}%</td>
                        <td className="px-6 py-3.5 font-mono text-right tabular-nums">{sub.attendancePct}%</td>
                        <td className="px-6 py-3.5 text-xs text-[#475569] dark:text-[#94A3B8]">{sub.riskNote}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
