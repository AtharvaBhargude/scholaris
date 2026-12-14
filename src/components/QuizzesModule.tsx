import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Award,
  BarChart3,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  ListChecks,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import * as XLSX from 'xlsx';
import { authFetch } from '../lib/firebase.ts';
import type { PlatformUser } from '../types/platform.ts';
import { MotionCard, MotionButton, MotionReveal } from './ui/MotionPrimitives.tsx';

interface QuizQuestionItem {
  id: string;
  question: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
  marks?: number;
}

interface QuizAttemptSummary {
  id: number;
  quizId: number;
  studentUserId: number;
  answers: number[];
  score: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  totalQuestions: number;
  submittedAt: string;
}

interface QuizRecord {
  id: number;
  title: string;
  description: string | null;
  courseId: number;
  courseCode: string;
  courseTitle: string;
  createdBy: number;
  creatorName: string;
  timeLimitMinutes: number;
  status: 'draft' | 'active' | 'stopped';
  questions: QuizQuestionItem[];
  questionCount: number;
  attemptCount?: number;
  avgPercentage?: number | null;
  myAttempt?: QuizAttemptSummary | null;
  startedAt: string | null;
  stoppedAt: string | null;
  createdAt: string;
}

interface CourseItem {
  id: number;
  code: string;
  title: string;
  facultyUserId: number | null;
}

interface RosterStudent {
  userId: number;
  fullName: string;
  email: string;
  studentCode: string;
  semester: number;
  attendancePct: number;
  totalClasses: number;
  presentClasses: number;
  statusOnDate: 'present' | 'absent' | 'late' | null;
}

interface QuizResultsPayload {
  quiz: QuizRecord;
  attempts: Array<{
    id: number;
    studentUserId: number;
    studentName: string;
    studentEmail: string;
    studentCode: string | null;
    answers: number[];
    score: number;
    maxScore: number;
    percentage: number;
    correctCount: number;
    totalQuestions: number;
    submittedAt: string;
  }>;
  summary: {
    attemptCount: number;
    avgPercentage: number;
    highestPercentage: number;
    lowestPercentage: number;
    passRate: number;
  };
  questionBreakdown: Array<{
    index: number;
    question: string;
    correctHits: number;
    totalAttempts: number;
    accuracyPct: number;
  }>;
}

interface FacultyCohortReport {
  studentReports: Array<{
    userId: number;
    fullName: string;
    email: string;
    studentCode: string;
    department: string;
    semester: number;
    cgpa: number;
    attendancePct: number;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    totalAttendanceRecords: number;
    avgAssessmentPct: number;
    quizAttemptsCount: number;
    avgQuizPct: number | null;
  }>;
  quizSummaries: Array<{
    id: number;
    title: string;
    status: string;
    questionCount: number;
    attemptCount: number;
    avgPercentage: number;
  }>;
}

interface DraftQuestionForm {
  id: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  marks: number;
}

function emptyQuestion(seed = 1): DraftQuestionForm {
  return {
    id: `draft-${Date.now()}-${seed}`,
    question: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    explanation: '',
    marks: 1,
  };
}

function StatusBadge({ status }: { status: 'draft' | 'active' | 'stopped' }) {
  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[#10B981]/35 bg-[#ECFDF5] text-[#047857] dark:bg-[#064E3B]/35 dark:text-[#6EE7B7] text-[11px] font-semibold whitespace-nowrap">
        <Play className="h-3 w-3 fill-current" />
        Live Active
      </span>
    );
  }
  if (status === 'stopped') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[#64748B]/30 bg-[#F1F5F9] text-[#475569] dark:bg-[#1E293B] dark:text-[#94A3B8] text-[11px] font-semibold whitespace-nowrap">
        <Square className="h-3 w-3" />
        Stopped
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[#F59E0B]/35 bg-[#FFFBEB] text-[#B45309] dark:bg-[#78350F]/30 dark:text-[#FCD34D] text-[11px] font-semibold whitespace-nowrap">
      <Clock className="h-3 w-3" />
      Draft
    </span>
  );
}

