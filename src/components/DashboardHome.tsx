import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  GraduationCap,
  LineChart as LineChartIcon,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NavSection, PlatformUser } from '../types/platform.ts';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  EASE_SETTLE,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';

interface DashboardHomeProps {
  user: PlatformUser;
  onNavigate: (section: NavSection) => void;
}

interface StudentDashboardData {
  role: 'student';
  profile: {
    studentCode: string;
    department: string;
    semester: number;
    cgpa: number;
    targetCareer: string;
  } | null;
  attendancePct: number;
  attendanceTotal: number;
  subjectChart: Array<{ subject: string; score: number }>;
  assignments: Array<{
    id: number;
    title: string;
    dueDate: string;
    status: string;
    score: number | null;
    courseCode: string;
  }>;
  latestPrediction: {
    predictedScoreRange: string;
    predictedGpa: number;
    riskLevel: string;
  } | null;
  latestResume: {
    atsCompatibilityScore: number;
    jobMatchScore: number;
    createdAt: string;
  } | null;
  latestCareer: {
    recommendations: Array<{ roleTitle: string; fitScore: number }>;
  } | null;
  learningStats: {
    totalModules: number;
    completedModules: number;
    progressPercent: number;
    targetGoal: string | null;
  };
  interviews: Array<{
    id: number;
    targetRole: string;
    overallScore: number | null;
    status: string;
  }>;
  upcomingInstitutions: Array<{
    id: number;
    name: string;
    location: string;
    deadlines: Array<{ cycle: string; date: string; degree: string }>;
  }>;
}

interface FacultyDashboardData {
  role: 'faculty';
  assignedStudents: Array<{
    userId: number;
    fullName: string;
    email: string;
    studentCode: string;
    department: string;
    cgpa: number;
    attendancePct: number;
    avgScore: number;
  }>;
  courses: Array<{
    id: number;
    code: string;
    title: string;
    department: string;
    credits: number;
    semester: string;
  }>;
}

interface AdminDashboardData {
  role: 'admin';
  metrics: {
    totalUsers: number;
    totalStudents: number;
    totalFaculty: number;
    totalCourses: number;
    totalEvaluations: number;
    avgAttendancePct: number;
    predictionsRun: number;
    resumesAnalyzed: number;
  };
  courses: Array<{
    id: number;
    code: string;
    title: string;
    department: string;
    credits: number;
    semester: string;
  }>;
}

type DashboardPayload = StudentDashboardData | FacultyDashboardData | AdminDashboardData;

