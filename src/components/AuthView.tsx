import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Code2, KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { signInWithGoogle, setMemoryToken } from '../lib/firebase.ts';
import { EASE_SETTLE, SpringTabs } from './ui/MotionPrimitives.tsx';

interface AuthViewProps {
  onBack: () => void;
  onAuthenticated: () => Promise<void>;
  demoLoginEnabled: boolean;
}

type AuthMode = 'login' | 'register' | 'developer' | 'forgot';

export function AuthView({ onBack, onAuthenticated, demoLoginEnabled }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'student' | 'faculty' | 'admin'>('student');
  const [institutionName, setInstitutionName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setError(null);
    setLoading(true);
    try {
      setMemoryToken(null);
      await signInWithGoogle();
      await onAuthenticated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoAccess(demoRole: 'student' | 'faculty' | 'admin') {
    if (!demoLoginEnabled) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: demoRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sandbox sign-in failed.');
      setMemoryToken(data.token);
      await onAuthenticated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sandbox login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Invalid credentials.');
        setMemoryToken(data.token);
        await onAuthenticated();
      } else if (mode === 'developer') {
        const res = await fetch('/api/auth/developer-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Developer sign-in failed.');
        setMemoryToken(data.token);
        await onAuthenticated();
      } else if (mode === 'register') {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            password,
            fullName,
            role,
            ...(role === 'admin' ? { institutionName } : { joinCode }),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Registration failed.');
        setMemoryToken(data.token);
        await onAuthenticated();
      } else if (mode === 'forgot') {
        if (!previewResetCode) {
          const res = await fetch('/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Reset failed.');
          setPreviewResetCode(data.previewResetCode || 'SENT');
          setNotice(data.message);
        } else {
          const res = await fetch('/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, resetCode, newPassword }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Password update failed.');
          setNotice(data.message);
          setPreviewResetCode(null);
          setMode('login');
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex flex-col justify-center py-10 px-4">
      <div className="mx-auto w-full max-w-md">
        <motion.button
          type="button"
          whileHover={{ x: -2 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.15, ease: EASE_SETTLE }}
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white mb-6"
        >
          <img src="/scholaris-logo.png" alt="" className="h-5 w-5 rounded object-contain" />
          <ArrowLeft className="h-4 w-4" />
          Back to Scholaris
        </motion.button>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: EASE_SETTLE }}
          className="rounded-xl border border-[#E2E8F0] bg-white p-7 dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <div className="mb-6">
            <AnimatePresence mode="wait">
              <motion.h1
                key={mode}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: EASE_SETTLE }}
                className="font-display text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC]"
              >
                {mode === 'login'
                  ? 'Sign In to Scholaris'
                  : mode === 'register'
                    ? 'Create Your Account'
                    : mode === 'developer'
                      ? 'Developer Sign In'
                      : 'Reset Password'}
              </motion.h1>
            </AnimatePresence>
            <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
              {mode === 'developer'
                ? 'Private developer access. There is no public developer registration.'
                : 'University-scoped access for students, faculty, and administrators.'}
            </p>
          </div>

          {mode !== 'developer' && mode !== 'forgot' && <>
          {/* Primary Google Sign-In */}
          <motion.button
            type="button"
            disabled={loading}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.99 }}
            transition={{ duration: 0.14, ease: EASE_SETTLE }}
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC] hover:border-[#2563EB]/60 transition-colors disabled:opacity-50 dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#F8FAFC] dark:hover:bg-slate-900"
          >
            <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
            Continue with Google
          </motion.button>

          <div className="my-5 flex items-center gap-3 text-xs text-[#475569] dark:text-[#94A3B8]">
            <div className="h-px flex-1 bg-[#E2E8F0] dark:bg-[#1E293B]" />
            <span>or use email credentials</span>
            <div className="h-px flex-1 bg-[#E2E8F0] dark:bg-[#1E293B]" />
          </div>
          </>}

          {/* Mode Tabs with Spring Indicator */}
          <div className="mb-5">
            <SpringTabs
              layoutId="auth-mode-tabs"
              activeTab={mode}
              onChange={(next) => {
                setMode(next);
                setError(null);
              }}
              className="w-full grid grid-cols-4"
              tabs={[
                { id: 'login', label: 'Sign In' },
                { id: 'register', label: 'Register' },
                { id: 'developer', label: 'Developer' },
                { id: 'forgot', label: 'Forgot' },
              ]}
            />
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {notice && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300"
              >
                {notice}
                {previewResetCode && previewResetCode !== 'SENT' && (
                  <p className="mt-1 font-mono font-semibold">Verification code: {previewResetCode}</p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleSubmit} className="space-y-4">
            <AnimatePresence initial={false}>
              {mode === 'register' && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: EASE_SETTLE }}
                  className="space-y-4 overflow-hidden"
                >
                  <div>
                    <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                        Account Role
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as 'student' | 'faculty' | 'admin')}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                      >
                        <option value="student">Student</option>
                        <option value="faculty">Faculty / Teacher</option>
                        <option value="admin">University Administrator</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                        {role === 'admin' ? 'College / University Name' : 'University Join Code'}
                      </label>
                      <input
                        type="text"
                        required
                        value={role === 'admin' ? institutionName : joinCode}
                        onChange={(e) => role === 'admin'
                          ? setInstitutionName(e.target.value)
                          : setJoinCode(e.target.value.toUpperCase())}
                        placeholder={role === 'admin' ? 'Your institution' : 'Ask your administrator'}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@university.edu"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                />
              </div>
            )}

            {mode === 'forgot' && previewResetCode && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                    6-Digit Reset Code
                  </label>
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-mono text-[#0F172A] focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] mb-1">
                    New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                  />
                </div>
              </motion.div>
            )}

            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.99 }}
              transition={{ duration: 0.14, ease: EASE_SETTLE }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50"
            >
              {mode === 'login' && <Mail className="h-4 w-4" />}
              {mode === 'register' && <UserPlus className="h-4 w-4" />}
              {mode === 'developer' && <Code2 className="h-4 w-4" />}
              {mode === 'forgot' && <KeyRound className="h-4 w-4" />}
              {loading
                ? 'Processing...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : mode === 'developer'
                      ? 'Developer Sign In'
                      : previewResetCode
                        ? 'Confirm Password Reset'
                        : 'Send Verification Code'}
            </motion.button>
          </form>

          {/* Sandbox Role Accounts */}
          {mode !== 'developer' && demoLoginEnabled && <div className="mt-6 pt-5 border-t border-[#E2E8F0] dark:border-[#1E293B]">
            <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] mb-2.5">
              Quick Sandbox Demo Sign-In
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(['student', 'faculty', 'admin'] as const).map((demoRole) => (
                <motion.button
                  key={demoRole}
                  type="button"
                  disabled={loading}
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.14, ease: EASE_SETTLE }}
                  onClick={() => handleDemoAccess(demoRole)}
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-white text-[#0F172A] transition-colors capitalize dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#F8FAFC] dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  {demoRole}
                </motion.button>
              ))}
            </div>
          </div>
          }
        </motion.div>
      </div>
    </div>
  );
}
