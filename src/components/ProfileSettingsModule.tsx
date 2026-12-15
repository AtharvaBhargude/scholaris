import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, CheckCircle2, Moon, Sun } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NotificationItem, PlatformUser, StudentProfile, FacultyProfile } from '../types/platform.ts';
import { EASE_SETTLE } from './ui/MotionPrimitives.tsx';

interface ProfileSettingsModuleProps {
  user: PlatformUser;
  profile: StudentProfile | FacultyProfile | null;
  notifications: NotificationItem[];
  isDark: boolean;
  onToggleTheme: () => void;
  onRefresh: () => Promise<void>;
}

const DEGREE_TYPES = [
  'Graduation — B.Tech / B.E. (Engineering)',
  'Graduation — MBBS / BDS (Medical)',
  'Graduation — B.Sc / B.A / B.Com / BBA',
  'Graduation — B.A. LL.B. / LL.B. (Law)',
  'Postgraduate — M.Tech / M.S. (Engineering & AI)',
  'Postgraduate — M.Sc / M.A / MCA',
  'Postgraduate — MBA / PGDM (Management)',
  'Postgraduate — MD / MS (Medical PG)',
  'Global Graduate — International MS / M.Comp',
];

export function ProfileSettingsModule({
  user,
  profile,
  notifications,
  isDark,
  onToggleTheme,
  onRefresh,
}: ProfileSettingsModuleProps) {
  const studentProf = user.role === 'student' ? (profile as StudentProfile | null) : null;
  const facultyProf = user.role === 'faculty' ? (profile as FacultyProfile | null) : null;

  const [fullName, setFullName] = useState(user.fullName);
  const [department, setDepartment] = useState(studentProf?.department || user.department || '');
  const [collegeName, setCollegeName] = useState(studentProf?.collegeName || '');
  const [targetCareer, setTargetCareer] = useState(studentProf?.targetCareer || '');
  const [targetDegree, setTargetDegree] = useState(studentProf?.targetDegree || '');
  const [cgpa, setCgpa] = useState(studentProf?.cgpa ? String(studentProf.cgpa) : '');
  const [designation, setDesignation] = useState(facultyProf?.designation || '');
  const [officeHours, setOfficeHours] = useState(facultyProf?.officeHours || '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setSaveError(null);
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          department,
          ...(user.role === 'student'
            ? { collegeName, targetCareer, targetDegree, cgpa: Number(cgpa) || 0 }
            : {}),
          ...(user.role === 'faculty' ? { designation, officeHours } : {}),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save profile.');
      setSavedMsg('Profile saved to PostgreSQL.');
      await onRefresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function markRead(id: number) {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PUT' });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <p className="text-xs font-medium text-[#2563EB]">Account &amp; Workspace Preferences</p>
        <h1 className="mt-1 font-display text-2xl font-bold">Profile &amp; Settings</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <h2 className="font-display text-base font-semibold">Personal &amp; Academic Information</h2>

          <AnimatePresence>
            {savedMsg && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 flex items-center gap-2 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savedMsg}
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {saveError && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:border-red-900 dark:text-red-300"
              >
                {saveError}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Role (Server-Enforced)</label>
              <input
                type="text"
                disabled
                value={user.role.toUpperCase()}
                className="w-full rounded-lg border border-[#E2E8F0] bg-slate-100 px-3 py-2 text-sm font-mono text-[#475569] dark:bg-[#0B1120]/60 dark:border-[#1E293B]"
              />
            </div>
          </div>

          {user.role === 'student' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Department / Field of Study</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Enter your department"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">College / Institution Name</label>
                  <input
                    type="text"
                    value={collegeName}
                    onChange={(e) => setCollegeName(e.target.value)}
                    placeholder="Enter your college or institution"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Degree Type / Admission Track</label>
                <select
                  value={targetDegree}
                  onChange={(e) => setTargetDegree(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                >
                  <option value="">Select a degree type</option>
                  {targetDegree && !DEGREE_TYPES.some((degree) => degree === targetDegree) && (
                    <option value={targetDegree}>{targetDegree}</option>
                  )}
                  {DEGREE_TYPES.map((degree) => (
                    <option key={degree} value={degree}>{degree}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Target Career</label>
                <input
                  type="text"
                  value={targetCareer}
                  onChange={(e) => setTargetCareer(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Current CGPA (out of 10)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  value={cgpa}
                  onChange={(e) => setCgpa(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
              </div>
            </div>
            </>
          )}

          {user.role === 'faculty' && (
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              />
            </div>
          )}

          {user.role === 'faculty' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Designation</label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Office Hours</label>
                <input
                  type="text"
                  value={officeHours}
                  onChange={(e) => setOfficeHours(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
              </div>
            </div>
          )}

          <motion.button
            type="submit"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_SETTLE }}
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </motion.button>
        </form>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 flex items-center justify-between dark:bg-[#111827] dark:border-[#1E293B]">
            <div>
              <h2 className="font-display text-base font-semibold">Display Theme</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Switch between light academic and dark workspace mode</p>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB]/60 transition-colors dark:bg-[#0B1120] dark:border-[#1E293B]"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {isDark ? 'Light Mode' : 'Dark Mode'}
            </motion.button>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center gap-2 dark:border-[#1E293B]">
              <Bell className="h-4 w-4 text-[#2563EB]" />
              <h2 className="font-display text-base font-semibold">Notifications</h2>
            </div>
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {notifications.length === 0 ? (
                <p className="p-5 text-xs text-[#475569] dark:text-[#94A3B8]">All caught up.</p>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className="p-4 flex items-start justify-between gap-3">
                    <div>
                      <p className={`text-xs font-semibold ${n.isRead ? 'text-[#475569] dark:text-[#94A3B8]' : ''}`}>
                        {n.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#475569] dark:text-[#94A3B8]">{n.body}</p>
                    </div>
                    {!n.isRead && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={() => markRead(n.id)}
                        className="text-[11px] font-medium text-[#2563EB] hover:underline shrink-0"
                      >
                        Mark read
                      </motion.button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
