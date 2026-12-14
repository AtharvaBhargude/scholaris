import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Briefcase, CheckCircle2, Columns3 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PlatformUser } from '../types/platform.ts';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  EASE_SETTLE,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';

interface CareerPathRec {
  roleTitle: string;
  careerPath: string;
  fitScore: number;
  whyItMatches: string;
  possessedSkills: string[];
  skillsToImprove: string[];
  requiredTechnicalSkills: string[];
  requiredSoftSkills: string[];
  certifications: string[];
  recommendedProjects: string[];
  industryOpportunities: string;
  careerProgression: string[];
  nextSteps: string[];
}

interface CareerRecommendationsModuleProps {
  user: PlatformUser;
}

export function CareerRecommendationsModule({ user }: CareerRecommendationsModuleProps) {
  const [academicBackground, setAcademicBackground] = useState('B.Tech Computer Science & Engineering (CGPA 8.6)');
  const [skillsText, setSkillsText] = useState('Python, PyTorch, SQL, TypeScript, Data Structures');
  const [interestsText, setInterestsText] = useState('Machine Learning Systems, Natural Language Processing, EdTech');
  const [industriesText, setIndustriesText] = useState('AI Software, Enterprise SaaS, Cloud Platforms');
  const [careerGoals, setCareerGoals] = useState('Build production AI systems and progress toward a Staff ML Engineer or Applied AI Lead role');
  const [strengthsText, setStrengthsText] = useState('Quantitative modeling, System architecture, Clear documentation');
  const [workEnvironment, setWorkEnvironment] = useState('Hybrid / Collaborative R&D Team');

  const [recommendations, setRecommendations] = useState<CareerPathRec[]>([]);
  const [compareRoles, setCompareRoles] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch(`/api/ai/career/${user.id}`)
      .then((r) => r.json())
      .then((d) => {
        const latest = d.reports?.[0];
        if (latest?.recommendations) {
          setRecommendations(latest.recommendations);
          setCompareRoles(latest.recommendations.slice(0, 2).map((r: CareerPathRec) => r.roleTitle));
        }
      })
      .catch(() => {});
  }, [user.id]);

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const splitCsv = (v: string) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      const res = await authFetch('/api/ai/career/recommend', {
        method: 'POST',
        body: JSON.stringify({
          academicBackground,
          skills: splitCsv(skillsText),
          interests: splitCsv(interestsText),
          preferredIndustries: splitCsv(industriesText),
          careerGoals,
          strengths: splitCsv(strengthsText),
          workEnvironment,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Career recommendation failed.');
      const recs: CareerPathRec[] = data.report?.recommendations || [];
      setRecommendations(recs);
      setCompareRoles(recs.slice(0, 2).map((r) => r.roleTitle));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate career recommendations.');
    } finally {
      setLoading(false);
    }
  }

  function toggleCompare(roleTitle: string) {
    setCompareRoles((prev) => {
      if (prev.includes(roleTitle)) return prev.filter((r) => r !== roleTitle);
      if (prev.length >= 2) return [prev[1], roleTitle];
      return [...prev, roleTitle];
    });
  }

  const comparedItems = recommendations.filter((r) => compareRoles.includes(r.roleTitle));

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <p className="text-xs font-medium text-[#2563EB]">Module 05 · Personalized Role Matching &amp; Comparison</p>
        <h1 className="mt-1 font-display text-2xl font-bold">AI Career Recommendation Engine</h1>
        <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
          Evaluate suitable career trajectories, skill gaps, certifications, and side-by-side role progression paths.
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
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-4 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 self-start dark:bg-[#111827] dark:border-[#1E293B]"
        >
          <h2 className="font-display text-base font-semibold">Your Career Profile</h2>
          <div>
            <label className="block text-xs font-medium mb-1">Academic Background</label>
            <input
              type="text"
              value={academicBackground}
              onChange={(e) => setAcademicBackground(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Current Skills (comma-separated)</label>
            <input
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Interests</label>
            <input
              type="text"
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Preferred Industries</label>
            <input
              type="text"
              value={industriesText}
              onChange={(e) => setIndustriesText(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Strengths</label>
            <input
              type="text"
              value={strengthsText}
              onChange={(e) => setStrengthsText(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Preferred Work Environment</label>
            <input
              type="text"
              value={workEnvironment}
              onChange={(e) => setWorkEnvironment(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Career Goals</label>
            <textarea
              rows={2}
              value={careerGoals}
              onChange={(e) => setCareerGoals(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
            />
          </div>
          <motion.button
            type="submit"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_SETTLE }}
            disabled={loading}
            className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50"
          >
            {loading ? 'Generating Career Paths...' : 'Generate Career Matches'}
          </motion.button>
        </form>

        <div className="lg:col-span-8 space-y-6">
          {recommendations.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-12 text-center dark:bg-[#111827] dark:border-[#1E293B]">
              <Briefcase className="h-9 w-9 text-[#2563EB] mx-auto mb-3" />
              <h2 className="font-display text-lg font-semibold">Discover Tailored Career Paths</h2>
              <p className="mt-1.5 text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                Submit your academic profile, skills, and career aspirations to generate matched roles and compare paths side by side.
              </p>
            </div>
          ) : (
            <>
              <motion.div
                variants={containerStagger}
                initial="hidden"
                animate="visible"
                className="grid grid-cols-1 gap-4"
              >
                {recommendations.map((rec, idx) => {
                  const isCompared = compareRoles.includes(rec.roleTitle);
                  return (
                    <motion.div
                      key={rec.roleTitle}
                      variants={itemFadeUp}
                      whileHover={{ y: -2 }}
                      transition={{ duration: 0.18, ease: EASE_SETTLE }}
                      className={`rounded-xl border bg-white p-6 transition-colors dark:bg-[#111827] ${
                        isCompared
                          ? 'border-[#2563EB]/60 dark:border-[#3B82F6]/60'
                          : 'border-[#E2E8F0] dark:border-[#1E293B]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex-1 min-w-[200px]">
                          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                            {rec.careerPath} · Fit Score{' '}
                            <span className="font-mono font-semibold text-[#10B981]">
                              <AnimatedNumber value={rec.fitScore} suffix="%" />
                            </span>
                          </p>
                          <h3 className="mt-1 font-display text-lg font-semibold">{rec.roleTitle}</h3>
                          <div className="mt-2 max-w-[220px]">
                            <AnimatedProgressBar
                              percent={rec.fitScore}
                              colorClass="bg-[#10B981]"
                              delay={idx * 0.05}
                            />
                          </div>
                        </div>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => toggleCompare(rec.roleTitle)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                            isCompared
                              ? 'border-[#2563EB] bg-[#2563EB] text-white'
                              : 'border-[#E2E8F0] text-[#0F172A] hover:border-[#2563EB] dark:border-[#1E293B] dark:text-[#F8FAFC]'
                          }`}
                        >
                          <Columns3 className="h-3.5 w-3.5" />
                          {isCompared ? 'Selected for Compare' : 'Compare'}
                        </motion.button>
                      </div>

                      <p className="mt-3 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                        {rec.whyItMatches}
                      </p>

                      <div className="mt-4 pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div>
                          <p className="font-semibold text-[#10B981]">Skills Already Possessed</p>
                          <p className="mt-1 text-[#475569] dark:text-[#94A3B8]">{rec.possessedSkills.join(' · ')}</p>
                        </div>
                        <div>
                          <p className="font-semibold text-amber-700 dark:text-amber-400">Skills to Develop</p>
                          <p className="mt-1 text-[#475569] dark:text-[#94A3B8]">{rec.skillsToImprove.join(' · ')}</p>
                        </div>
                        <div>
                          <p className="font-semibold">Recommended Projects</p>
                          <ul className="mt-1 space-y-1 text-[#475569] dark:text-[#94A3B8]">
                            {rec.recommendedProjects.map((p) => (
                              <li key={p}>· {p}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold">Suggested Next Steps</p>
                          <ul className="mt-1 space-y-1 text-[#475569] dark:text-[#94A3B8]">
                            {rec.nextSteps.map((n) => (
                              <li key={n} className="flex items-start gap-1.5">
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                                <span>{n}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>

              {/* Side-by-Side Comparison Matrix */}
              <AnimatePresence>
                {comparedItems.length === 2 && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.24, ease: EASE_SETTLE }}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] overflow-hidden dark:bg-[#111827] dark:border-[#1E293B]"
                  >
                    <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                      <h3 className="font-display text-base font-semibold">Side-by-Side Career Comparison</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-white text-left dark:bg-[#0B1120]">
                          <tr>
                            <th className="px-5 py-3 font-semibold text-[#475569] dark:text-[#94A3B8]">Dimension</th>
                            <th className="px-5 py-3 font-semibold">{comparedItems[0].roleTitle}</th>
                            <th className="px-5 py-3 font-semibold">{comparedItems[1].roleTitle}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                          <tr>
                            <td className="px-5 py-3 font-medium">Fit Score</td>
                            <td className="px-5 py-3 font-mono font-semibold text-[#10B981] tabular-nums">{comparedItems[0].fitScore}%</td>
                            <td className="px-5 py-3 font-mono font-semibold text-[#10B981] tabular-nums">{comparedItems[1].fitScore}%</td>
                          </tr>
                          <tr>
                            <td className="px-5 py-3 font-medium">Core Technical Stack</td>
                            <td className="px-5 py-3">{comparedItems[0].requiredTechnicalSkills.join(', ')}</td>
                            <td className="px-5 py-3">{comparedItems[1].requiredTechnicalSkills.join(', ')}</td>
                          </tr>
                          <tr>
                            <td className="px-5 py-3 font-medium">Certifications</td>
                            <td className="px-5 py-3">{comparedItems[0].certifications.join(', ')}</td>
                            <td className="px-5 py-3">{comparedItems[1].certifications.join(', ')}</td>
                          </tr>
                          <tr>
                            <td className="px-5 py-3 font-medium">Progression Path</td>
                            <td className="px-5 py-3">{comparedItems[0].careerProgression.join(' → ')}</td>
                            <td className="px-5 py-3">{comparedItems[1].careerProgression.join(' → ')}</td>
                          </tr>
                          <tr>
                            <td className="px-5 py-3 font-medium">Market Outlook</td>
                            <td className="px-5 py-3">{comparedItems[0].industryOpportunities}</td>
                            <td className="px-5 py-3">{comparedItems[1].industryOpportunities}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