export function DashboardHome({ user, onNavigate }: DashboardHomeProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [university, setUniversity] = useState<{ name: string; joinCode: string | null } | null>(null);
  const [universityError, setUniversityError] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);

  async function loadSummary() {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/dashboard/summary');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load dashboard.');
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  async function copyUniversityJoinCode() {
    if (!university?.joinCode) return;
    try {
      await navigator.clipboard.writeText(university.joinCode);
      setCodeCopied(true);
    } catch {
      setUniversityError('Could not access the clipboard. Select and copy the code manually.');
    }
  }

  useEffect(() => {
    loadSummary();
  }, [user.id, user.role]);

  useEffect(() => {
    if (user.role !== 'admin') return;
    authFetch('/api/admin/institution')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load university details.');
        setUniversity(result.university);
      })
      .catch((loadError: unknown) => {
        setUniversityError(loadError instanceof Error ? loadError.message : 'Could not load university details.');
      });
  }, [user.id, user.role]);

  async function handleSubmitAssignment(assignmentId: number) {
    try {
      const res = await authFetch(`/api/assignments/${assignmentId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'submitted' }),
      });
      if (res.ok) {
        await loadSummary();
      }
    } catch {
      // handled cleanly
    }
  }

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] dark:bg-[#111827] dark:border-[#1E293B]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] dark:bg-[#111827] dark:border-[#1E293B]" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  // =====================================
  // FACULTY DASHBOARD
  // =====================================
  if (data.role === 'faculty') {
    const cohortMean = data.assignedStudents.length
      ? Math.round(data.assignedStudents.reduce((s, st) => s + st.avgScore, 0) / data.assignedStudents.length)
      : null;

    return (
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E2E8F0] dark:border-[#1E293B]">
          <div>
            <p className="text-xs font-medium text-[#2563EB]">Faculty Academic Portal</p>
            <h1 className="mt-1 font-display text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Welcome back, {user.fullName}
            </h1>
            <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
              {user.department} · Managing {data.assignedStudents.length} assigned students across {data.courses.length} courses
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.15, ease: EASE_SETTLE }}
              onClick={() => onNavigate('quizzes')}
              className="group inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#0F172A] border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB] rounded-lg whitespace-nowrap shrink-0 dark:bg-[#111827] dark:border-[#1E293B] dark:text-white"
            >
              <ClipboardCheck className="h-4 w-4 text-[#2563EB]" />
              Quizzes, Attendance &amp; Reports
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.15, ease: EASE_SETTLE }}
              onClick={() => onNavigate('students')}
              className="group inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
            >
              Manage Attendance &amp; Marks
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </motion.button>
          </div>
        </div>

        <motion.div
          variants={containerStagger}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Assigned Students</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              <AnimatedNumber value={data.assignedStudents.length} />
            </p>
          </motion.div>
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Active Courses</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              <AnimatedNumber value={data.courses.length} />
            </p>
          </motion.div>
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Cohort Mean Score</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              {cohortMean !== null ? <AnimatedNumber value={cohortMean} suffix="%" /> : '—'}
            </p>
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between dark:border-[#1E293B]">
            <h2 className="font-display text-base font-semibold">Assigned Cohort Overview</h2>
            <button
              type="button"
              onClick={() => onNavigate('performance')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Run ML Risk Analysis →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] text-left text-xs text-[#475569] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                <tr>
                  <th className="px-6 py-3 font-medium">Student</th>
                  <th className="px-6 py-3 font-medium">ID</th>
                  <th className="px-6 py-3 font-medium text-right">CGPA</th>
                  <th className="px-6 py-3 font-medium text-right">Attendance</th>
                  <th className="px-6 py-3 font-medium text-right">Avg Score</th>
                  <th className="px-6 py-3 font-medium text-right">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {data.assignedStudents.map((st) => {
                  const needsAttention = st.attendancePct < 75 || st.avgScore < 70;
                  return (
                    <tr key={st.userId} className="hover:bg-[#F8FAFC] transition-colors dark:hover:bg-[#0B1120]/60">
                      <td className="px-6 py-3.5 font-medium">{st.fullName}</td>
                      <td className="px-6 py-3.5 font-mono text-xs text-[#475569] dark:text-[#94A3B8]">{st.studentCode}</td>
                      <td className="px-6 py-3.5 font-mono text-right tabular-nums">{st.cgpa.toFixed(2)}</td>
                      <td className="px-6 py-3.5 font-mono text-right tabular-nums">{st.attendancePct}%</td>
                      <td className="px-6 py-3.5 font-mono text-right tabular-nums">{st.avgScore}%</td>
                      <td className="px-6 py-3.5 text-right text-xs font-medium">
                        {needsAttention ? (
                          <span className="text-amber-600 dark:text-amber-400">▲ Needs Review</span>
                        ) : (
                          <span className="text-[#10B981]">● On Track</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    );
  }

  // =====================================
  // ADMIN DASHBOARD
  // =====================================
  if (data.role === 'admin') {
    return (
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E2E8F0] dark:border-[#1E293B]">
          <div>
            <p className="text-xs font-medium text-[#2563EB]">Institutional Administration</p>
            <h1 className="mt-1 font-display text-2xl font-bold">Welcome, {user.fullName}</h1>
            <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
              Live PostgreSQL metrics across students, faculty, courses, and AI modules.
            </p>
          </div>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.15, ease: EASE_SETTLE }}
            onClick={() => onNavigate('students')}
            className="group inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
          >
            Manage Users &amp; Courses
            <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </motion.button>
        </div>

        <motion.div
          variants={containerStagger}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Total Accounts</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              <AnimatedNumber value={data.metrics.totalUsers} />
            </p>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
              {data.metrics.totalStudents} Students · {data.metrics.totalFaculty} Faculty
            </p>
          </motion.div>
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Active Courses</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              <AnimatedNumber value={data.metrics.totalCourses} />
            </p>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">Fall 2026 Term</p>
          </motion.div>
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Institutional Attendance</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#10B981]">
              <AnimatedNumber value={data.metrics.avgAttendancePct} suffix="%" />
            </p>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">Across all cohorts</p>
          </motion.div>
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">AI Reports Generated</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              <AnimatedNumber value={data.metrics.predictionsRun + data.metrics.resumesAnalyzed} />
            </p>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
              {data.metrics.predictionsRun} ML · {data.metrics.resumesAnalyzed} Resumes
            </p>
          </motion.div>
        </motion.div>

        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1E293B] dark:bg-[#111827]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-medium text-[#2563EB]">University workspace</p>
              <h2 className="mt-1 font-display text-base font-semibold">{university?.name || 'Loading university...'}</h2>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                Share this code with students and faculty so they join this isolated workspace.
              </p>
            </div>
            {university?.joinCode && (
              <div className="flex items-center gap-2">
                <code className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold tracking-widest dark:border-[#1E293B] dark:bg-[#0B1120]">
                  {university.joinCode}
                </code>
                <button
                  type="button"
                  onClick={() => void copyUniversityJoinCode()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-medium dark:border-[#1E293B]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {codeCopied ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>
          {universityError && <p role="alert" className="mt-3 text-xs text-red-700 dark:text-red-300">{universityError}</p>}
          {university && !university.joinCode && <p className="mt-3 text-xs text-[#64748B] dark:text-[#94A3B8]">The demo workspace does not issue join codes.</p>}
        </section>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
            <h2 className="font-display text-base font-semibold">Institutional Course Directory</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] text-left text-xs text-[#475569] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                <tr>
                  <th className="px-6 py-3 font-medium">Code</th>
                  <th className="px-6 py-3 font-medium">Course Title</th>
                  <th className="px-6 py-3 font-medium">Department</th>
                  <th className="px-6 py-3 font-medium text-right">Credits</th>
                  <th className="px-6 py-3 font-medium text-right">Term</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {data.courses.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F8FAFC] transition-colors dark:hover:bg-[#0B1120]/60">
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-[#2563EB]">{c.code}</td>
                    <td className="px-6 py-3 font-medium">{c.title}</td>
                    <td className="px-6 py-3 text-[#475569] dark:text-[#94A3B8]">{c.department}</td>
                    <td className="px-6 py-3 font-mono text-right tabular-nums">{c.credits}</td>
                    <td className="px-6 py-3 text-right text-xs text-[#475569] dark:text-[#94A3B8]">{c.semester}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    );
  }

  // =====================================
  // UNIFIED STUDENT DASHBOARD
  // =====================================
  const avgInterviewScore = data.interviews.filter((i) => i.overallScore !== null).length
    ? Math.round(
        data.interviews
          .filter((i) => i.overallScore !== null)
          .reduce((s, i) => s + (i.overallScore ?? 0), 0) /
          data.interviews.filter((i) => i.overallScore !== null).length,
      )
    : null;

  return (
    <div className="space-y-8">
      {/* Welcome & Student Profile Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <div>
          <p className="text-xs font-medium text-[#2563EB]">
            {data.profile?.studentCode || 'Student'} ·{' '}
            {data.profile?.semester ? `Semester ${data.profile.semester}` : 'Semester not set'} ·{' '}
            {data.profile?.department || user.department || 'Department not set'}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Welcome back, {user.fullName}
          </h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Target Goal: {data.profile?.targetCareer || 'No target selected'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_SETTLE }}
            onClick={() => onNavigate('admission')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB] text-[#0F172A] transition-colors dark:bg-[#111827] dark:border-[#1E293B] dark:text-white whitespace-nowrap shrink-0"
          >
            <GraduationCap className="h-3.5 w-3.5 text-[#2563EB]" />
            Ask Admission AI
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_SETTLE }}
            onClick={() => onNavigate('performance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <LineChartIcon className="h-3.5 w-3.5" />
            Run ML Prediction
          </motion.button>
        </div>
      </div>

      {/* KPI Summary Row */}
      <motion.div
        variants={containerStagger}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <motion.div
          variants={itemFadeUp}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.18, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Current CGPA</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {data.profile?.cgpa ? (
              <>
                <AnimatedNumber value={data.profile.cgpa} decimals={2} />
                <span className="text-xs font-normal text-[#475569] dark:text-[#94A3B8]"> / 10</span>
              </>
            ) : (
              'Not set'
            )}
          </p>
          <p className="mt-1 text-xs text-[#10B981]">
            {data.profile?.cgpa ? 'Academic standing active' : 'Add your CGPA in Profile & Settings'}
          </p>
        </motion.div>

        <motion.div
          variants={itemFadeUp}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.18, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Attendance Rate</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {data.attendanceTotal > 0 ? <AnimatedNumber value={data.attendancePct} suffix="%" /> : '—'}
          </p>
          <div className="mt-2">
            <AnimatedProgressBar
              percent={data.attendancePct}
              colorClass={data.attendanceTotal > 0 && data.attendancePct >= 75 ? 'bg-[#10B981]' : 'bg-amber-500'}
            />
          </div>
          <p className="mt-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
            {data.attendanceTotal > 0 ? `${data.attendanceTotal} recorded sessions` : 'No attendance records yet'}
          </p>
        </motion.div>

        <motion.div
          variants={itemFadeUp}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.18, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Learning Path Progress</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
            <AnimatedNumber value={data.learningStats.progressPercent} suffix="%" />
          </p>
          <div className="mt-2">
            <AnimatedProgressBar percent={data.learningStats.progressPercent} />
          </div>
          <p className="mt-1.5 text-xs text-[#475569] dark:text-[#94A3B8] truncate">
            {data.learningStats.targetGoal || 'No roadmap generated yet'}
          </p>
        </motion.div>

        <motion.div
          variants={itemFadeUp}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.18, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Interview Readiness</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {avgInterviewScore !== null ? (
              <AnimatedNumber value={avgInterviewScore} suffix="/100" />
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
            {data.interviews.length} sessions logged
          </p>
        </motion.div>
      </motion.div>

      {/* Main Analytics + Module Summaries */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Subject-Wise Performance Chart */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.08, ease: EASE_SETTLE }}
          className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold">Subject-Wise Academic Performance</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Aggregated from PostgreSQL midterms, labs, and assessments
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Full Transcript →
            </button>
          </div>

          {data.subjectChart.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.subjectChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="subject" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="score"
                    name="Average Score (%)"
                    fill="#2563EB"
                    radius={[6, 6, 0, 0]}
                    barSize={42}
                    animationDuration={650}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-[#475569] dark:text-[#94A3B8]">
              No assessment records logged yet.
            </div>
          )}
        </motion.div>

        {/* Connected Intelligence Status Cards */}
        <motion.div
          variants={containerStagger}
          initial="hidden"
          animate="visible"
          className="lg:col-span-5 space-y-4"
        >
          {/* ML Performance Prediction Snapshot */}
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">ML Performance Forecast</span>
              <button
                type="button"
                onClick={() => onNavigate('performance')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                Open Predictor
              </button>
            </div>
            {data.latestPrediction ? (
              <div className="mt-3 flex items-baseline justify-between">
                <div>
                  <p className="font-mono text-xl font-bold tabular-nums">
                    {data.latestPrediction.predictedScoreRange}
                  </p>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    Projected GPA {data.latestPrediction.predictedGpa} · Risk: {data.latestPrediction.riskLevel.toUpperCase()}
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
                  Run the Random Forest predictor on your current records.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('performance')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white whitespace-nowrap shrink-0"
                >
                  Predict Now
                </button>
              </div>
            )}
          </motion.div>

          {/* Resume Analyzer Snapshot */}
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">Resume Analysis Status</span>
              <button
                type="button"
                onClick={() => onNavigate('resume')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                Analyze Resume
              </button>
            </div>
            {data.latestResume ? (
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">ATS Alignment</p>
                  <p className="font-mono text-lg font-bold tabular-nums">
                    <AnimatedNumber value={data.latestResume.atsCompatibilityScore} suffix="%" />
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Role Match</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-[#10B981]">
                    <AnimatedNumber value={data.latestResume.jobMatchScore} suffix="%" />
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
                Upload a PDF or DOCX resume to benchmark ATS alignment and skill gaps.
              </p>
            )}
          </motion.div>

          {/* Career Recommendations Snapshot */}
          <motion.div
            variants={itemFadeUp}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">Top Career Match</span>
              <button
                type="button"
                onClick={() => onNavigate('career')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                Explore Paths
              </button>
            </div>
            {data.latestCareer && data.latestCareer.recommendations.length > 0 ? (
              <div className="mt-2">
                <p className="font-display font-semibold text-base">
                  {data.latestCareer.recommendations[0].roleTitle}
                </p>
                <p className="text-xs font-mono text-[#10B981] tabular-nums">
                  {data.latestCareer.recommendations[0].fitScore}% profile alignment
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
                Generate personalized role matches and compare career progressions.
              </p>
            )}
          </motion.div>
        </motion.div>
      </div>

      {/* Bottom Row: Assignments & Upcoming Verified Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between dark:border-[#1E293B]">
            <h2 className="font-display text-base font-semibold">Course Assignments</h2>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              View All →
            </button>
          </div>
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {data.assignments.length === 0 ? (
              <p className="p-6 text-sm text-[#475569] dark:text-[#94A3B8]">No assignments currently scheduled.</p>
            ) : (
              data.assignments.map((a) => (
                <div key={a.id} className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC]/60 transition-colors dark:hover:bg-[#0B1120]/40">
                  <div>
                    <p className="text-sm font-medium">{a.title}</p>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      {a.courseCode} · Due {a.dueDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {a.status === 'pending' ? (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => handleSubmitAssignment(a.id)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] text-[#0F172A] transition-colors dark:border-[#1E293B] dark:text-white"
                      >
                        Mark Submitted
                      </motion.button>
                    ) : (
                      <motion.span
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.2, ease: EASE_SETTLE }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#10B981]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {a.score !== null ? `${a.score}/100` : 'Submitted'}
                      </motion.span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between dark:border-[#1E293B]">
            <h2 className="font-display text-base font-semibold">Verified Admission Deadlines</h2>
            <button
              type="button"
              onClick={() => onNavigate('admission')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Admission AI →
            </button>
          </div>
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {data.upcomingInstitutions.map((inst) => (
              <div key={inst.id} className="px-6 py-3.5 hover:bg-[#F8FAFC]/60 transition-colors dark:hover:bg-[#0B1120]/40">
                <p className="text-sm font-medium">{inst.name}</p>
                <p className="mt-0.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                  {inst.deadlines[0]?.cycle} · <span className="font-mono">{inst.deadlines[0]?.date}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Module Launchers */}
      <motion.div
        variants={containerStagger}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
      >
        {[
          { label: 'Live Quizzes', nav: 'quizzes' as NavSection, icon: ClipboardCheck },
          { label: 'Practice Tests', nav: 'practice' as NavSection, icon: Sparkles },
          { label: 'Resume Analyzer', nav: 'resume' as NavSection, icon: FileText },
          { label: 'Career Engine', nav: 'career' as NavSection, icon: Briefcase },
          { label: 'Learning Paths', nav: 'learning' as NavSection, icon: BookOpen },
          { label: 'Mock Interview', nav: 'interview' as NavSection, icon: MessageSquare },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.nav}
              variants={itemFadeUp}
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.16, ease: EASE_SETTLE }}
              onClick={() => onNavigate(item.nav)}
              className="group flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-left text-xs font-semibold hover:border-[#2563EB] hover:bg-white transition-colors dark:bg-[#111827] dark:border-[#1E293B] dark:hover:bg-[#0B1120]"
            >
              <span className="flex items-center gap-2">
                <Icon className="h-4 w-4 text-[#2563EB]" />
                {item.label}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[#475569] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#2563EB]" />
            </motion.button>
          );
        })}
      </motion.div>
    </div>
  );
}
