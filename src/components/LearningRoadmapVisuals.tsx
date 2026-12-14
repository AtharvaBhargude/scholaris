import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDown,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Flag,
  GitBranch,
  HelpCircle,
  PlayCircle,
  Target,
  Workflow,
} from 'lucide-react';
import { AnimatedProgressBar, EASE_SETTLE } from './ui/MotionPrimitives.tsx';

export interface LearningModuleNode {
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

export interface LearningPathGraphData {
  id: number;
  targetGoal: string;
  weeklyHours: number;
  summary: string;
  modules: LearningModuleNode[];
}

interface VisualViewProps {
  path: LearningPathGraphData;
  totalHours: number;
  overallProgress: number;
  onUpdateStatus: (mod: LearningModuleNode, status: 'not_started' | 'in_progress' | 'completed') => void;
  quizAnswers: Record<string, number>;
  onSelectQuizAnswer: (key: string, optIdx: number) => void;
}

function StatusLabel({ status }: { status: LearningModuleNode['status'] }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] dark:text-[#34D399]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Completed
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
        <PlayCircle className="h-3.5 w-3.5 shrink-0" />
        In Progress
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
      <Circle className="h-3.5 w-3.5 shrink-0" />
      Not Started
    </span>
  );
}

function StageInspectorPanel({
  mod,
  onUpdateStatus,
  quizAnswers,
  onSelectQuizAnswer,
}: {
  mod: LearningModuleNode | null;
  onUpdateStatus: (mod: LearningModuleNode, status: 'not_started' | 'in_progress' | 'completed') => void;
  quizAnswers: Record<string, number>;
  onSelectQuizAnswer: (key: string, optIdx: number) => void;
}) {
  if (!mod) return null;

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4 dark:bg-[#111827] dark:border-[#1E293B]">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
            <span className="font-mono font-semibold text-[#2563EB]">
              Stage {String(mod.stepOrder).padStart(2, '0')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="h-3 w-3" />
              {mod.estimatedHours} hrs
            </span>
            <span aria-hidden="true">·</span>
            <StatusLabel status={mod.status} />
          </div>
          <h3 className="mt-1 font-display text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            {mod.title}
          </h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(['not_started', 'in_progress', 'completed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onUpdateStatus(mod, st)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                mod.status === st
                  ? st === 'completed'
                    ? 'bg-[#059669] border-[#059669] text-white'
                    : 'bg-[#2563EB] border-[#2563EB] text-white'
                  : 'border-[#E2E8F0] text-[#475569] hover:border-[#2563EB] dark:border-[#1E293B] dark:text-[#94A3B8]'
              }`}
            >
              {st === 'not_started' ? 'Not Started' : st === 'in_progress' ? 'In Progress' : 'Completed'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div>
          <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5">Learning Objectives</p>
          <ul className="space-y-1 text-[#475569] dark:text-[#94A3B8]">
            {mod.objectives.map((obj) => (
              <li key={obj} className="flex items-start gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                <span>{obj}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3">
          <div>
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1">Core Topics</p>
            <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">{mod.topics.join(' · ')}</p>
          </div>
          <div>
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1">Practical Assignment</p>
            <p className="text-[#0F172A] dark:text-[#E2E8F0]">{mod.assignmentTask}</p>
          </div>
        </div>
      </div>

      {mod.resources.length > 0 && (
        <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] text-xs">
          <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mr-2">Resources:</span>
          <span className="text-[#475569] dark:text-[#94A3B8]">
            {mod.resources.map((r) => `${r.title} (${r.provider})`).join(' · ')}
          </span>
        </div>
      )}

      {mod.quizQuestions.length > 0 && (
        <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2.5">
          <p className="text-xs font-semibold flex items-center gap-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
            <HelpCircle className="h-3.5 w-3.5 text-[#2563EB]" />
            Stage Knowledge Check
          </p>
          {mod.quizQuestions.map((q, qIdx) => {
            const key = `${mod.id}-${qIdx}`;
            const chosen = quizAnswers[key];
            return (
              <div key={key} className="rounded-lg bg-[#F8FAFC] p-3 text-xs dark:bg-[#0B1120]">
                <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{q.question}</p>
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = chosen === optIdx;
                    const isCorrect = q.correctIndex === optIdx;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => onSelectQuizAnswer(key, optIdx)}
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
                      </button>
                    );
                  })}
                </div>
                {chosen !== undefined && (
                  <p className="mt-2 text-[#475569] dark:text-[#94A3B8]">{q.explanation}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LearningFlowChart({
  path,
  totalHours,
  overallProgress,
  onUpdateStatus,
  quizAnswers,
  onSelectQuizAnswer,
}: VisualViewProps) {
  const orderedModules = useMemo(
    () => [...path.modules].sort((a, b) => a.stepOrder - b.stepOrder),
    [path.modules],
  );
  const [selectedId, setSelectedId] = useState<number>(orderedModules[0]?.id ?? 0);

  useEffect(() => {
    if (!orderedModules.some((m) => m.id === selectedId)) {
      setSelectedId(orderedModules[0]?.id ?? 0);
    }
  }, [orderedModules, selectedId]);

  const selectedMod = orderedModules.find((m) => m.id === selectedId) || orderedModules[0] || null;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:p-6 dark:bg-[#0B1120] dark:border-[#1E293B]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
          <div>
            <p className="text-xs font-semibold text-[#2563EB] flex items-center gap-1.5">
              <Workflow className="h-3.5 w-3.5" />
              Sequential Flow Chart
            </p>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
              Follow the milestone flow from start to target readiness. Click any stage node to inspect details or update progress.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#475569] dark:text-[#94A3B8]">
            <StatusLabel status="completed" />
            <StatusLabel status="in_progress" />
            <StatusLabel status="not_started" />
          </div>
        </div>

        {/* Flow Chart Diagram Canvas */}
        <div className="flex flex-col items-center">
          {/* Start Node */}
          <div className="w-full max-w-md rounded-xl border border-[#2563EB]/40 bg-white px-5 py-3.5 text-center shadow-sm dark:bg-[#111827] dark:border-[#3B82F6]/40">
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#2563EB]">
              <Target className="h-3.5 w-3.5" />
              <span>Start Roadmap</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{path.weeklyHours} hrs/wk</span>
            </div>
            <p className="mt-1 font-display text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              {path.targetGoal}
            </p>
          </div>

          {orderedModules.map((mod, idx) => {
            const isSelected = selectedMod?.id === mod.id;
            const connectorStroke =
              mod.status === 'completed'
                ? 'text-[#10B981]'
                : mod.status === 'in_progress'
                  ? 'text-[#2563EB]'
                  : 'text-[#94A3B8] dark:text-[#475569]';

            const nodeBorder = isSelected
              ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
              : mod.status === 'completed'
                ? 'border-[#10B981]/60 hover:border-[#10B981]'
                : mod.status === 'in_progress'
                  ? 'border-[#2563EB]/60 hover:border-[#2563EB]'
                  : 'border-[#E2E8F0] hover:border-[#2563EB]/60 dark:border-[#1E293B]';

            return (
              <div key={mod.id} className="w-full flex flex-col items-center">
                {/* Vertical Flow Connector Arrow */}
                <div className={`flex flex-col items-center py-1 ${connectorStroke}`} aria-hidden="true">
                  <div className="w-px h-5 bg-current" />
                  <ArrowDown className="h-4 w-4 -mt-1" />
                </div>

                {/* Stage Process Node + Branching Checkpoint Node */}
                <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                  <div className="hidden lg:block lg:col-span-2" />

                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.99 }}
                    transition={{ duration: 0.14, ease: EASE_SETTLE }}
                    onClick={() => setSelectedId(mod.id)}
                    className={`lg:col-span-6 w-full text-left rounded-xl border bg-white p-4 transition-colors dark:bg-[#111827] ${nodeBorder}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#2563EB]">
                        Stage {String(mod.stepOrder).padStart(2, '0')} · {mod.estimatedHours} hrs
                      </span>
                      <StatusLabel status={mod.status} />
                    </div>
                    <h3 className="mt-1 font-display text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {mod.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-2">
                      {mod.topics.slice(0, 4).join(' · ')}
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <div className="flex-1">
                        <AnimatedProgressBar
                          percent={mod.progressPercent}
                          colorClass={mod.status === 'completed' ? 'bg-[#10B981]' : 'bg-[#2563EB]'}
                          heightClass="h-1.5"
                        />
                      </div>
                      <span className="font-mono text-[11px] text-[#475569] dark:text-[#94A3B8] tabular-nums">
                        {mod.progressPercent}%
                      </span>
                    </div>
                  </motion.button>

                  {/* Branching Checkpoint Connector & Deliverable Node */}
                  <div className="lg:col-span-4 flex items-center gap-2">
                    <div className="hidden lg:flex items-center text-[#94A3B8] dark:text-[#475569]" aria-hidden="true">
                      <div className="w-5 border-t border-dashed border-current" />
                      <ChevronRight className="h-3.5 w-3.5 -ml-1" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedId(mod.id)}
                      className="flex-1 text-left rounded-lg border border-dashed border-[#CBD5E1] bg-white/80 px-3.5 py-2.5 text-xs hover:border-[#2563EB] transition-colors dark:bg-[#111827]/70 dark:border-[#334155]"
                    >
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                        <span>Milestone {idx + 1} Gate</span>
                      </p>
                      <p className="mt-1 text-[#475569] dark:text-[#94A3B8] line-clamp-2">
                        {mod.assignmentTask}
                      </p>
                      <p className="mt-1 text-[11px] font-mono text-[#2563EB] tabular-nums">
                        {mod.quizQuestions.length} quiz check{mod.quizQuestions.length === 1 ? '' : 's'}
                      </p>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Final Outcome Connector + Terminal Node */}
          <div
            className={`flex flex-col items-center py-1 ${
              overallProgress === 100 ? 'text-[#10B981]' : 'text-[#94A3B8] dark:text-[#475569]'
            }`}
            aria-hidden="true"
          >
            <div className="w-px h-5 bg-current" />
            <ArrowDown className="h-4 w-4 -mt-1" />
          </div>

          <div
            className={`w-full max-w-md rounded-xl border px-5 py-3.5 text-center ${
              overallProgress === 100
                ? 'border-[#10B981] bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-[#10B981]/60'
                : 'border-[#E2E8F0] bg-white dark:bg-[#111827] dark:border-[#1E293B]'
            }`}
          >
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#059669] dark:text-[#34D399]">
              <Flag className="h-3.5 w-3.5" />
              <span>Goal Completion</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{overallProgress}% Ready</span>
            </div>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
              {orderedModules.length} Stages · {totalHours} Total Study Hours
            </p>
          </div>
        </div>
      </div>

      {/* Selected Stage Inspector */}
      <StageInspectorPanel
        mod={selectedMod}
        onUpdateStatus={onUpdateStatus}
        quizAnswers={quizAnswers}
        onSelectQuizAnswer={onSelectQuizAnswer}
      />
    </div>
  );
}

interface TreeConnector {
  id: string;
  d: string;
  stroke: string;
  dashed?: boolean;
}

export function LearningTreeChart({
  path,
  totalHours,
  overallProgress,
  onUpdateStatus,
  quizAnswers,
  onSelectQuizAnswer,
}: VisualViewProps) {
  const orderedModules = useMemo(
    () => [...path.modules].sort((a, b) => a.stepOrder - b.stepOrder),
    [path.modules],
  );
  const [selectedId, setSelectedId] = useState<number>(orderedModules[0]?.id ?? 0);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>(() => {
    const init: Record<number, boolean> = {};
    path.modules.forEach((m, i) => {
      init[m.id] = i < 2;
    });
    return init;
  });

  const treeContainerRef = useRef<HTMLDivElement | null>(null);
  const [connectors, setConnectors] = useState<TreeConnector[]>([]);

  useEffect(() => {
    if (!orderedModules.some((m) => m.id === selectedId)) {
      setSelectedId(orderedModules[0]?.id ?? 0);
    }
    setExpandedIds((prev) => {
      const next: Record<number, boolean> = {};
      orderedModules.forEach((m, idx) => {
        next[m.id] = prev[m.id] ?? idx < 2;
      });
      return next;
    });
  }, [orderedModules, selectedId]);

  const computeConnectors = useCallback(() => {
    const container = treeContainerRef.current;
    if (!container) return;

    const rootEl = container.querySelector<HTMLElement>('[data-tree-node="root"]');
    if (!rootEl) {
      setConnectors([]);
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const rootRect = rootEl.getBoundingClientRect();
    const rootRightX = rootRect.right - containerRect.left;
    const rootMidY = rootRect.top - containerRect.top + rootRect.height / 2;

    const nextConnectors: TreeConnector[] = [];

    orderedModules.forEach((mod) => {
      const stageEl = container.querySelector<HTMLElement>(`[data-tree-node="stage-${mod.id}"]`);
      if (!stageEl) return;

      const stageRect = stageEl.getBoundingClientRect();
      const stageLeftX = stageRect.left - containerRect.left;
      const stageRightX = stageRect.right - containerRect.left;
      const stageMidY = stageRect.top - containerRect.top + stageRect.height / 2;

      const strokeColor =
        mod.status === 'completed'
          ? '#10B981'
          : mod.status === 'in_progress'
            ? '#2563EB'
            : '#94A3B8';

      const dx = Math.max(24, (stageLeftX - rootRightX) * 0.5);
      nextConnectors.push({
        id: `root-stage-${mod.id}`,
        d: `M ${rootRightX} ${rootMidY} C ${rootRightX + dx} ${rootMidY}, ${stageLeftX - dx} ${stageMidY}, ${stageLeftX} ${stageMidY}`,
        stroke: strokeColor,
      });

      if (expandedIds[mod.id]) {
        const leafEls = container.querySelectorAll<HTMLElement>(`[data-tree-parent="stage-${mod.id}"]`);
        leafEls.forEach((leafEl, leafIdx) => {
          const leafRect = leafEl.getBoundingClientRect();
          const leafLeftX = leafRect.left - containerRect.left;
          const leafMidY = leafRect.top - containerRect.top + leafRect.height / 2;
          const ldx = Math.max(20, (leafLeftX - stageRightX) * 0.5);
          nextConnectors.push({
            id: `stage-${mod.id}-leaf-${leafIdx}`,
            d: `M ${stageRightX} ${stageMidY} C ${stageRightX + ldx} ${stageMidY}, ${leafLeftX - ldx} ${leafMidY}, ${leafLeftX} ${leafMidY}`,
            stroke: strokeColor,
            dashed: true,
          });
        });
      }
    });

    setConnectors(nextConnectors);
  }, [orderedModules, expandedIds]);

  useLayoutEffect(() => {
    computeConnectors();
    const container = treeContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      computeConnectors();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [computeConnectors]);

  const selectedMod = orderedModules.find((m) => m.id === selectedId) || orderedModules[0] || null;

  function toggleExpand(modId: number) {
    setExpandedIds((prev) => ({ ...prev, [modId]: !prev[modId] }));
  }

  function expandAll(open: boolean) {
    const next: Record<number, boolean> = {};
    orderedModules.forEach((m) => {
      next[m.id] = open;
    });
    setExpandedIds(next);
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:p-6 dark:bg-[#0B1120] dark:border-[#1E293B]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
          <div>
            <p className="text-xs font-semibold text-[#2563EB] flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5" />
              Curriculum Tree Chart
            </p>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
              Hierarchical breakdown from your target goal into stages, core topics, and deliverables. Expand branches or click any stage.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => expandAll(true)}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#E2E8F0] bg-white text-[#475569] hover:border-[#2563EB] hover:text-[#0F172A] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8] whitespace-nowrap shrink-0"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={() => expandAll(false)}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#E2E8F0] bg-white text-[#475569] hover:border-[#2563EB] hover:text-[#0F172A] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8] whitespace-nowrap shrink-0"
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* Horizontal Scroll Wrapper for Wide Desktop Tree + Clean Stacking */}
        <div className="overflow-x-auto pb-2">
          <div
            ref={treeContainerRef}
            className="relative min-w-[760px] grid grid-cols-12 gap-8 items-center py-2"
          >
            {/* Dynamic SVG Bézier Tree Curves */}
            <svg
              className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
              aria-hidden="true"
            >
              {connectors.map((c) => (
                <path
                  key={c.id}
                  d={c.d}
                  fill="none"
                  stroke={c.stroke}
                  strokeWidth={c.dashed ? 1.5 : 2}
                  strokeDasharray={c.dashed ? '4 4' : undefined}
                  strokeOpacity={c.dashed ? 0.65 : 0.8}
                />
              ))}
            </svg>

            {/* Tier 0: Root Goal Node */}
            <div className="col-span-3 relative z-10 flex items-center">
              <div
                data-tree-node="root"
                className="w-full rounded-xl border-2 border-[#2563EB] bg-white p-4 shadow-sm dark:bg-[#111827]"
              >
                <p className="text-[11px] font-semibold text-[#2563EB]">Target Goal Root</p>
                <h3 className="mt-1 font-display text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  {path.targetGoal}
                </h3>
                <div className="mt-2.5 text-xs text-[#475569] dark:text-[#94A3B8] space-y-1">
                  <p className="font-mono tabular-nums">
                    {orderedModules.length} Stages · {totalHours} hrs
                  </p>
                  <p className="font-mono font-semibold text-[#059669] dark:text-[#34D399] tabular-nums">
                    {overallProgress}% Complete
                  </p>
                </div>
              </div>
            </div>

            {/* Tier 1 + Tier 2: Stage Branch Nodes & Expanded Leaf Sub-branches */}
            <div className="col-span-9 relative z-10 space-y-4">
              {orderedModules.map((mod) => {
                const isExpanded = Boolean(expandedIds[mod.id]);
                const isSelected = selectedMod?.id === mod.id;

                return (
                  <div key={mod.id} className="grid grid-cols-9 gap-7 items-center">
                    {/* Tier 1: Stage Branch */}
                    <div className="col-span-4">
                      <div
                        data-tree-node={`stage-${mod.id}`}
                        className={`rounded-xl border bg-white p-3.5 transition-colors dark:bg-[#111827] ${
                          isSelected
                            ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                            : 'border-[#E2E8F0] hover:border-[#2563EB]/60 dark:border-[#1E293B]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedId(mod.id)}
                            className="text-left flex-1 min-w-0"
                          >
                            <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                              Stage {String(mod.stepOrder).padStart(2, '0')} · {mod.estimatedHours}h
                            </span>
                            <p className="mt-0.5 font-display text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                              {mod.title}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleExpand(mod.id)}
                            aria-label={isExpanded ? `Collapse stage ${mod.stepOrder}` : `Expand stage ${mod.stepOrder}`}
                            className="shrink-0 rounded-md border border-[#E2E8F0] p-1 text-[#475569] hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#1E293B] dark:text-[#94A3B8]"
                          >
                            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          </button>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <StatusLabel status={mod.status} />
                          <button
                            type="button"
                            onClick={() => setSelectedId(mod.id)}
                            className="text-[11px] font-medium text-[#2563EB] hover:underline"
                          >
                            Inspect
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Tier 2: Sub-branches (Topics, Objectives, Assignment/Quiz) */}
                    <div className="col-span-5 space-y-2">
                      {isExpanded ? (
                        <>
                          <button
                            type="button"
                            data-tree-parent={`stage-${mod.id}`}
                            onClick={() => setSelectedId(mod.id)}
                            className="w-full text-left rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs hover:border-[#2563EB] transition-colors dark:bg-[#111827] dark:border-[#1E293B]"
                          >
                            <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                              Topics ({mod.topics.length}):
                            </span>{' '}
                            <span className="text-[#475569] dark:text-[#94A3B8]">
                              {mod.topics.slice(0, 4).join(', ')}
                              {mod.topics.length > 4 ? ` +${mod.topics.length - 4} more` : ''}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-tree-parent={`stage-${mod.id}`}
                            onClick={() => setSelectedId(mod.id)}
                            className="w-full text-left rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs hover:border-[#2563EB] transition-colors dark:bg-[#111827] dark:border-[#1E293B]"
                          >
                            <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                              Objectives ({mod.objectives.length}):
                            </span>{' '}
                            <span className="text-[#475569] dark:text-[#94A3B8] line-clamp-1">
                              {mod.objectives[0] || 'Master stage foundations'}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-tree-parent={`stage-${mod.id}`}
                            onClick={() => setSelectedId(mod.id)}
                            className="w-full text-left rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs hover:border-[#2563EB] transition-colors dark:bg-[#111827] dark:border-[#1E293B]"
                          >
                            <span className="font-semibold text-[#2563EB]">
                              Deliverable &amp; Quiz:
                            </span>{' '}
                            <span className="text-[#475569] dark:text-[#94A3B8] line-clamp-1">
                              {mod.assignmentTask} ({mod.quizQuestions.length} Qs)
                            </span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleExpand(mod.id)}
                          className="text-xs text-[#475569] hover:text-[#2563EB] dark:text-[#94A3B8]"
                        >
                          + Show {mod.topics.length} topics, {mod.objectives.length} objectives &amp; deliverable
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Selected Stage Inspector */}
      <StageInspectorPanel
        mod={selectedMod}
        onUpdateStatus={onUpdateStatus}
        quizAnswers={quizAnswers}
        onSelectQuizAnswer={onSelectQuizAnswer}
      />
    </div>
  );
}
