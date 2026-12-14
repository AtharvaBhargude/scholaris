import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Plus, Search, UserCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PlatformUser } from '../types/platform.ts';
import { EASE_SETTLE, SpringTabs } from './ui/MotionPrimitives.tsx';

interface StudentManagementModuleProps {
  user: PlatformUser;
}

interface StudentListItem {
  id: number;
  fullName: string;
  email: string;
  department: string;
  studentCode: string;
  semester: number;
  cgpa: number;
  targetCareer: string;
}

interface StudentDetail {
  student: { id: number; fullName: string; email: string; department: string };
  profile: { studentCode: string; semester: number; cgpa: number; targetCareer: string } | null;
  attendance: Array<{ id: number; date: string; status: string; courseCode: string; courseTitle: string }>;
  academicRecords: Array<{
    id: number;
    term: string;
    assessmentType: string;
    title: string;
    score: number;
    maxScore: number;
    gradeLetter: string;
    facultyRemark: string | null;
    courseCode: string;
  }>;
  assignments: Array<{
    id: number;
    title: string;
    dueDate: string;
    status: string;
    score: number | null;
    maxScore: number;
    courseCode: string;
  }>;
}

interface CourseItem {
  id: number;
  code: string;
  title: string;
  department: string;
  credits: number;
  semester: string;
  facultyName?: string | null;
}

interface AdminUserRow {
  id: number;
  email: string;
  fullName: string;
  role: 'student' | 'faculty' | 'admin';
  department: string;
  isActive: boolean;
}

