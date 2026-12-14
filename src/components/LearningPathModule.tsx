import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, CheckCircle2, Clock, GitBranch, HelpCircle, List, Workflow } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PlatformUser } from '../types/platform.ts';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  EASE_SETTLE,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';
import { LearningFlowChart, LearningTreeChart } from './LearningRoadmapVisuals.tsx';

interface LearningModuleItem {
  id: number;
  stepOrder: number;
  title: string;
  objectives: string[];
  topics: string[];
  estimatedHours: number;
  resources: Array<{ title: string; type: string; provider: string }>;
  assignmentTask: string;
  quizQuestions: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
  status: 'not_started' | 'in_progress' | 'completed';
  progressPercent: number;
}

interface LearningPathItem {
  id: number;
  targetGoal: string;
  weeklyHours: number;
  summary: string;
  modules: LearningModuleItem[];
}

interface LearningPathModuleProps {
  user: PlatformUser;
}

export function LearningPathModule({ user }: LearningPathModuleProps) {
  const [targetGoal, setTargetGoal] = useState('Machine Learning Engineer');
  const [currentSkills, setCurrentSkills] = useState('Python, SQL, Basic Statistics');
  const [weeklyHours, setWeeklyHours] = useState(12);
  const [experienceLevel, setExperienceLevel] = useState('Intermediate Undergraduate');

  const [paths, setPaths] = useState<LearningPathItem[]>([]);
  const [activePath, setActivePath] = useState<LearningPathItem | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'flow' | 'tree'>('list');
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadPaths() {
    try {
      const res = await authFetch(`/api/learning/${user.id}`);
      const data = await res.json();
      if (res.ok) {
        const list: LearningPathItem[] = data.paths || [];
        setPaths(list);
        if (list.length > 0) {
          setActivePath((prev) => list.find((p) => p.id === prev?.id) || list[0]);
        }
      }
    } catch {
      // handled cleanly
    }
  }

  useEffect(() => {
    loadPaths();
  }, [user.id]);

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    try {
      const res = await authFetch('/api/ai/learning/generate', {
        method: 'POST',
        body: JSON.stringify({
          targetGoal,
          currentSkills: currentSkills.split(',').map((s) => s.trim()).filter(Boolean),
          weeklyHours,
          experienceLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate learning path.');
      await loadPaths();
      setActivePath({ ...data.path, modules: data.modules });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate learning path.');
    } finally {
      setGenerating(false);
    }
  }

  async function updateModuleStatus(mod: LearningModuleItem, nextStatus: 'not_started' | 'in_progress' | 'completed') {
    const nextPct = nextStatus === 'completed' ? 100 : nextStatus === 'in_progress' ? 50 : 0;
    try {
      const res = await authFetch('/api/learning/progress', {
        method: 'PUT',
        body: JSON.stringify({
          moduleId: mod.id,
          status: nextStatus,
          progressPercent: nextPct,
          completedTopics: nextStatus === 'completed' ? mod.topics : [],
        }),
      });
      if (res.ok) {
        await loadPaths();
      }
    } catch {
      // handled cleanly
    }
  }

  const totalHours = activePath?.modules.reduce((s, m) => s + m.estimatedHours, 0) || 0;
  const overallProgress = activePath?.modules.length
    ? Math.round(activePath.modules.reduce((s, m) => s + m.progressPercent, 0) / activePath.modules.length)
    : 0;

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <p className="text-xs font-medium text-[#2563EB]">Module 06 · Sequenced Roadmaps &amp; Practice Quizzes</p>
        <h1 className="mt-1 font-display text-2xl font-bold">Personalized Learning Path Generator</h1>
        <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
          Turn career goals and skill gaps into structured stage-by-stage curricula with resources, assignments, and quizzes.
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4">
          <form
            onSubmit={handleGenerate}
            className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <h2 className="font-display text-base font-semibold">Create or Adjust Roadmap</h2>
            <div>
              <label className="block text-xs font-medium mb-1">Target Role or Skill Goal</label>
              <input
                type="text"
                required
                value={targetGoal}
                onChange={(e) => setTargetGoal(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Existing Skills</label>
              <input
                type="text"
                value={currentSkills}
                onChange={(e) => setCurrentSkills(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Hours / Week</label>
                <input
                  type="number"
                  min="2"
                  max="50"
                  value={weeklyHours}
                  onChange={(e) => setWeeklyHours(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Current Level</label>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                >
                  <option>Beginner</option>
                  <option>Intermediate Undergraduate</option>
                  <option>Final Year / Job-Ready</option>
                </select>
              </div>
            </div>
            <motion.button
              type="submit"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.14, ease: EASE_SETTLE }}
              disabled={generating}
              className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              {generating ? 'Designing Curriculum...' : 'Generate Learning Path'}
            </motion.button>
          </form>

          {paths.length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2 dark:bg-[#111827] dark:border-[#1E293B]">
              <p className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">Saved Roadmaps</p>
              {paths.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePath(p)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                    activePath?.id === p.id
                      ? 'border-[#2563EB] bg-white dark:bg-[#0B1120]'
                      : 'border-[#E2E8F0] hover:border-[#2563EB]/50 dark:border-[#1E293B]'
                  }`}
                >
                  <p className="font-semibold truncate">{p.targetGoal}</p>
                  <p className="text-[#475569] dark:text-[#94A3B8] mt-0.5">
                    {p.modules.length} stages · {p.weeklyHours} hrs/wk
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-5">
          <AnimatePresence mode="wait">
            {!activePath ? (
              <motion.div
                key="empty-path"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-12 text-center dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <BookOpen className="h-9 w-9 text-[#2563EB] mx-auto mb-3" />
                <h2 className="font-display text-lg font-semibold">No Learning Roadmap Generated Yet</h2>
                <p className="mt-1.5 text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                  Enter your target goal and weekly availability to build a sequenced study plan with assignments and practice quizzes.
                </p>
              </motion.div>
            ) : (
              <motion.div
                key={`path-${activePath.id}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: EASE_SETTLE }}
                className="space-y-5"
              >
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                        {activePath.weeklyHours} hrs/week · Total {totalHours} hrs (~{Math.ceil(totalHours / Math.max(1, activePath.weeklyHours))} weeks)
                      </p>
                      <h2 className="mt-1 font-display text-xl font-bold">{activePath.targetGoal}</h2>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-[#475569] dark:text-[#94A3B8]">Overall Progress</span>
                      <p className="font-mono text-2xl font-bold tabular-nums text-[#10B981]">
                        <AnimatedNumber value={overallProgress} suffix="%" />
                      </p>
                    </div>
                  </div>
                  <div className="mt-3">
                    <AnimatedProgressBar percent={overallProgress} colorClass="bg-[#10B981]" heightClass="h-2" />
                  </div>
                  <p className="mt-3 text-sm text-[#475569] dark:text-[#94A3B8]">{activePath.summary}</p>

                  {/* View Mode Switcher: List / Flow Chart / Tree Chart */}
                  <div className="mt-4 pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                      Roadmap View
                    </span>
                    <div
                      role="tablist"
                      aria-label="Learning path view mode"
                      className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === 'list'}
                        onClick={() => setViewMode('list')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          viewMode === 'list'
                            ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#1E293B] dark:text-white'
                            : 'text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white'
                        }`}
                      >
                        <List className="h-3.5 w-3.5" />
                        Stage List
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === 'flow'}
                        onClick={() => setViewMode('flow')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          viewMode === 'flow'
                            ? 'bg-white text-[#2563EB] shadow-sm dark:bg-[#1E293B] dark:text-[#60A5FA]'
                            : 'text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white'
                        }`}
                      >
                        <Workflow className="h-3.5 w-3.5" />
                        Flow Chart
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === 'tree'}
                        onClick={() => setViewMode('tree')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          viewMode === 'tree'
                            ? 'bg-white text-[#2563EB] shadow-sm dark:bg-[#1E293B] dark:text-[#60A5FA]'
                            : 'text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white'
                        }`}
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        Tree Chart
                      </button>
                    </div>
                  </div>
                </div>

                {viewMode === 'flow' ? (
                  <LearningFlowChart
                    path={activePath}
                    totalHours={totalHours}
                    overallProgress={overallProgress}
                    onUpdateStatus={updateModuleStatus}
                    quizAnswers={quizAnswers}
                    onSelectQuizAnswer={(key, optIdx) =>
                      setQuizAnswers((prev) => ({ ...prev, [key]: optIdx }))
                    }
                  />
                ) : viewMode === 'tree' ? (
                  <LearningTreeChart
                    path={activePath}
                    totalHours={totalHours}
                    overallProgress={overallProgress}
                    onUpdateStatus={updateModuleStatus}
                    quizAnswers={quizAnswers}
                    onSelectQuizAnswer={(key, optIdx) =>
                      setQuizAnswers((prev) => ({ ...prev, [key]: optIdx }))
                    }
                  />
                ) : (
                <motion.div
                  variants={containerStagger}
                  initial="hidden"
                  animate="visible"
                  className="space-y-4"
                >
                  {activePath.modules.map((mod) => (
                    <motion.div
                      key={mod.id}
                      variants={itemFadeUp}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-xs text-[#2563EB] flex items-center gap-2">
                            <span>Stage {String(mod.stepOrder).padStart(2, '0')}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 text-[#475569] dark:text-[#94A3B8]">
                              <Clock className="h-3 w-3" /> {mod.estimatedHours} hrs
                            </span>
                          </p>
                          <h3 className="mt-1 font-display text-lg font-semibold">{mod.title}</h3>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {(['not_started', 'in_progress', 'completed'] as const).map((st) => (
                            <motion.button
                              key={st}
                              type="button"
                              whileTap={{ scale: 0.95 }}
                              onClick={() => updateModuleStatus(mod, st)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                                mod.status === st
                                  ? st === 'completed'
                                    ? 'bg-[#10B981] border-[#10B981] text-white'
                                    : 'bg-[#2563EB] border-[#2563EB] text-white'
                                  : 'border-[#E2E8F0] text-[#475569] hover:border-[#2563EB] dark:border-[#1E293B] dark:text-[#94A3B8]'
                              }`}
                            >
                              {st === 'not_started' ? 'Not Started' : st === 'in_progress' ? 'In Progress' : 'Completed'}
                            </motion.button>
                          ))}
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div>
                          <p className="font-semibold mb-1">Learning Objectives</p>
                          <ul className="space-y-1 text-[#475569] dark:text-[#94A3B8]">
                            {mod.objectives.map((o) => (
                              <li key={o} className="flex items-start gap-1.5">
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                                <span>{o}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold mb-1">Core Topics</p>
                          <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                            {mod.topics.join(' · ')}
                          </p>
                          <p className="font-semibold mt-3 mb-1">Practical Assignment</p>
                          <p className="text-[#0F172A] dark:text-[#F8FAFC]">{mod.assignmentTask}</p>
                        </div>
                      </div>

                      {mod.resources.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] text-xs">
                          <span className="font-semibold mr-2">Resources:</span>
                          <span className="text-[#475569] dark:text-[#94A3B8]">
                            {mod.resources.map((r) => `${r.title} (${r.provider})`).join(' · ')}
                          </span>
                        </div>
                      )}

                      {/* Interactive Stage Quiz */}
                      {mod.quizQuestions.length > 0 && (
                        <div className="mt-4 pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-3">
                          <p className="text-xs font-semibold flex items-center gap-1.5">
                            <HelpCircle className="h-3.5 w-3.5 text-[#2563EB]" />
                            Practice Knowledge Check
                          </p>
                          {mod.quizQuestions.map((q, qIdx) => {
                            const key = `${mod.id}-${qIdx}`;
                            const chosen = quizAnswers[key];
                            return (
                              <div key={key} className="rounded-lg bg-[#F8FAFC] p-3.5 text-xs dark:bg-[#0B1120]">
                                <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{q.question}</p>
                                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {q.options.map((opt, optIdx) => {
                                    const isSelected = chosen === optIdx;
                                    const isCorrect = q.correctIndex === optIdx;
                                    return (
                                      <motion.button
                                        key={opt}
                                        type="button"
                                        whileTap={{ scale: 0.98 }}
                                        onClick={() => setQuizAnswers((prev) => ({ ...prev, [key]: optIdx }))}
                                        className={`text-left px-3 py-2 rounded-md border transition-colors ${
                                          chosen === undefined
                                            ? 'border-[#E2E8F0] bg-white hover:border-[#2563EB] dark:bg-[#111827] dark:border-[#1E293B]'
                                            : isCorrect
                                              ? 'border-[#10B981] bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                                              : isSelected
                                                ? 'border-red-400 bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200'
                                                : 'border-[#E2E8F0] bg-white opacity-70 dark:bg-[#111827] dark:border-[#1E293B]'
                                        }`}
                                      >
                                        {opt}
                                      </motion.button>
                                    );
                                  })}
                                </div>
                                <AnimatePresence>
                                  {chosen !== undefined && (
                                    <motion.p
                                      initial={{ opacity: 0, y: 4 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      exit={{ opacity: 0 }}
                                      transition={{ duration: 0.2, ease: EASE_SETTLE }}
                                      className="mt-2 text-[#475569] dark:text-[#94A3B8]"
                                    >
                                      {q.explanation}
                                    </motion.p>
                                  )}
                                </AnimatePresence>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </motion.div>
                  ))}
                </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
