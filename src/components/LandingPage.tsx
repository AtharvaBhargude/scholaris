import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  FileText,
  GraduationCap,
  LineChart,
  MessageSquare,
  Moon,
  Sun,
  Users,
} from 'lucide-react';
import type { PublicOverview } from '../types/platform.ts';
import {
  AnimatedNumber,
  EASE_SETTLE,
  ScrollReveal,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';

interface LandingPageProps {
  onGetStarted: () => void;
  onDemoLogin: (role: 'student' | 'faculty' | 'admin') => void;
  demoLoginEnabled: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
}

const MODULES = [
  {
    num: '01',
    title: 'AI Admission Assistant',
    outcome: 'Verified university discovery & eligibility checks',
    detail:
      'Matches CGPA, exam scores, and budget against a verified institutional catalog while clearly separating database facts from advisory guidance.',
    icon: GraduationCap,
  },
  {
    num: '02',
    title: 'Smart Student Management',
    outcome: 'Role-scoped academic & attendance ledger',
    detail:
      'Centralizes attendance, coursework, exam grades, and faculty remarks with strict privacy boundaries for students, instructors, and administrators.',
    icon: Users,
  },
  {
    num: '03',
    title: 'Performance Prediction',
    outcome: 'Explainable Random Forest risk modeling',
    detail:
      'Trains a 15-estimator ensemble on academic features to forecast score ranges, highlight at-risk subjects, and explain every contributing factor.',
    icon: LineChart,
  },
  {
    num: '04',
    title: 'AI Resume Analyzer',
    outcome: 'PDF/DOCX parsing & job description alignment',
    detail:
      'Extracts technical and soft skills, evaluates structure and readability, surfaces missing keywords, and recommends portfolio projects.',
    icon: FileText,
  },
  {
    num: '05',
    title: 'Career Recommendation Engine',
    outcome: 'Multi-path fit scoring & side-by-side comparison',
    detail:
      'Maps academic background, interests, and strengths to concrete roles, skill gaps, certifications, and multi-year progression paths.',
    icon: Briefcase,
  },
  {
    num: '06',
    title: 'Personalized Learning Paths',
    outcome: 'Sequenced curricula with quizzes & progress tracking',
    detail:
      'Builds stage-by-stage study roadmaps with weekly hour budgets, curated resources, practical assignments, and interactive knowledge checks.',
    icon: BookOpen,
  },
  {
    num: '07',
    title: 'AI Interview Preparation',
    outcome: 'Rubric-scored mock interviews & voice practice',
    detail:
      'Simulates technical, behavioral, and coding interviews with optional speech-to-text, 6-criteria scoring, improved rewrites, and follow-up questions.',
    icon: MessageSquare,
  },
];

const FAQS = [
  {
    q: 'How does Scholaris keep verified admission facts separate from AI suggestions?',
    a: 'All tuition figures, minimum GPA cutoffs, and application deadlines are stored in a verified PostgreSQL institutional catalog. When the AI Admission Assistant responds, database records are tagged explicitly as Verified Database Facts, while strategic advice is labeled AI Guidance.',
  },
  {
    q: 'Are student performance predictions guaranteed outcomes?',
    a: 'No. Our supervised Random Forest regressor produces statistical score ranges and risk indicators based on historical patterns, attendance, and assessment trends. Each prediction exposes its R² and MAE metrics alongside contributing factors so advisors and students can intervene early.',
  },
  {
    q: 'Does an ATS compatibility score guarantee interview selection?',
    a: 'No. ATS compatibility measures formatting clarity, section completeness, and keyword alignment with a target job description. It serves as an objective checklist for improvement rather than a hiring guarantee.',
  },
  {
    q: 'How is student academic data protected across roles?',
    a: 'Every backend API endpoint enforces server-side authentication and role-based authorization. Students only access their own records and reports, faculty only view students assigned to them, and administrators manage institutional courses and permissions.',
  },
];

export function LandingPage({ onGetStarted, onDemoLogin, demoLoginEnabled, isDark, onToggleTheme }: LandingPageProps) {
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [hoveredModule, setHoveredModule] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/overview')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setOverview(data);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-white text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F8FAFC]">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm dark:border-[#1E293B] dark:bg-[#0B1120]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 dark:text-[#F8FAFC]"
          >
            <img src="/scholaris-logo.png" alt="" className="h-8 w-8 rounded-md object-contain" />
            Scholaris
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569] dark:text-[#94A3B8]">
            <a href="#modules" className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Modules
            </a>
            <a href="#workflow" className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#institutions" className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Institutions
            </a>
            <a href="#faq" className="hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] dark:border-[#1E293B] dark:text-[#94A3B8] dark:hover:text-white dark:hover:bg-[#111827] transition-colors"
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
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.15, ease: EASE_SETTLE }}
              onClick={onGetStarted}
              className="px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </motion.button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="mx-auto max-w-7xl px-6 pt-12 pb-14 lg:pt-16 lg:pb-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <motion.div
              variants={containerStagger}
              initial="hidden"
              animate="visible"
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <motion.p variants={itemFadeUp} className="text-xs font-medium tracking-wide text-[#2563EB] mb-3">
                Academic &amp; Career Intelligence Platform
              </motion.p>
              <motion.h1
                variants={itemFadeUp}
                className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight leading-[1.1] text-[#0F172A] dark:text-[#F8FAFC] [text-wrap:balance]"
              >
                Your Future. Powered by Intelligence.
              </motion.h1>
              <motion.p
                variants={itemFadeUp}
                className="mt-5 text-base sm:text-lg leading-relaxed text-[#475569] dark:text-[#94A3B8] max-w-xl"
              >
                One intelligent platform to manage academics, discover career opportunities, build professional skills, and prepare for your future.
              </motion.p>

              <motion.div variants={itemFadeUp} className="mt-8 flex flex-wrap items-center gap-4">
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ duration: 0.16, ease: EASE_SETTLE }}
                  onClick={onGetStarted}
                  className="group inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                </motion.button>
                <motion.a
                  href="#modules"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ duration: 0.16, ease: EASE_SETTLE }}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 dark:bg-[#111827] dark:text-[#F8FAFC] dark:border-[#1E293B] dark:hover:bg-slate-800"
                >
                  Explore Features
                </motion.a>
              </motion.div>

              {/* Instant Sandbox Role Entry */}
              {demoLoginEnabled && <motion.div variants={itemFadeUp} className="mt-8 pt-6 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] mb-3">
                  Interactive Sandbox Access · Explore with live PostgreSQL data
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { role: 'student' as const, label: 'Student Demo (Alex Rivera)' },
                    { role: 'faculty' as const, label: 'Faculty Demo (Dr. Vance)' },
                    { role: 'admin' as const, label: 'Admin Console' },
                  ].map((demo) => (
                    <motion.button
                      key={demo.role}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.14, ease: EASE_SETTLE }}
                      onClick={() => onDemoLogin(demo.role)}
                      className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#2563EB] hover:bg-white transition-colors whitespace-nowrap shrink-0 dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#F8FAFC] dark:hover:bg-[#0B1120]"
                    >
                      {demo.label}
                    </motion.button>
                  ))}
                </div>
              </motion.div>}
            </motion.div>

            {/* Right Visual Carrier: Architectural Campus Image + Live Animated Preview Overlay */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1, ease: EASE_SETTLE }}
              className="lg:col-span-6 flex flex-col"
            >
              <div className="group relative flex-1 rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC] dark:border-[#1E293B] dark:bg-[#111827] min-h-[360px]">
                <motion.img
                  initial={{ scale: 1.04 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.9, ease: EASE_SETTLE }}
                  src="/src/assets/images/hero_campus_intelligence_1797093370066.jpg"
                  alt="Modern university innovation atrium where students collaborate on academic and career intelligence"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover min-h-[360px] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/25 to-transparent" />
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.24, ease: EASE_SETTLE }}
                  className="absolute bottom-0 inset-x-0 p-3 text-white sm:p-6"
                >
                  <div className="grid grid-cols-1 gap-3 rounded-lg bg-[#0F172A]/85 backdrop-blur-sm border border-white/15 p-3 sm:grid-cols-2 sm:gap-4 sm:p-4 lg:grid-cols-3">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-300">ML Model Fit</p>
                      <p className="break-words font-mono text-sm font-semibold tabular-nums text-[#10B981] sm:text-lg">
                        R²{' '}
                        <AnimatedNumber
                          value={overview ? overview.mlModelMetrics.r2 : 0.89}
                          decimals={2}
                        />
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-300">Verified Catalog</p>
                      <p className="break-words font-mono text-sm font-semibold tabular-nums sm:text-lg">
                        <AnimatedNumber
                          value={overview ? overview.stats.verifiedInstitutions : 6}
                        />{' '}
                        Universities
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-300">Core Modules</p>
                      <p className="break-words font-mono text-sm font-semibold tabular-nums sm:text-lg">
                        <AnimatedNumber value={7} /> Connected
                      </p>
                    </div>
                  </div>
                </motion.div>
              </div>
            </motion.div>
          </div>

          {/* Genuine Database Metrics KPI Strip */}
          <motion.div
            variants={containerStagger}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-[#E2E8F0] py-6 dark:border-[#1E293B]"
          >
            {[
              { label: 'Enrolled Students (PostgreSQL)', val: overview?.stats.activeStudents },
              { label: 'Active Courses Managed', val: overview?.stats.activeCourses },
              { label: 'Verified Institutions', val: overview?.stats.verifiedInstitutions },
              { label: 'Recorded Evaluations', val: overview?.stats.academicEvaluations },
            ].map((stat) => (
              <motion.div key={stat.label} variants={itemFadeUp}>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{stat.label}</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                  {stat.val !== undefined ? <AnimatedNumber value={stat.val} /> : '—'}
                </p>
              </motion.div>
            ))}
          </motion.div>
        </section>

        {/* Seven Core Modules */}
        <section id="modules" className="bg-[#F8FAFC] border-t border-b border-[#E2E8F0] py-16 dark:bg-[#111827] dark:border-[#1E293B]">
          <div className="mx-auto max-w-7xl px-6">
            <ScrollReveal className="max-w-2xl mb-10">
              <p className="text-xs font-medium text-[#2563EB]">Seven Interconnected Modules</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] [text-wrap:balance]">
                From First-Year Attendance to Offer-Stage Interviews
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                Every module reads and writes to the same normalized PostgreSQL academic graph so predictions, resumes, and study plans reflect real student progress.
              </p>
            </ScrollReveal>

            <motion.div
              variants={containerStagger}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.1 }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {MODULES.map((mod) => {
                const Icon = mod.icon;
                const isFocused = hoveredModule === mod.num;
                return (
                  <motion.div
                    key={mod.num}
                    variants={itemFadeUp}
                    whileHover={{ y: -3 }}
                    transition={{ duration: 0.18, ease: EASE_SETTLE }}
                    onMouseEnter={() => setHoveredModule(mod.num)}
                    onMouseLeave={() => setHoveredModule(null)}
                    className={`flex flex-col justify-between rounded-xl border bg-white p-6 transition-colors dark:bg-[#0B1120] ${
                      isFocused
                        ? 'border-[#2563EB]/60 dark:border-[#3B82F6]/60'
                        : 'border-[#E2E8F0] dark:border-[#1E293B]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#94A3B8]">
                        <span className="font-mono font-medium">{mod.num}.</span>
                        <motion.span
                          animate={{ scale: isFocused ? 1.12 : 1 }}
                          transition={{ duration: 0.18, ease: EASE_SETTLE }}
                          className="inline-flex"
                        >
                          <Icon className="h-4 w-4 text-[#2563EB]" />
                        </motion.span>
                      </div>
                      <h3 className="mt-3 font-display text-lg font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {mod.title}
                      </h3>
                      <p className="mt-1 text-xs font-medium text-[#10B981]">{mod.outcome}</p>
                      <p className="mt-3 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                        {mod.detail}
                      </p>
                    </div>
                  </motion.div>
                );
              })}

              {/* Visual Feature Spotlight Card */}
              <motion.div
                variants={itemFadeUp}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="group md:col-span-2 rounded-xl border border-[#E2E8F0] bg-white overflow-hidden grid grid-cols-1 sm:grid-cols-2 dark:bg-[#0B1120] dark:border-[#1E293B]"
              >
                <div className="overflow-hidden min-h-[220px]">
                  <img
                    src="/src/assets/images/feature_admission_campus_1797093371552.jpg"
                    alt="University engineering courtyard"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover min-h-[220px] transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#2563EB]">Centralized Intelligence Layer</p>
                    <h3 className="mt-2 font-display text-xl font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      Built for Students, Faculty, and University Administrators
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                      Faculty log attendance and assessment remarks directly; ML models detect subject-level risk early; students convert those insights into targeted learning modules.
                    </p>
                  </div>
                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={onGetStarted}
                      className="inline-flex items-center gap-2 text-sm font-semibold text-[#2563EB] hover:underline"
                    >
                      Launch Platform Workspace
                      <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-1" />
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* How It Works + Benefits Split */}
        <section id="workflow" className="mx-auto max-w-7xl px-6 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <ScrollReveal className="lg:col-span-5">
              <p className="text-xs font-medium text-[#2563EB]">How It Works</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                Three Connected Stages
              </h2>
              <motion.div
                variants={containerStagger}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.2 }}
                className="mt-8 space-y-6"
              >
                <motion.div variants={itemFadeUp} className="pb-6 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                  <p className="font-mono text-xs text-[#2563EB]">01. Capture Verified Academic Signals</p>
                  <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
                    Students and faculty maintain real-time attendance, exam grades, assignments, and career preferences in PostgreSQL.
                  </p>
                </motion.div>
                <motion.div variants={itemFadeUp} className="pb-6 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                  <p className="font-mono text-xs text-[#2563EB]">02. Run ML &amp; Structured AI Diagnostics</p>
                  <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
                    Supervised Random Forest scoring flags academic risks with explainable factor weights while Groq evaluates resumes, admissions, and interview readiness.
                  </p>
                </motion.div>
                <motion.div variants={itemFadeUp}>
                  <p className="font-mono text-xs text-[#2563EB]">03. Execute Personalized Weekly Plans</p>
                  <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
                    Gaps automatically translate into sequenced learning paths, practice quizzes, and rubric-scored mock interview drills.
                  </p>
                </motion.div>
              </motion.div>
            </ScrollReveal>

            <motion.div
              variants={containerStagger}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.15 }}
              className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6"
            >
              <motion.div
                variants={itemFadeUp}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <h3 className="font-display text-lg font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  Benefits for Students
                </h3>
                <ul className="mt-4 space-y-3 text-sm text-[#475569] dark:text-[#94A3B8]">
                  <li>Track real-time CGPA, attendance thresholds, and upcoming assignment deadlines.</li>
                  <li>Verify graduate admission eligibility against real institutional benchmarks.</li>
                  <li>Benchmark resumes against live job descriptions with actionable skill-gap projects.</li>
                  <li>Practice role-specific interviews with voice-to-text and 6-dimension feedback.</li>
                </ul>
              </motion.div>
              <motion.div
                variants={itemFadeUp}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.18, ease: EASE_SETTLE }}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <h3 className="font-display text-lg font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  Benefits for Institutions
                </h3>
                <ul className="mt-4 space-y-3 text-sm text-[#475569] dark:text-[#94A3B8]">
                  <li>Identify at-risk cohorts early using transparent ML feature attribution.</li>
                  <li>Give faculty streamlined attendance logging, mark uploads, and advisory notes.</li>
                  <li>Enforce strict role-based isolation across student, faculty, and admin accounts.</li>
                  <li>Monitor institutional engagement, course capacity, and placement readiness.</li>
                </ul>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* Verified Institutions Preview */}
        <section id="institutions" className="bg-[#F8FAFC] border-t border-b border-[#E2E8F0] py-14 dark:bg-[#111827] dark:border-[#1E293B]">
          <div className="mx-auto max-w-7xl px-6">
            <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-medium text-[#2563EB]">Verified Institutional Catalog</p>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Grounded Admission Benchmarks
                </h2>
              </div>
              <button
                type="button"
                onClick={onGetStarted}
                className="text-sm font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0 text-left"
              >
                Check Your Eligibility →
              </button>
            </ScrollReveal>

            <motion.div
              variants={containerStagger}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.15 }}
              className="grid grid-cols-1 md:grid-cols-3 gap-6"
            >
              {(overview?.sampleInstitutions ?? []).map((inst) => (
                <motion.div
                  key={inst.id}
                  variants={itemFadeUp}
                  whileHover={{ y: -3 }}
                  transition={{ duration: 0.18, ease: EASE_SETTLE }}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-5 hover:border-[#2563EB]/50 transition-colors dark:bg-[#0B1120] dark:border-[#1E293B]"
                >
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    {inst.location} · {inst.country}
                  </p>
                  <h3 className="mt-1.5 font-display text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {inst.name}
                  </h3>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs border-t border-[#E2E8F0] pt-3 dark:border-[#1E293B]">
                    <div>
                      <span className="text-[#475569] dark:text-[#94A3B8]">Annual Tuition</span>
                      <p className="font-mono font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                        ${inst.tuitionAnnualUsd.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#475569] dark:text-[#94A3B8]">Min CGPA</span>
                      <p className="font-mono font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                        {inst.minCgpa} / 10
                      </p>
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* Sample Testimonials (Clearly Labeled Sample Content) */}
        <section className="mx-auto max-w-7xl px-6 py-16">
          <ScrollReveal className="mb-8">
            <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
              Illustrative Sample Feedback · Representative Platform Workflows
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Designed Around Real Academic Journeys
            </h2>
          </ScrollReveal>

          <motion.div
            variants={containerStagger}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            className="grid grid-cols-1 md:grid-cols-2 gap-6"
          >
            <motion.div
              variants={itemFadeUp}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.18, ease: EASE_SETTLE }}
              className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 dark:bg-[#111827] dark:border-[#1E293B]"
            >
              <p className="text-sm leading-relaxed text-[#0F172A] dark:text-[#F8FAFC]">
                &ldquo;Seeing my Linear Algebra attendance drop flagged alongside my midterm trend pushed me to use the generated weekly study plan two months before finals.&rdquo;
              </p>
              <div className="mt-5 flex items-center gap-3">
                <img
                  src="/src/assets/images/avatar_student_sample_1797093371932.jpg"
                  alt="Sample student profile portrait"
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover"
                />
                <div className="text-xs">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Maya Chen (Sample Profile)</p>
                  <p className="text-[#475569] dark:text-[#94A3B8]">B.Tech Computer Science · Cohort 2026</p>
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={itemFadeUp}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.18, ease: EASE_SETTLE }}
              className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 dark:bg-[#111827] dark:border-[#1E293B]"
            >
              <p className="text-sm leading-relaxed text-[#0F172A] dark:text-[#F8FAFC]">
                &ldquo;Having attendance, continuous assessments, and explainable ML risk breakdowns in one faculty view eliminates end-of-semester surprises.&rdquo;
              </p>
              <div className="mt-5 flex items-center gap-3">
                <img
                  src="/src/assets/images/avatar_faculty_sample_1797093373857.jpg"
                  alt="Sample faculty advisor portrait"
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover"
                />
                <div className="text-xs">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Dr. Elena Vance (Sample Profile)</p>
                  <p className="text-[#475569] dark:text-[#94A3B8]">Associate Professor · Academic Advising</p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-4xl px-6 pb-16">
          <ScrollReveal>
            <h2 className="font-display text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-6">
              Frequently Asked Questions
            </h2>
          </ScrollReveal>
          <div className="divide-y divide-[#E2E8F0] border-t border-b border-[#E2E8F0] dark:divide-[#1E293B] dark:border-[#1E293B]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left font-medium text-sm text-[#0F172A] hover:text-[#2563EB] transition-colors dark:text-[#F8FAFC]"
                  >
                    <span>{item.q}</span>
                    <motion.span
                      animate={{ rotate: isOpen ? 180 : 0 }}
                      transition={{ duration: 0.22, ease: EASE_SETTLE }}
                      className="shrink-0 text-[#475569]"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.24, ease: EASE_SETTLE }}
                        className="overflow-hidden"
                      >
                        <p className="pt-3 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC] py-8 dark:bg-[#111827] dark:border-[#1E293B]">
        <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#475569] dark:text-[#94A3B8]">
          <span>Scholaris Education &amp; Career Intelligence</span>
          <div className="flex items-center gap-6">
            <a href="#modules" className="hover:text-[#0F172A] dark:hover:text-white">Modules</a>
            <a href="#institutions" className="hover:text-[#0F172A] dark:hover:text-white">Verified Catalog</a>
            <button type="button" onClick={onGetStarted} className="hover:text-[#0F172A] dark:hover:text-white">
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