export function StudentManagementModule({ user }: StudentManagementModuleProps) {
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'records' | 'faculty-actions' | 'admin-controls'>('records');

  // Faculty forms
  const [attCourseId, setAttCourseId] = useState<number>(1);
  const [attDate, setAttDate] = useState('2026-12-12');
  const [attStatus, setAttStatus] = useState<'present' | 'absent' | 'late'>('present');

  const [gradeCourseId, setGradeCourseId] = useState<number>(1);
  const [gradeTitle, setGradeTitle] = useState('');
  const [gradeType, setGradeType] = useState('midterm');
  const [gradeScore, setGradeScore] = useState(85);
  const [gradeRemark, setGradeRemark] = useState('');

  // Admin new course form
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseDept, setNewCourseDept] = useState('Computer Science & Engineering');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadBase() {
    try {
      const [stRes, cRes] = await Promise.all([authFetch('/api/students'), authFetch('/api/courses')]);
      const stData = await stRes.json();
      const cData = await cRes.json();
      const list: StudentListItem[] = stData.students || [];
      setStudents(list);
      const courseList: CourseItem[] = cData.courses || [];
      setCourses(courseList);
      if (courseList.length > 0) {
        setAttCourseId(courseList[0].id);
        setGradeCourseId(courseList[0].id);
      }
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
      if (user.role === 'admin') {
        const uRes = await authFetch('/api/admin/users');
        const uData = await uRes.json();
        setAdminUsers(uData.users || []);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load student records.');
    }
  }

  async function loadDetail(id: number) {
    try {
      const res = await authFetch(`/api/students/${id}`);
      const data = await res.json();
      if (res.ok) setDetail(data);
    } catch {
      // handled cleanly
    }
  }

  useEffect(() => {
    loadBase();
  }, [user.id, user.role]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  async function handleLogAttendance(e: FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({
          studentUserId: selectedId,
          courseId: attCourseId,
          date: attDate,
          status: attStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record attendance.');
      setFeedback('Attendance entry saved to PostgreSQL.');
      await loadDetail(selectedId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Attendance save failed.');
    }
  }

  async function handleUploadMarks(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !gradeTitle.trim()) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch('/api/academic-records', {
        method: 'POST',
        body: JSON.stringify({
          studentUserId: selectedId,
          courseId: gradeCourseId,
          term: 'Sem 6',
          assessmentType: gradeType,
          title: gradeTitle.trim(),
          score: Number(gradeScore),
          maxScore: 100,
          facultyRemark: gradeRemark.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save marks.');
      setFeedback('Assessment score and faculty remark saved.');
      setGradeTitle('');
      setGradeRemark('');
      await loadDetail(selectedId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save assessment.');
    }
  }

  async function handleCreateCourse(e: FormEvent) {
    e.preventDefault();
    if (!newCourseCode.trim() || !newCourseTitle.trim()) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch('/api/courses', {
        method: 'POST',
        body: JSON.stringify({
          code: newCourseCode.trim(),
          title: newCourseTitle.trim(),
          department: newCourseDept.trim(),
          credits: 4,
          semester: 'Fall 2026',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create course.');
      setNewCourseCode('');
      setNewCourseTitle('');
      setFeedback(`Course ${data.course.code} added to catalog.`);
      await loadBase();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Course creation failed.');
    }
  }

  async function handleToggleUserRole(targetId: number, role: 'student' | 'faculty' | 'admin', isActive: boolean) {
    try {
      const res = await authFetch(`/api/admin/users/${targetId}`, {
        method: 'PUT',
        body: JSON.stringify({ role, isActive }),
      });
      if (res.ok) {
        setFeedback('User role and permissions updated.');
        await loadBase();
      }
    } catch {
      // handled cleanly
    }
  }

  const filteredStudents = students.filter(
    (s) =>
      s.fullName.toLowerCase().includes(search.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(search.toLowerCase()),
  );

  const tabs: Array<{ id: 'records' | 'faculty-actions' | 'admin-controls'; label: string }> = [
    { id: 'records', label: 'Academic Records' },
    ...(user.role === 'faculty' || user.role === 'admin'
      ? [{ id: 'faculty-actions' as const, label: 'Attendance & Marks' }]
      : []),
    ...(user.role === 'admin' ? [{ id: 'admin-controls' as const, label: 'Users & Courses' }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <div>
          <p className="text-xs font-medium text-[#2563EB]">
            Module 02 · {user.role === 'student' ? 'Personal Academic Ledger' : user.role === 'faculty' ? 'Faculty Cohort Console' : 'Institutional Administration'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">Smart Student Management</h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Manage attendance records, examination marks, faculty remarks, courses, and role permissions.
          </p>
        </div>

        <SpringTabs
          layoutId="student-mgmt-tabs"
          activeTab={activeTab}
          onChange={setActiveTab}
          className="self-start"
          tabs={tabs}
        />
      </div>

      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4" />
            {feedback}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {activeTab !== 'admin-controls' ? (
          <motion.div
            key="tab-records-view"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_SETTLE }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            {/* Student Selector Sidebar */}
            <div className="lg:col-span-4 space-y-3">
              {user.role !== 'student' && (
                <div className="relative">
                  <Search className="h-4 w-4 text-[#475569] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by student name or code..."
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm dark:bg-[#111827] dark:border-[#1E293B]"
                  />
                </div>
              )}

              <div className="rounded-xl border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0] overflow-hidden dark:bg-[#111827] dark:border-[#1E293B] dark:divide-[#1E293B]">
                {filteredStudents.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedId(st.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      selectedId === st.id
                        ? 'bg-[#F8FAFC] dark:bg-[#0B1120]'
                        : 'hover:bg-[#F8FAFC]/60 dark:hover:bg-[#0B1120]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm">{st.fullName}</span>
                      <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
                        CGPA {st.cgpa.toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                      {st.studentCode} · Sem {st.semester} · {st.department}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Right Main Detail Pane */}
            <div className="lg:col-span-8 space-y-6">
              <AnimatePresence mode="wait">
                {activeTab === 'records' && detail && (
                  <motion.div
                    key={`detail-${detail.student.id}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE_SETTLE }}
                    className="space-y-6"
                  >
                    <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]">
                      <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between">
                        <h2 className="font-display text-base font-semibold">
                          Examination &amp; Assessment Records — {detail.student.fullName}
                        </h2>
                        <span className="font-mono text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
                          {detail.academicRecords.length} entries
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-[#F8FAFC] text-left text-xs text-[#475569] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                            <tr>
                              <th className="px-5 py-3 font-medium">Course</th>
                              <th className="px-5 py-3 font-medium">Assessment</th>
                              <th className="px-5 py-3 font-medium text-right">Score</th>
                              <th className="px-5 py-3 font-medium text-right">Grade</th>
                              <th className="px-5 py-3 font-medium">Faculty Remark</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                            {detail.academicRecords.map((r) => (
                              <tr key={r.id} className="hover:bg-[#F8FAFC]/60 transition-colors dark:hover:bg-[#0B1120]/40">
                                <td className="px-5 py-3 font-mono text-xs font-semibold text-[#2563EB]">{r.courseCode}</td>
                                <td className="px-5 py-3">
                                  <p className="font-medium">{r.title}</p>
                                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                                    {r.term} · {r.assessmentType}
                                  </p>
                                </td>
                                <td className="px-5 py-3 font-mono text-right tabular-nums">
                                  {r.score}/{r.maxScore}
                                </td>
                                <td className="px-5 py-3 font-mono text-right font-semibold">{r.gradeLetter}</td>
                                <td className="px-5 py-3 text-xs text-[#475569] dark:text-[#94A3B8]">
                                  {r.facultyRemark || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]">
                      <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                        <h2 className="font-display text-base font-semibold">Recent Attendance Log</h2>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-5">
                        {detail.attendance.slice(0, 12).map((a) => (
                          <div
                            key={a.id}
                            className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                          >
                            <p className="font-mono font-semibold">{a.courseCode}</p>
                            <p className="text-[#475569] dark:text-[#94A3B8] mt-0.5 tabular-nums">{a.date}</p>
                            <p
                              className={`mt-1 font-medium ${
                                a.status === 'present'
                                  ? 'text-[#10B981]'
                                  : a.status === 'late'
                                    ? 'text-amber-600'
                                    : 'text-red-600'
                              }`}
                            >
                              {a.status === 'present' ? '● Present' : a.status === 'late' ? '▲ Late' : '✕ Absent'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'faculty-actions' && (user.role === 'faculty' || user.role === 'admin') && (
                  <motion.div
                    key="tab-faculty-forms"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE_SETTLE }}
                    className="grid grid-cols-1 md:grid-cols-2 gap-6"
                  >
                    <form
                      onSubmit={handleLogAttendance}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 dark:bg-[#111827] dark:border-[#1E293B]"
                    >
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-[#2563EB]" />
                        <h2 className="font-display text-base font-semibold">Record Attendance</h2>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Course</label>
                        <select
                          value={attCourseId}
                          onChange={(e) => setAttCourseId(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                        >
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} — {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium mb-1">Session Date</label>
                          <input
                            type="date"
                            value={attDate}
                            onChange={(e) => setAttDate(e.target.value)}
                            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">Status</label>
                          <select
                            value={attStatus}
                            onChange={(e) => setAttStatus(e.target.value as 'present' | 'absent' | 'late')}
                            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                          >
                            <option value="present">Present</option>
                            <option value="late">Late</option>
                            <option value="absent">Absent</option>
                          </select>
                        </div>
                      </div>
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.98 }}
                        className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
                      >
                        Save Attendance Entry
                      </motion.button>
                    </form>

                    <form
                      onSubmit={handleUploadMarks}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 dark:bg-[#111827] dark:border-[#1E293B]"
                    >
                      <div className="flex items-center gap-2">
                        <Plus className="h-4 w-4 text-[#10B981]" />
                        <h2 className="font-display text-base font-semibold">Upload Marks &amp; Remark</h2>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Course</label>
                        <select
                          value={gradeCourseId}
                          onChange={(e) => setGradeCourseId(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                        >
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} — {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Assessment Title</label>
                        <input
                          type="text"
                          required
                          value={gradeTitle}
                          onChange={(e) => setGradeTitle(e.target.value)}
                          placeholder="e.g., Unit 3 Practical Lab"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium mb-1">Type</label>
                          <select
                            value={gradeType}
                            onChange={(e) => setGradeType(e.target.value)}
                            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                          >
                            <option value="midterm">Midterm</option>
                            <option value="quiz">Quiz</option>
                            <option value="lab">Lab</option>
                            <option value="assignment">Assignment</option>
                            <option value="final">Final Exam</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">Score (out of 100)</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={gradeScore}
                            onChange={(e) => setGradeScore(Number(e.target.value))}
                            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono dark:bg-[#0B1120] dark:border-[#1E293B]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Faculty Academic Remark</label>
                        <input
                          type="text"
                          value={gradeRemark}
                          onChange={(e) => setGradeRemark(e.target.value)}
                          placeholder="Constructive guidance for student..."
                          className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                        />
                      </div>
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.98 }}
                        className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#10B981] hover:bg-emerald-600 rounded-lg"
                      >
                        Publish Marks &amp; Notify Student
                      </motion.button>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        ) : (
          user.role === 'admin' && (
            <motion.div
              key="tab-admin-controls"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: EASE_SETTLE }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              <div className="lg:col-span-8 rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]">
                <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                  <h2 className="font-display text-base font-semibold">User Role &amp; Access Permissions</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-[#F8FAFC] text-left text-xs text-[#475569] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                      <tr>
                        <th className="px-5 py-3 font-medium">User</th>
                        <th className="px-5 py-3 font-medium">Department</th>
                        <th className="px-5 py-3 font-medium">Role</th>
                        <th className="px-5 py-3 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                      {adminUsers.map((u) => (
                        <tr key={u.id}>
                          <td className="px-5 py-3">
                            <p className="font-medium">{u.fullName}</p>
                            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{u.email}</p>
                          </td>
                          <td className="px-5 py-3 text-xs text-[#475569] dark:text-[#94A3B8]">{u.department}</td>
                          <td className="px-5 py-3">
                            <select
                              value={u.role}
                              onChange={(e) =>
                                handleToggleUserRole(u.id, e.target.value as 'student' | 'faculty' | 'admin', u.isActive)
                              }
                              className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-xs dark:bg-[#0B1120] dark:border-[#1E293B]"
                            >
                              <option value="student">Student</option>
                              <option value="faculty">Faculty</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleToggleUserRole(u.id, u.role, !u.isActive)}
                              className={`text-xs font-medium ${u.isActive ? 'text-[#10B981]' : 'text-red-600'}`}
                            >
                              {u.isActive ? '● Active' : '✕ Suspended'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <form
                onSubmit={handleCreateCourse}
                className="lg:col-span-4 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 self-start dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <h2 className="font-display text-base font-semibold">Add New Course</h2>
                <div>
                  <label className="block text-xs font-medium mb-1">Course Code</label>
                  <input
                    type="text"
                    required
                    value={newCourseCode}
                    onChange={(e) => setNewCourseCode(e.target.value)}
                    placeholder="CS410"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Course Title</label>
                  <input
                    type="text"
                    required
                    value={newCourseTitle}
                    onChange={(e) => setNewCourseTitle(e.target.value)}
                    placeholder="Distributed Systems & Cloud Computing"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Department</label>
                  <input
                    type="text"
                    required
                    value={newCourseDept}
                    onChange={(e) => setNewCourseDept(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.98 }}
                  className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
                >
                  Create Course
                </motion.button>
              </form>
            </motion.div>
          )
        )}
      </AnimatePresence>
    </div>
  );
}