export function QuizzesModule({ user }: { user: PlatformUser }) {
  const isStaff = user.role === 'faculty' || user.role === 'admin';

  // Shared state
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Faculty tabs
  const [staffTab, setStaffTab] = useState<'quizzes' | 'attendance' | 'reports'>('quizzes');
  const [showBuilder, setShowBuilder] = useState(false);

  // Builder state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(15);
  const [initialStatus, setInitialStatus] = useState<'draft' | 'active'>('active');
  const [questions, setQuestions] = useState<DraftQuestionForm[]>([emptyQuestion(1), emptyQuestion(2)]);
  const [savingQuiz, setSavingQuiz] = useState(false);

  // AI Draft assistant inside builder
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(5);
  const [aiDifficulty, setAiDifficulty] = useState('Intermediate');
  const [draftingAi, setDraftingAi] = useState(false);

  // Quiz Results detail modal/panel
  const [activeResults, setActiveResults] = useState<QuizResultsPayload | null>(null);
  const [loadingResults, setLoadingResults] = useState(false);

  // Bulk Attendance state
  const [attCourseId, setAttCourseId] = useState<number>(0);
  const [attDate, setAttDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [attDraft, setAttDraft] = useState<Record<number, 'present' | 'absent' | 'late'>>({});
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Cohort Reports state
  const [cohortReport, setCohortReport] = useState<FacultyCohortReport | null>(null);
  const [loadingCohort, setLoadingCohort] = useState(false);

  // Student Quiz Runner state
  const [studentTab, setStudentTab] = useState<'live' | 'completed'>('live');
  const [runningQuiz, setRunningQuiz] = useState<QuizRecord | null>(null);
  const [runnerIndex, setRunnerIndex] = useState(0);
  const [runnerAnswers, setRunnerAnswers] = useState<number[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [reviewQuizId, setReviewQuizId] = useState<number | null>(null);

  async function loadQuizzesAndCourses() {
    setLoading(true);
    setError(null);
    try {
      const [quizRes, courseRes] = await Promise.all([
        authFetch('/api/quizzes'),
        authFetch('/api/courses'),
      ]);
      const quizData = await quizRes.json();
      const courseData = await courseRes.json();
      if (!quizRes.ok) throw new Error(quizData.error || 'Failed to load quizzes.');
      setQuizzes(quizData.quizzes || []);

      const allCourses: CourseItem[] = courseData.courses || [];
      const myCourses =
        user.role === 'faculty'
          ? allCourses.filter((c) => c.facultyUserId === user.id)
          : allCourses;
      const list = myCourses.length > 0 ? myCourses : allCourses;
      setCourses(list);
      if (list.length > 0) {
        setSelectedCourseId((prev) => prev || list[0].id);
        setAttCourseId((prev) => prev || list[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load quizzes workspace.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadQuizzesAndCourses();
  }, []);

  async function loadAttendanceRoster(courseId: number, dateStr: string) {
    if (!courseId || !isStaff) return;
    setLoadingRoster(true);
    setError(null);
    try {
      const res = await authFetch(`/api/attendance/course/${courseId}?date=${encodeURIComponent(dateStr)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load course roster.');
      const rows: RosterStudent[] = data.roster || [];
      setRoster(rows);
      const initial: Record<number, 'present' | 'absent' | 'late'> = {};
      rows.forEach((r) => {
        initial[r.userId] = r.statusOnDate ?? 'present';
      });
      setAttDraft(initial);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load class roster.');
    } finally {
      setLoadingRoster(false);
    }
  }

  useEffect(() => {
    if (isStaff && staffTab === 'attendance' && attCourseId) {
      void loadAttendanceRoster(attCourseId, attDate);
    }
  }, [isStaff, staffTab, attCourseId, attDate]);

  async function loadCohortReports() {
    if (!isStaff) return;
    setLoadingCohort(true);
    setError(null);
    try {
      const res = await authFetch('/api/faculty/reports');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load reports.');
      setCohortReport(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load cohort reports.');
    } finally {
      setLoadingCohort(false);
    }
  }

  useEffect(() => {
    if (isStaff && staffTab === 'reports') {
      void loadCohortReports();
    }
  }, [isStaff, staffTab]);

  // Countdown timer for active student quiz
  useEffect(() => {
    if (!runningQuiz || secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          void handleSubmitStudentQuiz(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [runningQuiz, secondsLeft]);

  async function handleAiDraftQuestions() {
    if (!aiTopic.trim()) {
      setError('Enter a topic before asking AI to draft quiz questions.');
      return;
    }
    setDraftingAi(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/ai/quizzes/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: selectedCourseId,
          topic: aiTopic.trim(),
          questionCount: aiCount,
          difficulty: aiDifficulty,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI drafting failed.');

      const drafted: DraftQuestionForm[] = (data.questions || []).map(
        (q: { id?: string; question: string; options: string[]; correctIndex: number; explanation?: string; marks?: number }, i: number) => ({
          id: q.id || `ai-${Date.now()}-${i}`,
          question: q.question,
          options: [
            q.options[0] || '',
            q.options[1] || '',
            q.options[2] || '',
            q.options[3] || '',
          ],
          correctIndex: q.correctIndex ?? 0,
          explanation: q.explanation || '',
          marks: q.marks || 1,
        }),
      );
      if (drafted.length > 0) {
        setQuestions(drafted);
        if (!title.trim()) {
          setTitle(`${aiTopic.trim()} Quiz`);
        }
        setNotice(`Drafted ${drafted.length} editable questions. Review and publish whenever ready.`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to draft questions.');
    } finally {
      setDraftingAi(false);
    }
  }

  async function handleCreateQuiz(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!title.trim() || !selectedCourseId) {
      setError('Please enter a quiz title and select a course.');
      return;
    }

    const validQuestions = questions
      .map((q) => ({
        id: q.id,
        question: q.question.trim(),
        options: q.options.map((o) => o.trim()).filter(Boolean),
        correctIndex: q.correctIndex,
        explanation: q.explanation.trim(),
        marks: Math.max(1, Number(q.marks) || 1),
      }))
      .filter((q) => q.question && q.options.length >= 2);

    if (validQuestions.length === 0) {
      setError('Add at least 1 complete question with at least 2 answer options.');
      return;
    }

    setSavingQuiz(true);
    try {
      const res = await authFetch('/api/quizzes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          courseId: selectedCourseId,
          timeLimitMinutes,
          status: initialStatus,
          questions: validQuestions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create quiz.');

      setNotice(
        initialStatus === 'active'
          ? `Quiz "${title.trim()}" created and started live for students.`
          : `Quiz "${title.trim()}" saved as draft.`,
      );
      setTitle('');
      setDescription('');
      setQuestions([emptyQuestion(1), emptyQuestion(2)]);
      setShowBuilder(false);
      await loadQuizzesAndCourses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save quiz.');
    } finally {
      setSavingQuiz(false);
    }
  }

  async function handleToggleQuizStatus(quizId: number, nextStatus: 'active' | 'stopped' | 'draft') {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/quizzes/${quizId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update quiz status.');
      setNotice(
        nextStatus === 'active'
          ? 'Quiz started — students can now appear and submit answers.'
          : 'Quiz stopped — new submissions are closed.',
      );
      await loadQuizzesAndCourses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to change quiz status.');
    }
  }

  async function handleViewResults(quizId: number) {
    setLoadingResults(true);
    setError(null);
    try {
      const res = await authFetch(`/api/quizzes/${quizId}/results`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load quiz results.');
      setActiveResults(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch quiz results.');
    } finally {
      setLoadingResults(false);
    }
  }

  function handleExportQuizResultsExcel(payload: QuizResultsPayload) {
    const attemptRows = payload.attempts.map((a, idx) => ({
      Rank: idx + 1,
      'Student Code': a.studentCode || '-',
      'Student Name': a.studentName,
      Email: a.studentEmail,
      Score: `${a.score}/${a.maxScore}`,
      'Percentage (%)': a.percentage,
      'Correct Answers': `${a.correctCount}/${a.totalQuestions}`,
      'Submitted At': new Date(a.submittedAt).toLocaleString(),
    }));

    const qRows = payload.questionBreakdown.map((q) => ({
      'Q#': q.index,
      Question: q.question,
      'Correct Responses': q.correctHits,
      'Total Attempts': q.totalAttempts,
      'Accuracy (%)': q.accuracyPct,
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attemptRows.length ? attemptRows : [{ Notice: 'No attempts yet' }]), 'Student Results');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(qRows), 'Question Accuracy');
    XLSX.writeFile(wb, `${payload.quiz.title.replace(/[^a-z0-9]/gi, '_')}_Results.xlsx`);
  }

  function handleExportCohortExcel(report: FacultyCohortReport) {
    const rows = report.studentReports.map((s) => ({
      'Student Code': s.studentCode,
      'Student Name': s.fullName,
      Email: s.email,
      Semester: s.semester,
      CGPA: s.cgpa,
      'Attendance (%)': s.attendancePct,
      'Present Days': s.presentDays,
      'Late Days': s.lateDays,
      'Absent Days': s.absentDays,
      'Quizzes Completed': s.quizAttemptsCount,
      'Quiz Average (%)': s.avgQuizPct ?? 'N/A',
      'Assessment Average (%)': s.avgAssessmentPct,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Cohort Report');
    if (report.quizSummaries.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(report.quizSummaries), 'Quizzes Summary');
    }
    XLSX.writeFile(wb, `Scholaris_Cohort_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  async function handleSaveBulkAttendance() {
    if (!attCourseId || roster.length === 0) return;
    setSavingAttendance(true);
    setError(null);
    setNotice(null);
    try {
      const entries = roster.map((st) => ({
        studentUserId: st.userId,
        status: attDraft[st.userId] || 'present',
      }));
      const res = await authFetch('/api/attendance/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: attCourseId,
          date: attDate,
          entries,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save attendance.');
      setNotice(`Saved attendance for ${data.savedCount} students on ${attDate}.`);
      await loadAttendanceRoster(attCourseId, attDate);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSavingAttendance(false);
    }
  }

  function startStudentQuiz(quiz: QuizRecord) {
    setError(null);
    setNotice(null);
    setRunningQuiz(quiz);
    setRunnerIndex(0);
    setRunnerAnswers(new Array(quiz.questions.length).fill(-1));
    setSecondsLeft(Math.max(1, quiz.timeLimitMinutes) * 60);
  }

  async function handleSubmitStudentQuiz(autoSubmitted = false) {
    if (!runningQuiz || submittingQuiz) return;
    setSubmittingQuiz(true);
    setError(null);
    try {
      const res = await authFetch(`/api/quizzes/${runningQuiz.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: runnerAnswers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Quiz submission failed.');

      const finishedId = runningQuiz.id;
      setRunningQuiz(null);
      setSecondsLeft(0);
      setStudentTab('completed');
      setReviewQuizId(finishedId);
      setNotice(
        autoSubmitted
          ? `Time expired — your quiz was auto-submitted. Score: ${data.attempt.score}/${data.attempt.maxScore} (${data.attempt.percentage}%).`
          : `Quiz submitted! You scored ${data.attempt.score}/${data.attempt.maxScore} (${data.attempt.percentage}%).`,
      );
      await loadQuizzesAndCourses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not submit quiz.');
    } finally {
      setSubmittingQuiz(false);
    }
  }

  const studentLiveQuizzes = useMemo(
    () => quizzes.filter((q) => q.status === 'active' && !q.myAttempt),
    [quizzes],
  );

  const studentCompletedQuizzes = useMemo(
    () => quizzes.filter((q) => Boolean(q.myAttempt)),
    [quizzes],
  );

  function formatTimer(sec: number) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-xs text-[#475569] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8]">
        Loading quizzes, attendance, and assessment reports...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <MotionReveal>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {isStaff ? 'Quizzes, Attendance & Cohort Reports' : 'Live Class Quizzes'}
            </h1>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
              {isStaff
                ? 'Create quizzes, start or stop live test windows, mark course attendance, and analyze cohort results.'
                : 'Appear for live quizzes started by faculty and review your graded answers and explanations.'}
            </p>
          </div>

          {isStaff && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(
                [
                  { id: 'quizzes', label: 'Quizzes', icon: ListChecks },
                  { id: 'attendance', label: 'Mark Attendance', icon: CalendarCheck },
                  { id: 'reports', label: 'Reports & Results', icon: BarChart3 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = staffTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStaffTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                      active
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-[#475569] border-[#E2E8F0] hover:text-[#0F172A] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </MotionReveal>

      {error && (
        <div className="rounded-lg border border-[#EF4444]/40 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-[#10B981]/40 bg-[#ECFDF5] px-4 py-3 text-xs text-[#065F46] dark:bg-[#064E3B]/25 dark:text-[#6EE7B7]">
          {notice}
        </div>
      )}

      {/* ================================================= */}
      {/* FACULTY / ADMIN PORTAL                            */}
      {/* ================================================= */}
      {isStaff && staffTab === 'quizzes' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-4 text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
              <span>
                Total Quizzes: <strong className="text-[#0F172A] dark:text-white">{quizzes.length}</strong>
              </span>
              <span>
                Live Now:{' '}
                <strong className="text-[#10B981]">
                  {quizzes.filter((q) => q.status === 'active').length}
                </strong>
              </span>
            </div>

            <MotionButton
              type="button"
              onClick={() => setShowBuilder((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
            >
              {showBuilder ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showBuilder ? 'Close Builder' : 'Create Quiz'}
            </MotionButton>
          </div>

          {showBuilder && (
            <MotionCard className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                <div>
                  <h2 className="text-sm font-bold">New Quiz Builder</h2>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    Build questions manually or draft them with AI, then save as draft or start live immediately.
                  </p>
                </div>
              </div>

              {/* Optional AI Draft Bar */}
              <div className="rounded-xl border border-[#2563EB]/25 bg-[#EFF6FF]/60 p-4 dark:bg-[#1E3A8A]/15 dark:border-[#2563EB]/30 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Quick AI Question Drafter (Optional)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="Topic (e.g. Dynamic Programming, B-Trees)"
                    className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                  <select
                    value={aiCount}
                    onChange={(e) => setAiCount(Number(e.target.value))}
                    className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                  >
                    {[3, 5, 8, 10, 15].map((n) => (
                      <option key={n} value={n}>
                        {n} Questions
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAiDraftQuestions}
                    disabled={draftingAi}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#1E293B] disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {draftingAi ? 'Drafting...' : 'Auto-Draft MCQs'}
                  </button>
                </div>
              </div>

              <form onSubmit={handleCreateQuiz} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
                      Quiz Title
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. CS301 Mid-Module Quiz: Trees & Graphs"
                      required
                      className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
                      Course
                    </label>
                    <select
                      value={selectedCourseId}
                      onChange={(e) => setSelectedCourseId(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
                        Minutes
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={timeLimitMinutes}
                        onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs tabular-nums dark:bg-[#0B1120] dark:border-[#1E293B]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
                        On Create
                      </label>
                      <select
                        value={initialStatus}
                        onChange={(e) => setInitialStatus(e.target.value as 'draft' | 'active')}
                        className="w-full px-2.5 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                      >
                        <option value="active">Start Live</option>
                        <option value="draft">Save Draft</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
                    Instructions (Optional)
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. Closed-book assessment covering lectures 1–5."
                    className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>

                {/* Questions Editor */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                      Questions ({questions.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setQuestions((prev) => [...prev, emptyQuestion(prev.length + 1)])}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-medium hover:bg-[#F8FAFC] dark:border-[#1E293B] dark:hover:bg-[#0B1120] whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Question
                    </button>
                  </div>

                  {questions.map((q, qIdx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:bg-[#0B1120] dark:border-[#1E293B] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#2563EB] pt-1">
                          Q{qIdx + 1}
                        </span>
                        <input
                          type="text"
                          value={q.question}
                          onChange={(e) =>
                            setQuestions((prev) =>
                              prev.map((item, i) => (i === qIdx ? { ...item, question: e.target.value } : item)),
                            )
                          }
                          placeholder={`Enter question ${qIdx + 1}...`}
                          required
                          className="flex-1 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs dark:bg-[#111827] dark:border-[#1E293B]"
                        />
                        {questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                            aria-label="Remove question"
                            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#EF4444]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oIdx) => (
                          <div key={oIdx} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`correct-${q.id}`}
                              checked={q.correctIndex === oIdx}
                              onChange={() =>
                                setQuestions((prev) =>
                                  prev.map((item, i) => (i === qIdx ? { ...item, correctIndex: oIdx } : item)),
                                )
                              }
                              title="Mark as correct option"
                              className="accent-[#10B981] h-3.5 w-3.5 shrink-0"
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) =>
                                setQuestions((prev) =>
                                  prev.map((item, i) => {
                                    if (i !== qIdx) return item;
                                    const nextOpts = [...item.options] as [string, string, string, string];
                                    nextOpts[oIdx] = e.target.value;
                                    return { ...item, options: nextOpts };
                                  }),
                                )
                              }
                              placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs dark:bg-[#111827] dark:border-[#1E293B]"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={q.explanation}
                          onChange={(e) =>
                            setQuestions((prev) =>
                              prev.map((item, i) => (i === qIdx ? { ...item, explanation: e.target.value } : item)),
                            )
                          }
                          placeholder="Answer explanation shown after grading (optional)"
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[11px] dark:bg-[#111827] dark:border-[#1E293B]"
                        />
                        <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8] shrink-0">
                          <span>Marks:</span>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={q.marks}
                            onChange={(e) =>
                              setQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === qIdx ? { ...item, marks: Math.max(1, Number(e.target.value) || 1) } : item,
                                ),
                              )
                            }
                            className="w-14 px-2 py-1 rounded border border-[#E2E8F0] bg-white text-xs tabular-nums dark:bg-[#111827] dark:border-[#1E293B]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBuilder(false)}
                    className="px-4 py-2 rounded-lg border border-[#E2E8F0] text-xs font-medium dark:border-[#1E293B]"
                  >
                    Cancel
                  </button>
                  <MotionButton
                    type="submit"
                    disabled={savingQuiz}
                    className="px-5 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50"
                  >
                    {savingQuiz ? 'Publishing...' : initialStatus === 'active' ? 'Create & Start Quiz' : 'Save Draft'}
                  </MotionButton>
                </div>
              </form>
            </MotionCard>
          )}

          {/* Quiz List */}
          {quizzes.length === 0 ? (
            <MotionCard className="p-8 text-center">
              <p className="text-sm font-semibold">No quizzes created yet</p>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                Click &ldquo;Create Quiz&rdquo; above to author a quiz and open it live for your students.
              </p>
            </MotionCard>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {quizzes.map((quiz) => (
                <MotionCard key={quiz.id} className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                          {quiz.courseCode} · {quiz.courseTitle}
                        </span>
                        <h3 className="text-sm font-bold mt-0.5">{quiz.title}</h3>
                      </div>
                      <StatusBadge status={quiz.status} />
                    </div>
                    {quiz.description && (
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{quiz.description}</p>
                    )}

                    <div className="grid grid-cols-3 gap-2 pt-2 text-xs tabular-nums">
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:bg-[#0B1120] dark:border-[#1E293B]">
                        <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">Questions</p>
                        <p className="font-bold mt-0.5">{quiz.questionCount} ({quiz.timeLimitMinutes}m)</p>
                      </div>
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:bg-[#0B1120] dark:border-[#1E293B]">
                        <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">Submissions</p>
                        <p className="font-bold mt-0.5">{quiz.attemptCount ?? 0}</p>
                      </div>
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 dark:bg-[#0B1120] dark:border-[#1E293B]">
                        <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">Avg Score</p>
                        <p className="font-bold mt-0.5">
                          {quiz.avgPercentage !== null && quiz.avgPercentage !== undefined ? `${quiz.avgPercentage}%` : '—'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                    <div className="flex items-center gap-2">
                      {quiz.status !== 'active' ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleQuizStatus(quiz.id, 'active')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10B981] text-white text-xs font-semibold hover:bg-[#059669] whitespace-nowrap shrink-0"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          {quiz.status === 'stopped' ? 'Restart Quiz' : 'Start Quiz'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleQuizStatus(quiz.id, 'stopped')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EF4444] text-white text-xs font-semibold hover:bg-[#DC2626] whitespace-nowrap shrink-0"
                        >
                          <Square className="h-3 w-3 fill-current" />
                          Stop Quiz
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleViewResults(quiz.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-semibold hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#1E293B] whitespace-nowrap shrink-0"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Results & Breakdown
                    </button>
                  </div>
                </MotionCard>
              ))}
            </div>
          )}

          {/* Quiz Results Breakdown Modal/Panel */}
          {loadingResults && (
            <MotionCard className="p-6 text-xs text-[#475569] dark:text-[#94A3B8]">
              Loading quiz results breakdown...
            </MotionCard>
          )}

          {activeResults && (
            <MotionCard className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                <div>
                  <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                    Quiz Report · {activeResults.quiz.courseCode}
                  </span>
                  <h3 className="text-base font-bold mt-0.5">{activeResults.quiz.title}</h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleExportQuizResultsExcel(activeResults)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10B981] text-white text-xs font-semibold hover:bg-[#059669] whitespace-nowrap"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Export Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveResults(null)}
                    className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B]"
                    aria-label="Close quiz report"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:bg-[#0B1120] dark:border-[#1E293B]">
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">Attempts</p>
                  <p className="text-lg font-bold mt-0.5">{activeResults.summary.attemptCount}</p>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:bg-[#0B1120] dark:border-[#1E293B]">
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">Average Score</p>
                  <p className="text-lg font-bold text-[#2563EB] mt-0.5">{activeResults.summary.avgPercentage}%</p>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:bg-[#0B1120] dark:border-[#1E293B]">
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">Highest / Lowest</p>
                  <p className="text-lg font-bold mt-0.5">
                    {activeResults.summary.highestPercentage}% / {activeResults.summary.lowestPercentage}%
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:bg-[#0B1120] dark:border-[#1E293B]">
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">Pass Rate (≥50%)</p>
                  <p className="text-lg font-bold text-[#10B981] mt-0.5">{activeResults.summary.passRate}%</p>
                </div>
              </div>

              {activeResults.questionBreakdown.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-3">
                    Question Accuracy (%)
                  </h4>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={activeResults.questionBreakdown.map((q) => ({
                          name: `Q${q.index}`,
                          accuracy: q.accuracyPct,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.5} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="accuracy" name="Correct %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-left text-[#475569] dark:text-[#94A3B8]">
                      <th className="py-2 pr-3 font-semibold">Student</th>
                      <th className="py-2 pr-3 font-semibold">Code</th>
                      <th className="py-2 pr-3 font-semibold">Correct</th>
                      <th className="py-2 pr-3 font-semibold">Score</th>
                      <th className="py-2 font-semibold">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] tabular-nums">
                    {activeResults.attempts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-[#475569] dark:text-[#94A3B8]">
                          No student submissions recorded for this quiz yet.
                        </td>
                      </tr>
                    ) : (
                      activeResults.attempts.map((a) => (
                        <tr key={a.id}>
                          <td className="py-2.5 pr-3 font-medium">{a.studentName}</td>
                          <td className="py-2.5 pr-3 font-mono text-[11px]">{a.studentCode || '—'}</td>
                          <td className="py-2.5 pr-3">
                            {a.correctCount}/{a.totalQuestions}
                          </td>
                          <td className="py-2.5 pr-3 font-bold">
                            {a.score}/{a.maxScore} ({a.percentage}%)
                          </td>
                          <td className="py-2.5 text-[#475569] dark:text-[#94A3B8]">
                            {new Date(a.submittedAt).toLocaleString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </MotionCard>
          )}
        </div>
      )}

      {/* ================================================= */}
      {/* FACULTY BULK ATTENDANCE SHEET                     */}
      {/* ================================================= */}
      {isStaff && staffTab === 'attendance' && (
        <MotionCard className="p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
                  Course
                </label>
                <select
                  value={attCourseId}
                  onChange={(e) => setAttCourseId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
                  Session Date
                </label>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs tabular-nums dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const allPresent: Record<number, 'present'> = {};
                  roster.forEach((r) => {
                    allPresent[r.userId] = 'present';
                  });
                  setAttDraft(allPresent);
                }}
                className="px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold hover:bg-[#F8FAFC] dark:border-[#1E293B] dark:hover:bg-[#0B1120] whitespace-nowrap"
              >
                Mark All Present
              </button>
              <MotionButton
                type="button"
                disabled={savingAttendance || roster.length === 0}
                onClick={() => void handleSaveBulkAttendance()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
              >
                <UserCheck className="h-3.5 w-3.5" />
                {savingAttendance ? 'Saving...' : 'Save Class Attendance'}
              </MotionButton>
            </div>
          </div>

          {loadingRoster ? (
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Loading enrolled students...</p>
          ) : roster.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">No students enrolled in this course yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-left text-[#475569] dark:text-[#94A3B8]">
                    <th className="py-2 pr-3 font-semibold">Student</th>
                    <th className="py-2 pr-3 font-semibold">ID</th>
                    <th className="py-2 pr-3 font-semibold">Course Attendance</th>
                    <th className="py-2 font-semibold">Status for {attDate}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                  {roster.map((st) => {
                    const current = attDraft[st.userId] || 'present';
                    return (
                      <tr key={st.userId}>
                        <td className="py-3 pr-3">
                          <p className="font-semibold">{st.fullName}</p>
                          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{st.email}</p>
                        </td>
                        <td className="py-3 pr-3 font-mono text-[11px]">{st.studentCode}</td>
                        <td className="py-3 pr-3 tabular-nums">
                          <span className="font-semibold">{st.attendancePct}%</span>{' '}
                          <span className="text-[#475569] dark:text-[#94A3B8]">
                            ({st.presentClasses}/{st.totalClasses} sessions)
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="inline-flex rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] overflow-hidden">
                            {(['present', 'late', 'absent'] as const).map((statusOption) => {
                              const active = current === statusOption;
                              const activeStyle =
                                statusOption === 'present'
                                  ? 'bg-[#10B981] text-white'
                                  : statusOption === 'late'
                                    ? 'bg-[#F59E0B] text-white'
                                    : 'bg-[#EF4444] text-white';
                              return (
                                <button
                                  key={statusOption}
                                  type="button"
                                  onClick={() =>
                                    setAttDraft((prev) => ({ ...prev, [st.userId]: statusOption }))
                                  }
                                  className={`px-3 py-1.5 text-[11px] font-semibold capitalize transition-colors whitespace-nowrap ${
                                    active
                                      ? activeStyle
                                      : 'bg-white text-[#475569] hover:bg-[#F8FAFC] dark:bg-[#111827] dark:text-[#94A3B8]'
                                  }`}
                                >
                                  {statusOption}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </MotionCard>
      )}

      {/* ================================================= */}
      {/* FACULTY COHORT REPORTS & RESULTS                  */}
      {/* ================================================= */}
      {isStaff && staffTab === 'reports' && (
        <div className="space-y-6">
          {loadingCohort || !cohortReport ? (
            <MotionCard className="p-6 text-xs text-[#475569] dark:text-[#94A3B8]">
              Compiling cohort attendance and quiz performance reports...
            </MotionCard>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
                <MotionCard className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                    Cohort Students
                  </p>
                  <p className="text-2xl font-bold mt-1">{cohortReport.studentReports.length}</p>
                </MotionCard>
                <MotionCard className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                    Avg Attendance
                  </p>
                  <p className="text-2xl font-bold text-[#10B981] mt-1">
                    {cohortReport.studentReports.length
                      ? Math.round(
                          cohortReport.studentReports.reduce((s, r) => s + r.attendancePct, 0) /
                            cohortReport.studentReports.length,
                        )
                      : 0}
                    %
                  </p>
                </MotionCard>
                <MotionCard className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                    Quizzes Published
                  </p>
                  <p className="text-2xl font-bold text-[#2563EB] mt-1">{cohortReport.quizSummaries.length}</p>
                </MotionCard>
                <MotionCard className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                    Total Quiz Submissions
                  </p>
                  <p className="text-2xl font-bold mt-1">
                    {cohortReport.quizSummaries.reduce((s, q) => s + q.attemptCount, 0)}
                  </p>
                </MotionCard>
              </div>

              {cohortReport.studentReports.length > 0 && (
                <MotionCard className="p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                    <div>
                      <h3 className="text-sm font-bold">Student Attendance vs. Quiz Performance</h3>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                        Side-by-side comparison across attendance rate, quizzes, and cumulative assessments.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleExportCohortExcel(cohortReport)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#10B981] text-white text-xs font-semibold hover:bg-[#059669] whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Excel Report
                    </button>
                  </div>

                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={cohortReport.studentReports.map((s) => ({
                          name: s.fullName.split(' ')[0],
                          attendance: s.attendancePct,
                          quizAvg: s.avgQuizPct ?? 0,
                          assessments: s.avgAssessmentPct,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.5} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="attendance" name="Attendance %" fill="#10B981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="quizAvg" name="Quiz Avg %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="assessments" name="Assessments %" fill="#6366F1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </MotionCard>
              )}

              <MotionCard className="p-6">
                <h3 className="text-sm font-bold mb-4">Student-by-Student Academic & Attendance Report</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-left text-[#475569] dark:text-[#94A3B8]">
                        <th className="py-2 pr-3 font-semibold">Student</th>
                        <th className="py-2 pr-3 font-semibold">CGPA</th>
                        <th className="py-2 pr-3 font-semibold">Attendance</th>
                        <th className="py-2 pr-3 font-semibold">Present / Late / Absent</th>
                        <th className="py-2 pr-3 font-semibold">Quizzes</th>
                        <th className="py-2 font-semibold">Assessment Avg</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] tabular-nums">
                      {cohortReport.studentReports.map((s) => (
                        <tr key={s.userId}>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold">{s.fullName}</p>
                            <p className="font-mono text-[10px] text-[#475569] dark:text-[#94A3B8]">
                              {s.studentCode}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 font-semibold">{s.cgpa.toFixed(2)}</td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`font-bold ${
                                s.attendancePct >= 80
                                  ? 'text-[#10B981]'
                                  : s.attendancePct >= 70
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#EF4444]'
                              }`}
                            >
                              {s.attendancePct}%
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-[#475569] dark:text-[#94A3B8]">
                            {s.presentDays}P / {s.lateDays}L / {s.absentDays}A
                          </td>
                          <td className="py-2.5 pr-3">
                            {s.quizAttemptsCount > 0 ? (
                              <span className="font-semibold text-[#2563EB]">
                                {s.avgQuizPct}% ({s.quizAttemptsCount})
                              </span>
                            ) : (
                              <span className="text-[#475569] dark:text-[#94A3B8]">0 attempts</span>
                            )}
                          </td>
                          <td className="py-2.5 font-semibold">{s.avgAssessmentPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </MotionCard>
            </>
          )}
        </div>
      )}

      {/* ================================================= */}
      {/* STUDENT QUIZ RUNNER & RESULTS VIEW                */}
      {/* ================================================= */}
      {!isStaff && runningQuiz && (
        <MotionCard className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
            <div>
              <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                {runningQuiz.courseCode} · Live Quiz
              </span>
              <h2 className="text-base font-bold mt-0.5">{runningQuiz.title}</h2>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono font-bold tabular-nums ${
                  secondsLeft < 60
                    ? 'border-[#EF4444]/40 bg-[#FEF2F2] text-[#DC2626] dark:bg-[#7F1D1D]/25 dark:text-[#FCA5A5]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {formatTimer(secondsLeft)}
              </div>
              <button
                type="button"
                onClick={() => setRunningQuiz(null)}
                className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-medium dark:border-[#1E293B]"
              >
                Exit
              </button>
            </div>
          </div>

          {/* Question Navigator Dots */}
          <div className="flex flex-wrap items-center gap-1.5">
            {runningQuiz.questions.map((q, idx) => {
              const answered = runnerAnswers[idx] !== -1;
              const current = idx === runnerIndex;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setRunnerIndex(idx)}
                  className={`h-8 w-8 rounded-lg text-xs font-semibold tabular-nums transition-colors border ${
                    current
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : answered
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
            const currentQ = runningQuiz.questions[runnerIndex];
            if (!currentQ) return null;
            return (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#0B1120] dark:border-[#1E293B]">
                  <p className="font-mono text-[11px] font-semibold text-[#2563EB] mb-2">
                    Question {runnerIndex + 1} of {runningQuiz.questions.length} · {currentQ.marks ?? 1} mark(s)
                  </p>
                  <p className="text-sm font-semibold leading-relaxed">{currentQ.question}</p>
                </div>

                <div className="space-y-2.5">
                  {currentQ.options.map((opt, oIdx) => {
                    const selected = runnerAnswers[runnerIndex] === oIdx;
                    return (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() =>
                          setRunnerAnswers((prev) => {
                            const next = [...prev];
                            next[runnerIndex] = oIdx;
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
              disabled={runnerIndex === 0}
              onClick={() => setRunnerIndex((i) => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold disabled:opacity-40 dark:border-[#1E293B]"
            >
              Previous
            </button>

            <div className="flex items-center gap-2">
              {runnerIndex < runningQuiz.questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setRunnerIndex((i) => Math.min(runningQuiz.questions.length - 1, i + 1))}
                  className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold dark:bg-[#334155]"
                >
                  Next Question
                </button>
              ) : null}

              <MotionButton
                type="button"
                disabled={submittingQuiz}
                onClick={() => void handleSubmitStudentQuiz(false)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#10B981] text-white text-xs font-semibold hover:bg-[#059669] disabled:opacity-50"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                {submittingQuiz ? 'Submitting...' : 'Submit Quiz'}
              </MotionButton>
            </div>
          </div>
        </MotionCard>
      )}

      {!isStaff && !runningQuiz && (
        <div className="space-y-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStudentTab('live')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                studentTab === 'live'
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white text-[#475569] border-[#E2E8F0] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8]'
              }`}
            >
              Live Quizzes ({studentLiveQuizzes.length})
            </button>
            <button
              type="button"
              onClick={() => setStudentTab('completed')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                studentTab === 'completed'
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white text-[#475569] border-[#E2E8F0] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8]'
              }`}
            >
              My Results ({studentCompletedQuizzes.length})
            </button>
          </div>

          {studentTab === 'live' &&
            (studentLiveQuizzes.length === 0 ? (
              <MotionCard className="p-8 text-center">
                <p className="text-sm font-semibold">No live quizzes open right now</p>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                  When your faculty starts a live quiz, it will appear here ready to take. Meanwhile, try the Practice Tests tab for AI-generated practice!
                </p>
              </MotionCard>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {studentLiveQuizzes.map((quiz) => (
                  <MotionCard key={quiz.id} className="p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                          {quiz.courseCode} · {quiz.courseTitle}
                        </span>
                        <StatusBadge status={quiz.status} />
                      </div>
                      <h3 className="text-sm font-bold mt-1">{quiz.title}</h3>
                      {quiz.description && (
                        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">{quiz.description}</p>
                      )}
                      <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-3 tabular-nums">
                        {quiz.questionCount} questions · {quiz.timeLimitMinutes} minutes · By {quiz.creatorName}
                      </p>
                    </div>

                    <MotionButton
                      type="button"
                      onClick={() => startStudentQuiz(quiz)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Appear for Quiz
                    </MotionButton>
                  </MotionCard>
                ))}
              </div>
            ))}

          {studentTab === 'completed' &&
            (studentCompletedQuizzes.length === 0 ? (
              <MotionCard className="p-8 text-center">
                <p className="text-sm font-semibold">No completed class quizzes yet</p>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                  Once you submit a live quiz, your score and question-by-question answer review will appear here.
                </p>
              </MotionCard>
            ) : (
              <div className="space-y-4">
                {studentCompletedQuizzes.map((quiz) => {
                  const att = quiz.myAttempt!;
                  const expanded = reviewQuizId === quiz.id;
                  return (
                    <MotionCard key={quiz.id} className="p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                          <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                            {quiz.courseCode} · Submitted {new Date(att.submittedAt).toLocaleString()}
                          </span>
                          <h3 className="text-sm font-bold mt-0.5">{quiz.title}</h3>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 tabular-nums">
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold dark:bg-[#0B1120] dark:border-[#1E293B]">
                            <Award className="h-3.5 w-3.5 text-[#10B981]" />
                            {att.score}/{att.maxScore} ({att.percentage}%)
                          </div>
                          <button
                            type="button"
                            onClick={() => setReviewQuizId(expanded ? null : quiz.id)}
                            className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-semibold hover:border-[#2563EB] dark:border-[#1E293B] whitespace-nowrap"
                          >
                            {expanded ? 'Hide Review' : 'Review Answers'}
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="space-y-3 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                          {quiz.questions.map((q, idx) => {
                            const chosen = att.answers[idx];
                            const isCorrect = chosen === q.correctIndex;
                            return (
                              <div
                                key={q.id}
                                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:bg-[#0B1120] dark:border-[#1E293B] space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-xs font-semibold">
                                    {idx + 1}. {q.question}
                                  </p>
                                  {isCorrect ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#10B981] shrink-0">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Correct
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EF4444] shrink-0">
                                      <XCircle className="h-3.5 w-3.5" />
                                      Incorrect
                                    </span>
                                  )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                                  {q.options.map((opt, oIdx) => {
                                    const isAns = oIdx === q.correctIndex;
                                    const isPick = oIdx === chosen;
                                    return (
                                      <div
                                        key={oIdx}
                                        className={`px-2.5 py-1.5 rounded-lg border ${
                                          isAns
                                            ? 'border-[#10B981]/50 bg-[#ECFDF5] text-[#047857] font-semibold dark:bg-[#064E3B]/30 dark:text-[#6EE7B7]'
                                            : isPick
                                              ? 'border-[#EF4444]/50 bg-[#FEF2F2] text-[#991B1B] dark:bg-[#7F1D1D]/25 dark:text-[#FCA5A5]'
                                              : 'border-[#E2E8F0] bg-white text-[#475569] dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#94A3B8]'
                                        }`}
                                      >
                                        {String.fromCharCode(65 + oIdx)}. {opt}
                                      </div>
                                    );
                                  })}
                                </div>
                                {q.explanation && (
                                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] pt-1">
                                    Explanation: {q.explanation}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </MotionCard>
                  );
                })}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
