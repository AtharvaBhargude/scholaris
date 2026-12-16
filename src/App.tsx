import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  BookOpen,
  Briefcase,
  ClipboardCheck,
  Compass,
  FileText,
  Flag,
  GraduationCap,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, getMemoryToken, logOut, setMemoryToken } from './lib/firebase.ts';
import type {
  FacultyProfile,
  NavSection,
  NotificationItem,
  PlatformUser,
  StudentProfile,
} from './types/platform.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthView } from './components/AuthView.tsx';
import { DashboardHome } from './components/DashboardHome.tsx';
import { AdmissionAssistantModule } from './components/AdmissionAssistantModule.tsx';
import { StudentManagementModule } from './components/StudentManagementModule.tsx';
import { QuizzesModule } from './components/QuizzesModule.tsx';
import { PracticeTestModule } from './components/PracticeTestModule.tsx';
import { PerformancePredictionModule } from './components/PerformancePredictionModule.tsx';
import { ResumeAnalyzerModule } from './components/ResumeAnalyzerModule.tsx';
import { CareerRecommendationsModule } from './components/CareerRecommendationsModule.tsx';
import { LearningPathModule } from './components/LearningPathModule.tsx';
import { InterviewPrepModule } from './components/InterviewPrepModule.tsx';
import { ProfileSettingsModule } from './components/ProfileSettingsModule.tsx';
import { VoiceAssistantBot } from './components/VoiceAssistantBot.tsx';
import { GuidedWalkthroughModal } from './components/GuidedWalkthroughModal.tsx';
import { DeveloperConsoleModule } from './components/DeveloperConsoleModule.tsx';
import { UniversityJoinView } from './components/UniversityJoinView.tsx';
import { ReportIssueModal } from './components/ReportIssueModal.tsx';
import { VoiceActionProvider } from './lib/VoiceActionContext.tsx';
import { EASE_SETTLE } from './components/ui/MotionPrimitives.tsx';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'admission', label: 'AI Admission Assistant', icon: GraduationCap },
  { id: 'students', label: 'Student Management', icon: Users },
  { id: 'quizzes', label: 'Quizzes & Attendance', icon: ClipboardCheck },
  { id: 'practice', label: 'Practice Tests', icon: Sparkles },
  { id: 'performance', label: 'Performance Prediction', icon: LineChart },
  { id: 'resume', label: 'Resume Analyzer', icon: FileText },
  { id: 'career', label: 'Career Recommendations', icon: Briefcase },
  { id: 'learning', label: 'Learning Paths', icon: BookOpen },
  { id: 'interview', label: 'Interview Preparation', icon: MessageSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DEVELOPER_NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'developer-dashboard', label: 'Platform Metrics', icon: LayoutDashboard },
  { id: 'developer-reports', label: 'User Reports', icon: ClipboardCheck },
];

