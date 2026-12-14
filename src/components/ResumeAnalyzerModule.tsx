import { useEffect, useState, type DragEvent, type FormEvent } from 'react';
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
import { AlertCircle, CheckCircle2, FileText, Info, Upload, X } from 'lucide-react';
import { authFetch, getActiveBearerToken } from '../lib/firebase.ts';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  EASE_SETTLE,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';

interface ResumeReport {
  id: number;
  fileName?: string;
  targetRole?: string;
  atsCompatibilityScore: number;
  jobMatchScore: number;
  readabilityScore: number;
  structureScore: number;
  technicalSkills: string[];
  softSkills: string[];
  missingSkills: string[];
  missingSections: string[];
  grammarIssues: string[];
  recommendations: string[];
  recommendedProjects: Array<{ title: string; description: string }>;
  suggestedCertifications: string[];
  summary: string;
  createdAt: string;
}

export function ResumeAnalyzerModule() {
  const [targetRole, setTargetRole] = useState('Machine Learning Engineer');
  const [jobDescription, setJobDescription] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reports, setReports] = useState<ResumeReport[]>([]);
  const [activeReport, setActiveReport] = useState<ResumeReport | null>(null);

  async function loadReports() {
    try {
      const res = await authFetch('/api/ai/resume/reports');
      const data = await res.json();
      if (res.ok) {
        setReports(data.reports || []);
        if (!activeReport && data.reports?.length > 0) {
          setActiveReport(data.reports[0]);
        }
      }
    } catch {
      // handled cleanly
    }
  }

  useEffect(() => {
    loadReports();
  }, []);

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  }

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setAnalyzing(true);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Sign in required.');

      const formData = new FormData();
      formData.append('targetRole', targetRole);
      formData.append('jobDescription', jobDescription);
      if (file) {
        formData.append('file', file);
      } else {
        formData.append('resumeText', resumeText);
      }

      const res = await fetch('/api/ai/resume/analyze', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Resume analysis failed.');

      setActiveReport({ ...data.report, fileName: data.resume?.fileName, targetRole });
      await loadReports();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to analyze resume.');
    } finally {
      setAnalyzing(false);
    }
  }

  const scoreChartData = activeReport
    ? [
        { metric: 'ATS Fit', score: activeReport.atsCompatibilityScore },
        { metric: 'Job Match', score: activeReport.jobMatchScore },
        { metric: 'Readability', score: activeReport.readabilityScore },
        { metric: 'Structure', score: activeReport.structureScore },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <p className="text-xs font-medium text-[#2563EB]">Module 04 · Document Parsing &amp; ATS Diagnostics</p>
        <h1 className="mt-1 font-display text-2xl font-bold">AI Resume Analyzer</h1>
        <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
          Upload PDF or DOCX resumes to evaluate structure, keyword alignment, missing skills, and project recommendations.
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
        {/* Upload & Input Form */}
        <form
          onSubmit={handleAnalyze}
          className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 self-start dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <h2 className="font-display text-base font-semibold">Upload or Paste Resume</h2>

          <div>
            <label className="block text-xs font-medium mb-1">Target Job Role</label>
            <input
              type="text"
              required
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g., Machine Learning Engineer"
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium">Resume File (PDF, DOCX, or TXT)</label>
              {file && (
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569] hover:text-red-600"
                >
                  <X className="h-3 w-3" />
                  Clear file
                </button>
              )}
            </div>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-lg border border-dashed p-4 cursor-pointer transition-colors ${
                isDragging
                  ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/20'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B]'
              }`}
            >
              <Upload className={`h-5 w-5 text-[#2563EB] mb-1.5 transition-transform ${isDragging ? '-translate-y-0.5 scale-110' : ''}`} />
              <span className="text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] text-center">
                {file ? file.name : 'Drop or choose PDF, DOCX, or TXT file (max 5 MB)'}
              </span>
              <input
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
          </div>

          {!file && (
            <div>
              <label className="block text-xs font-medium mb-1">Or Paste Resume Content</label>
              <textarea
                rows={5}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Paste education, technical skills, projects, and work experience..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Target Job Description (Optional)</label>
            <textarea
              rows={3}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste requirements from a job posting for precise keyword matching..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>

          <motion.button
            type="submit"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_SETTLE }}
            disabled={analyzing}
            className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50"
          >
            {analyzing ? 'Analyzing Resume Structure...' : 'Analyze Resume'}
          </motion.button>

          {reports.length > 0 && (
            <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B]">
              <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] mb-2">Previous Analyses</p>
              <div className="space-y-1.5">
                {reports.slice(0, 4).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveReport(r)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between border transition-colors ${
                      activeReport?.id === r.id
                        ? 'border-[#2563EB] bg-[#F8FAFC] dark:bg-[#0B1120]'
                        : 'border-[#E2E8F0] hover:border-[#2563EB]/50 dark:border-[#1E293B]'
                    }`}
                  >
                    <span className="truncate font-medium">{r.targetRole || r.fileName || 'Resume Report'}</span>
                    <span className="font-mono font-semibold text-[#2563EB] shrink-0 ml-2 tabular-nums">
                      {r.jobMatchScore}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        {/* Visual Report */}
        <div className="lg:col-span-7 space-y-6">
          <AnimatePresence mode="wait">
            {!activeReport ? (
              <motion.div
                key="empty-resume"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-12 text-center dark:bg-[#111827] dark:border-[#1E293B]"
              >
                <FileText className="h-9 w-9 text-[#2563EB] mx-auto mb-3" />
                <h2 className="font-display text-lg font-semibold">Ready to Evaluate Your Resume</h2>
                <p className="mt-1.5 text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                  Upload a PDF or DOCX resume to receive categorized scores, missing role skills, and concrete rewrite recommendations.
                </p>
              </motion.div>
            ) : (
              <motion.div
                key={`report-${activeReport.id}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: EASE_SETTLE }}
                className="space-y-6"
              >
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="font-display text-lg font-semibold">Diagnostic Report</h2>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                        {activeReport.fileName || 'Submitted Text'} · Target: {activeReport.targetRole || 'Role'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                      <Info className="h-3.5 w-3.5" />
                      ATS scores estimate alignment and never guarantee selection
                    </span>
                  </div>

                  <motion.div
                    variants={containerStagger}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5"
                  >
                    {scoreChartData.map((s, idx) => (
                      <motion.div
                        key={s.metric}
                        variants={itemFadeUp}
                        className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2 dark:bg-[#0B1120] dark:border-[#1E293B]"
                      >
                        <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{s.metric}</p>
                        <p className="font-mono text-xl font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                          <AnimatedNumber value={s.score} suffix="%" />
                        </p>
                        <AnimatedProgressBar
                          percent={s.score}
                          colorClass={s.score >= 75 ? 'bg-[#10B981]' : s.score >= 50 ? 'bg-[#2563EB]' : 'bg-amber-500'}
                          delay={idx * 0.05}
                        />
                      </motion.div>
                    ))}
                  </motion.div>

                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={scoreChartData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis dataKey="metric" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Bar dataKey="score" fill="#2563EB" radius={[4, 4, 0, 0]} barSize={36} animationDuration={650} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <p className="mt-4 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                    {activeReport.summary}
                  </p>
                </div>

                {/* Skills & Gaps */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]">
                    <h3 className="font-display text-sm font-semibold mb-2">Identified Technical &amp; Soft Skills</h3>
                    <p className="text-xs leading-relaxed text-[#0F172A] dark:text-[#F8FAFC]">
                      <span className="font-semibold text-[#10B981]">Technical: </span>
                      {activeReport.technicalSkills.join(' · ') || 'None detected'}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Soft Skills: </span>
                      {activeReport.softSkills.join(' · ') || 'None explicitly stated'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]">
                    <h3 className="font-display text-sm font-semibold mb-2">Missing Skills &amp; Sections</h3>
                    <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">
                      <span className="font-semibold">Missing Role Skills: </span>
                      {activeReport.missingSkills.join(' · ') || 'None'}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Missing Sections: </span>
                      {activeReport.missingSections.join(' · ') || 'All core sections present'}
                    </p>
                  </div>
                </div>

                {/* Actionable Recommendations, Grammar, Projects & Certifications */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5 dark:bg-[#111827] dark:border-[#1E293B]">
                  <div>
                    <h3 className="font-display text-sm font-semibold mb-2">Actionable Improvement Recommendations</h3>
                    <ul className="space-y-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                      {activeReport.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {activeReport.grammarIssues.length > 0 && (
                    <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                      <h3 className="font-display text-sm font-semibold mb-2">Grammar &amp; Readability Notes</h3>
                      <ul className="space-y-1.5 text-xs text-amber-700 dark:text-amber-400">
                        {activeReport.grammarIssues.map((g, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>{g}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <h3 className="font-display text-sm font-semibold mb-2">Recommended Portfolio Projects</h3>
                      <div className="space-y-2">
                        {activeReport.recommendedProjects.map((p) => (
                          <div key={p.title} className="text-xs">
                            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{p.title}</p>
                            <p className="text-[#475569] dark:text-[#94A3B8]">{p.description}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-semibold mb-2">Suggested Certifications</h3>
                      <ul className="space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                        {activeReport.suggestedCertifications.map((c) => (
                          <li key={c}>· {c}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