export default function App() {
  const [view, setView] = useState<'landing' | 'auth' | 'app'>('landing');
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [tabRefreshKey, setTabRefreshKey] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('scholaris-theme') === 'dark';
    } catch {
      return false;
    }
  });
  const themeTimerRef = useRef<number | null>(null);

  const [user, setUser] = useState<PlatformUser | null>(null);
  const [profile, setProfile] = useState<StudentProfile | FacultyProfile | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [demoLoginEnabled, setDemoLoginEnabled] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [tourMode, setTourMode] = useState<'closed' | 'prompt' | 'tour'>('closed');

  useEffect(() => {
    let active = true;
    fetch('/api/public/settings')
      .then(async (response) => {
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Public settings endpoint returned a non-JSON response.');
        }
        const data = await response.json() as { demoLoginEnabled?: boolean; error?: string };
        if (!response.ok) throw new Error(data.error || 'Could not load public settings.');
        if (active) setDemoLoginEnabled(data.demoLoginEnabled === true);
      })
      .catch((error: unknown) => {
        console.error('Failed to load public settings:', error);
        if (active) setDemoLoginEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('scholaris-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    return () => {
      if (themeTimerRef.current !== null) {
        window.clearTimeout(themeTimerRef.current);
      }
    };
  }, []);

  function handleToggleTheme() {
    const root = document.documentElement;
    root.classList.add('theme-transitioning');
    if (themeTimerRef.current !== null) {
      window.clearTimeout(themeTimerRef.current);
    }
    setIsDark((d) => !d);
    themeTimerRef.current = window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
      themeTimerRef.current = null;
    }, 380);
  }

  async function fetchSessionProfile() {
    try {
      const res = await authFetch('/api/auth/me');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Unable to load account session (HTTP ${res.status}).`);
      }
      setUser(data.user);
      setProfile(data.profile);
      setNotifications(data.notifications || []);
      setActiveNav(
        data.user.role === 'developer'
          ? 'developer-dashboard'
          : data.user.universityId === null
            ? 'admission'
            : 'dashboard',
      );
      setView('app');
    } catch (error) {
      setUser(null);
      setProfile(null);
      throw error;
    }
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      try {
        if (fbUser || getMemoryToken()) {
          await fetchSessionProfile();
        }
      } catch (error) {
        console.error('Failed to restore authenticated session:', error);
      } finally {
        setCheckingSession(false);
      }
    });
    return () => unsubscribe();
  }, []);

  async function handleDemoLogin(role: 'student' | 'faculty' | 'admin') {
    if (!demoLoginEnabled) return;
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) return;
      setMemoryToken(data.token);
      await fetchSessionProfile();
    } catch {
      setView('auth');
    }
  }

  async function handleLogout() {
    window.dispatchEvent(new CustomEvent('scholaris:stop-voice', { detail: { source: 'logout' } }));
    setTourMode('closed');
    setReportDialogOpen(false);
    await logOut();
    setUser(null);
    setProfile(null);
    setNotifications([]);
    setActiveNav('dashboard');
    setView('landing');
  }

  useEffect(() => {
    if (view !== 'app' || !user || user.role === 'developer') return;
    let alreadyHandled = false;
    try {
      alreadyHandled = window.localStorage.getItem(`scholaris-tour-done-${user.id}`) === '1';
    } catch {
      alreadyHandled = false;
    }
    if (!alreadyHandled) {
      const timer = window.setTimeout(() => {
        setTourMode((curr) => (curr === 'closed' ? 'prompt' : curr));
      }, 450);
      return () => window.clearTimeout(timer);
    }
  }, [view, user?.id]);

  function handleSkipOrFinishTour() {
    if (user) {
      try {
        window.localStorage.setItem(`scholaris-tour-done-${user.id}`, '1');
      } catch {
        // ignore storage errors
      }
    }
    setTourMode('closed');
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const navItems = user?.role === 'developer' ? DEVELOPER_NAV_ITEMS : NAV_ITEMS;
  const activeNavLabel = navItems.find((n) => n.id === activeNav)?.label ?? 'Dashboard';

  return (
    <MotionConfig reducedMotion="user">
      <VoiceActionProvider
        onNavigate={(tab) => setActiveNav(tab)}
        onActionCompleted={(tab) => {
          setTabRefreshKey((key) => key + 1);
          if (tab === 'settings') {
            void fetchSessionProfile()
              .then(() => setActiveNav('settings'))
              .catch((error: unknown) => console.error('Failed to refresh profile after voice update:', error));
          }
        }}
        isDeveloper={user?.role === 'developer'}
      >
      {checkingSession ? (
        <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#0B1120]">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, ease: EASE_SETTLE }}
            className="flex flex-col items-center gap-3 text-center"
          >
            <span className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              <img src="/scholaris-logo.png" alt="" className="h-7 w-7 rounded object-contain" />
              Scholaris
            </span>
            <div className="h-1 w-32 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#1E293B]">
              <motion.div
                animate={{ x: ['-100%', '100%'] }}
                transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                className="h-full w-1/2 rounded-full bg-[#2563EB]"
              />
            </div>
            <span className="text-xs text-[#475569] dark:text-[#94A3B8]">Preparing academic workspace</span>
          </motion.div>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {view === 'landing' && !user ? (
            <motion.div
              key="view-landing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: EASE_SETTLE }}
            >
              <LandingPage
                onGetStarted={() => setView('auth')}
                onDemoLogin={handleDemoLogin}
                demoLoginEnabled={demoLoginEnabled}
                isDark={isDark}
                onToggleTheme={handleToggleTheme}
              />
            </motion.div>
          ) : view === 'auth' || !user ? (
            <motion.div
              key="view-auth"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EASE_SETTLE }}
            >
              <AuthView
                onBack={() => setView('landing')}
                demoLoginEnabled={demoLoginEnabled}
                onAuthenticated={async () => {
                  await fetchSessionProfile();
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="view-app"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: EASE_SETTLE }}
              className="min-h-screen bg-[#F8FAFC] text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F8FAFC] flex"
            >
              {/* Desktop Sidebar */}
              <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#E2E8F0] bg-white dark:bg-[#111827] dark:border-[#1E293B]">
                <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between">
                  <span className="flex items-center gap-2 font-display text-lg font-bold tracking-tight">
                    <img src="/scholaris-logo.png" alt="" className="h-7 w-7 rounded-md object-contain" />
                    Scholaris
                  </span>
                  <span className="font-mono text-[11px] font-medium text-[#2563EB] uppercase">{user.role}</span>
                </div>

                <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.id;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        whileHover={active ? undefined : { x: 2 }}
                        whileTap={{ scale: 0.99 }}
                        transition={{ duration: 0.14, ease: EASE_SETTLE }}
                        onClick={() => setActiveNav(item.id)}
                        className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'text-white'
                            : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#0B1120] dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="sidebar-active-pill"
                            transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                            className="absolute inset-0 rounded-lg bg-[#2563EB]"
                          />
                        )}
                        <Icon className="relative z-10 h-4 w-4 shrink-0" />
                        <span className="relative z-10 truncate">{item.label}</span>
                      </motion.button>
                    );
                  })}
                </nav>

                <div className="p-4 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2.5">
                  <div className="text-xs pb-0.5">
                    <p className="font-semibold truncate">{user.fullName}</p>
                    <p className="text-[#475569] dark:text-[#94A3B8] truncate">{user.email}</p>
                  </div>
                  {user.role !== 'developer' && <button
                    type="button"
                    onClick={() => setTourMode('tour')}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-[#2563EB]/30 bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors dark:border-[#2563EB]/40 dark:bg-[#1E3A8A]/25 dark:text-[#93C5FD]"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    AI Go-Through
                  </button>}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:bg-[#0B1120] dark:hover:text-white"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </motion.button>
                </div>
              </aside>

              {/* Mobile Navigation Drawer */}
              <AnimatePresence>
                {mobileMenuOpen && (
                  <div className="fixed inset-0 z-50 lg:hidden flex">
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
                      onClick={() => setMobileMenuOpen(false)}
                    />
                    <motion.aside
                      initial={{ x: '-100%' }}
                      animate={{ x: 0 }}
                      exit={{ x: '-100%' }}
                      transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                      className="relative w-64 max-w-[80vw] bg-white dark:bg-[#111827] flex flex-col h-full border-r border-[#E2E8F0] dark:border-[#1E293B]"
                    >
                      <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between">
                        <span className="flex items-center gap-2 font-display text-lg font-bold">
                          <img src="/scholaris-logo.png" alt="" className="h-6 w-6 rounded object-contain" />
                          Scholaris
                        </span>
                        <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation">
                          <X className="h-5 w-5" />
                        </button>
                      </div>
                      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                        {navItems.map((item) => {
                          const Icon = item.icon;
                          const active = activeNav === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setActiveNav(item.id);
                                setMobileMenuOpen(false);
                              }}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[#2563EB] text-white'
                                  : 'text-[#475569] hover:bg-[#F8FAFC] dark:text-[#94A3B8] dark:hover:bg-[#0B1120]'
                              }`}
                            >
                              <Icon className="h-4 w-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </nav>
                      <div className="p-4 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2">
                        {user.role !== 'developer' && <button
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            setTourMode('tour');
                          }}
                          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-[#2563EB]/30 bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#2563EB]/40 dark:bg-[#1E3A8A]/25 dark:text-[#93C5FD]"
                        >
                          <Compass className="h-3.5 w-3.5" />
                          AI Go-Through
                        </button>}
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#1E293B]"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Sign Out
                        </button>
                      </div>
                    </motion.aside>
                  </div>
                )}
              </AnimatePresence>

              {/* Main Content Area */}
              <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
                <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm dark:bg-[#111827]/95 dark:border-[#1E293B]">
                  <div className="px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileMenuOpen(true)}
                        className="lg:hidden p-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B]"
                        aria-label="Open menu"
                      >
                        <Menu className="h-4 w-4" />
                      </button>
                      <div className="text-xs text-[#475569] dark:text-[#94A3B8] truncate flex items-center">
                        <span>Workspace</span>
                        <span className="mx-1.5">/</span>
                        <AnimatePresence mode="wait">
                          <motion.span
                            key={activeNavLabel}
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_SETTLE }}
                            className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]"
                          >
                            {activeNavLabel}
                          </motion.span>
                        </AnimatePresence>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {user.role !== 'developer' && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setReportDialogOpen(true)}
                          aria-label="Report an issue to the developer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:border-[#2563EB]/50 transition-colors dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white whitespace-nowrap shrink-0"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Report issue</span>
                          <span className="sm:hidden">Report</span>
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setActiveNav(user.role === 'developer' ? 'developer-reports' : 'settings')}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:border-[#2563EB]/50 transition-colors dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white whitespace-nowrap shrink-0 tabular-nums"
                      >
                        {user.role === 'developer' ? 'User Reports' : `Alerts (${unreadCount})`}
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        onClick={handleToggleTheme}
                        aria-label="Toggle theme"
                        className="p-2 rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:border-[#2563EB]/50 transition-colors dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white"
                      >
                        <AnimatePresence mode="wait">
                          <motion.span
                            key={isDark ? 'sun' : 'moon'}
                            initial={{ opacity: 0, rotate: -35, scale: 0.8 }}
                            animate={{ opacity: 1, rotate: 0, scale: 1 }}
                            exit={{ opacity: 0, rotate: 35, scale: 0.8 }}
                            transition={{ duration: 0.16, ease: EASE_SETTLE }}
                            className="block"
                          >
                            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                          </motion.span>
                        </AnimatePresence>
                      </motion.button>
                    </div>
                  </div>
                </header>

                <main className="flex-1 p-4 sm:p-8 pb-24 max-w-7xl w-full mx-auto">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={`${activeNav}-${tabRefreshKey}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: EASE_SETTLE }}
                    >
                      {user.role === 'developer' && (
                        <DeveloperConsoleModule
                          page={activeNav === 'developer-reports' ? 'reports' : 'dashboard'}
                          onNavigate={(page) => setActiveNav(page === 'reports' ? 'developer-reports' : 'developer-dashboard')}
                          onDemoLoginSettingChange={setDemoLoginEnabled}
                        />
                      )}
                      {user.role !== 'developer' && user.universityId === null && ['dashboard', 'students', 'quizzes', 'performance'].includes(activeNav) ? (
                        <UniversityJoinView
                          user={user}
                          onJoined={fetchSessionProfile}
                          onLogout={handleLogout}
                          onSkip={() => setActiveNav('admission')}
                        />
                      ) : user.role !== 'developer' ? (
                        <>
                          {activeNav === 'dashboard' && <DashboardHome user={user} onNavigate={setActiveNav} />}
                          {activeNav === 'admission' && <AdmissionAssistantModule />}
                          {activeNav === 'students' && <StudentManagementModule user={user} />}
                          {activeNav === 'quizzes' && <QuizzesModule user={user} />}
                          {activeNav === 'practice' && <PracticeTestModule />}
                          {activeNav === 'performance' && <PerformancePredictionModule user={user} />}
                          {activeNav === 'resume' && <ResumeAnalyzerModule />}
                          {activeNav === 'career' && <CareerRecommendationsModule user={user} />}
                          {activeNav === 'learning' && <LearningPathModule user={user} />}
                          {activeNav === 'interview' && <InterviewPrepModule />}
                          {activeNav === 'settings' && (
                            <ProfileSettingsModule
                              user={user}
                              profile={profile}
                              notifications={notifications}
                              isDark={isDark}
                              onToggleTheme={handleToggleTheme}
                              onRefresh={fetchSessionProfile}
                            />
                          )}
                        </>
                      ) : null}
                    </motion.div>
                  </AnimatePresence>
                </main>
              </div>

              <VoiceAssistantBot
                activeNav={activeNav}
                user={user}
                onSwitchTab={(tab) => setActiveNav(user.role === 'developer'
                  ? tab === 'settings' ? 'developer-reports' : 'developer-dashboard'
                  : tab)}
              />

              {user.role !== 'developer' && reportDialogOpen && (
                <ReportIssueModal onClose={() => setReportDialogOpen(false)} />
              )}

              {user.role !== 'developer' && (
                <GuidedWalkthroughModal
                  mode={tourMode}
                  user={user}
                  onStartTour={() => setTourMode('tour')}
                  onSkipOrFinish={handleSkipOrFinishTour}
                  onSwitchTab={(tab) => setActiveNav(tab)}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}
      </VoiceActionProvider>
    </MotionConfig>
  );
}
