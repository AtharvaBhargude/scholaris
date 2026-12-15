import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import * as XLSX from 'xlsx';
import {
  BookMarked,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  Globe,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { VerifiedInstitution } from '../types/platform.ts';
import {
  EASE_SETTLE,
  SpringTabs,
  TypingIndicator,
  containerStagger,
  itemFadeUp,
} from './ui/MotionPrimitives.tsx';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  message: string;
  verifiedFactsUsed?: string[];
}

interface CollegeRec {
  institutionName: string;
  location: string;
  program: string;
  tuitionAnnualUsd: number;
  tuitionDisplay?: string;
  requiredExamMatch?: string;
  counsellingPortal?: string;
  criteriaMarks?: string;
  likelyPercentage?: number;
  bestForMarks?: string;
  eligibilityStatus: string;
  verifiedFacts: string[];
  aiAdvisoryNote: string;
  deadlines: Array<{ cycle: string; date: string; degree: string }>;
  scholarships: Array<{ name: string; amount: string; eligibility: string }>;
}

interface WebSource {
  title: string;
  uri: string;
}

interface LiveCollegeCard {
  institutionName: string;
  location: string;
  program: string;
  tuitionDisplay: string;
  requiredExamMatch: string;
  criteriaMarks?: string;
  likelyPercentage?: number;
  bestForMarks?: string;
  eligibilityStatus: 'Eligible' | 'Competitive' | 'Reach';
  verifiedFacts: string[];
  counsellingPortal: string;
  aiAdvisoryNote: string;
  sourceTag?: 'AI suggestions';
}

type ProgramCategory =
  | 'ug_engineering'
  | 'ug_medical'
  | 'ug_general'
  | 'ug_law'
  | 'pg_engineering'
  | 'pg_science'
  | 'pg_management'
  | 'pg_medical'
  | 'global_ms';

interface TrackConfig {
  id: ProgramCategory;
  label: string;
  shortLevel: 'UG' | 'PG' | 'Global';
  defaultQualification: string;
  defaultCourse: string;
  defaultLocation: string;
  defaultBudgetInr: number;
  defaultScoreLabel: string;
  scoreType: 'percent12' | 'cgpa' | 'mbbsPercent';
  requiredExamsHint: string;
}

const PROGRAM_TRACKS: TrackConfig[] = [
  {
    id: 'ug_engineering',
    label: 'Graduation — B.Tech / B.E. (Engineering)',
    shortLevel: 'UG',
    defaultQualification: 'Class 12th Science (PCM)',
    defaultCourse: 'B.Tech Computer Science / AI & Engineering',
    defaultLocation: 'All India (Maharashtra, Delhi, Karnataka, Tamil Nadu)',
    defaultBudgetInr: 280000,
    defaultScoreLabel: 'Class 12th PCM %',
    scoreType: 'percent12',
    requiredExamsHint: 'JEE Main, JEE Advanced (IITs/IISc), State CET (MHT-CET / KCET / WBJEE), BITSAT, VITEEE',
  },
  {
    id: 'ug_medical',
    label: 'Graduation — MBBS / BDS (Medical)',
    shortLevel: 'UG',
    defaultQualification: 'Class 12th Science (PCB)',
    defaultCourse: 'MBBS (Bachelor of Medicine & Bachelor of Surgery)',
    defaultLocation: 'All India (MCC & State Medical Counselling)',
    defaultBudgetInr: 150000,
    defaultScoreLabel: 'Class 12th PCB %',
    scoreType: 'percent12',
    requiredExamsHint: 'NEET UG Score (out of 720) & All India Rank (AIR)',
  },
  {
    id: 'ug_general',
    label: 'Graduation — B.Sc / B.A / B.Com / BBA',
    shortLevel: 'UG',
    defaultQualification: 'Class 12th (All Streams)',
    defaultCourse: 'B.Sc. (Hons.) Computer Science / B.A. Economics / B.Com',
    defaultLocation: 'Delhi, Varanasi, Kolkata, Pan-India',
    defaultBudgetInr: 50000,
    defaultScoreLabel: 'Class 12th Board %',
    scoreType: 'percent12',
    requiredExamsHint: 'CUET UG Score / Percentile (DU CSAS, JNU, BHU)',
  },
  {
    id: 'ug_law',
    label: 'Graduation — B.A. LL.B. / LL.B. (Law)',
    shortLevel: 'UG',
    defaultQualification: 'Class 12th (All Streams)',
    defaultCourse: 'B.A., LL.B. (Hons.) — 5-Year Integrated Law',
    defaultLocation: 'Bengaluru, Delhi, Pan-India NLUs',
    defaultBudgetInr: 480000,
    defaultScoreLabel: 'Class 12th Board %',
    scoreType: 'percent12',
    requiredExamsHint: 'CLAT UG Score / Rank (Consortium of NLUs)',
  },
  {
    id: 'pg_engineering',
    label: 'Postgraduate — M.Tech / M.S. (Engineering & AI)',
    shortLevel: 'PG',
    defaultQualification: 'B.Tech / B.E. Computer Science',
    defaultCourse: 'M.Tech / M.S. by Research in AI & Computer Science',
    defaultLocation: 'All India (IITs, IISc, NITs, IIITs, COEP, VJTI)',
    defaultBudgetInr: 200000,
    defaultScoreLabel: 'Graduation CGPA (out of 10)',
    scoreType: 'cgpa',
    requiredExamsHint: 'GATE Paper & Score/Rank (COAP / CCMT) or IIITH PGEE',
  },
  {
    id: 'pg_science',
    label: 'Postgraduate — M.Sc / M.A / MCA',
    shortLevel: 'PG',
    defaultQualification: 'B.Sc. / BCA / B.A. Honours',
    defaultCourse: 'M.Sc. Computer Science / Data Science / MCA',
    defaultLocation: 'Delhi, Trichy, Warangal, Varanasi, Pune',
    defaultBudgetInr: 120000,
    defaultScoreLabel: 'Graduation CGPA (out of 10)',
    scoreType: 'cgpa',
    requiredExamsHint: 'CUET PG, IIT JAM (IITs/NITs), or NIMCET (NIT MCA)',
  },
  {
    id: 'pg_management',
    label: 'Postgraduate — MBA / PGDM (Management)',
    shortLevel: 'PG',
    defaultQualification: 'Bachelor’s Degree (Any Discipline)',
    defaultCourse: 'MBA / Post Graduate Programme in Management (PGP)',
    defaultLocation: 'Ahmedabad, Delhi, Mumbai, Bengaluru',
    defaultBudgetInr: 1500000,
    defaultScoreLabel: 'Graduation CGPA (out of 10)',
    scoreType: 'cgpa',
    requiredExamsHint: 'CAT / XAT Percentile',
  },
  {
    id: 'pg_medical',
    label: 'Postgraduate — MD / MS (Medical PG)',
    shortLevel: 'PG',
    defaultQualification: 'MBBS Degree + Internship',
    defaultCourse: 'MD General Medicine / Radiology / MS Surgery',
    defaultLocation: 'All India (AIIMS, JIPMER, State Medical Colleges)',
    defaultBudgetInr: 150000,
    defaultScoreLabel: 'MBBS Aggregate %',
    scoreType: 'mbbsPercent',
    requiredExamsHint: 'NEET PG Score/Rank or INI-CET Rank',
  },
  {
    id: 'global_ms',
    label: 'Global Graduate — International MS / M.Comp',
    shortLevel: 'Global',
    defaultQualification: 'B.Tech / B.S. Computer Science',
    defaultCourse: 'M.S. in Artificial Intelligence / Computer Science',
    defaultLocation: 'Singapore, United States, Germany, UK, Canada',
    defaultBudgetInr: 3500000,
    defaultScoreLabel: 'Graduation CGPA (out of 10)',
    scoreType: 'cgpa',
    requiredExamsHint: 'GRE / GMAT, TOEFL / IELTS, or GATE (for TUM)',
  },
];

function formatCatalogTuition(inst: VerifiedInstitution): string {
  if (inst.country === 'India') {
    const match = inst.verifiedSourceNote.match(/Approx\.[^·]+/);
    if (match) {
      return match[0].replace(/^Approx\.\s*(?:Tuition|Academic Fee|Program Fee|Annual Cost):\s*/i, '').trim();
    }
    return `~₹${(inst.tuitionAnnualUsd * 84).toLocaleString('en-IN')}/yr`;
  }
  return `$${inst.tuitionAnnualUsd.toLocaleString()}/yr`;
}

export function AdmissionAssistantModule() {
  const [tab, setTab] = useState<'chat' | 'matcher' | 'catalog'>('matcher');
  const [institutions, setInstitutions] = useState<VerifiedInstitution[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [followUps, setFollowUps] = useState<string[]>([
    'Which Indian colleges fit JEE Main 97.5%ile or MHT-CET 98.8%ile for B.Tech CSE?',
    'What GATE score and COAP/CCMT steps are needed for M.Tech at IIT Bombay, IISc, or NIT Trichy?',
    'Compare AIIMS Delhi and CMC Vellore MBBS fees and NEET UG requirements.',
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  // Course-specific & Exam-specific Matcher state
  const [programCategory, setProgramCategory] = useState<ProgramCategory>('ug_engineering');
  const currentTrack = PROGRAM_TRACKS.find((t) => t.id === programCategory) ?? PROGRAM_TRACKS[0];

  const [qualification, setQualification] = useState(currentTrack.defaultQualification);
  const [academicScore, setAcademicScore] = useState<number>(91);
  const [preferredCourse, setPreferredCourse] = useState(currentTrack.defaultCourse);
  const [preferredLocation, setPreferredLocation] = useState(currentTrack.defaultLocation);
  const [budgetInr, setBudgetInr] = useState<number>(currentTrack.defaultBudgetInr);
  const [budgetUsd, setBudgetUsd] = useState<number>(42000);
  const [includeLiveWebSearch, setIncludeLiveWebSearch] = useState(false);

  // Exam-specific structured inputs
  const [jeeMainScore, setJeeMainScore] = useState('98.2 percentile');
  const [jeeAdvRank, setJeeAdvRank] = useState('');
  const [stateCetName, setStateCetName] = useState('MHT-CET');
  const [stateCetScore, setStateCetScore] = useState('99.1 percentile');

  const [neetUgScore, setNeetUgScore] = useState('645 / 720');
  const [neetUgRank, setNeetUgRank] = useState('AIR 8,400');

  const [gatePaper, setGatePaper] = useState('CS (Computer Science)');
  const [gateScore, setGateScore] = useState('Score 690 / AIR 920');

  const [cuetScore, setCuetScore] = useState('735 / 800');
  const [pgExamName, setPgExamName] = useState('CUET PG');
  const [pgExamScore, setPgExamScore] = useState('235 / 300');

  const [catPercentile, setCatPercentile] = useState('98.5 percentile');
  const [workExpMonths, setWorkExpMonths] = useState('12');

  const [clatScore, setClatScore] = useState('AIR 450');
  const [neetPgScore, setNeetPgScore] = useState('Rank 3,200');
  const [globalExams, setGlobalExams] = useState('GRE 322, TOEFL 108');

  const [recommendations, setRecommendations] = useState<CollegeRec[]>([]);
  const [liveMatcherWebInsights, setLiveMatcherWebInsights] = useState<{
    summary?: string;
    answer: string;
    colleges: LiveCollegeCard[];
    sources: WebSource[];
    isLiveWebGrounded?: boolean;
  } | null>(null);
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Catalog filters + live Indian university search
  const [catalogSearch, setCatalogSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<'all' | 'India' | 'Global'>('India');
  const [levelFilter, setLevelFilter] = useState<'all' | 'ug' | 'pg'>('all');
  const [examFilter, setExamFilter] = useState<string>('all');

  const [liveLookupQuery, setLiveLookupQuery] = useState('');
  const [liveLookupLoading, setLiveLookupLoading] = useState(false);
  const [liveLookupResult, setLiveLookupResult] = useState<{
    query: string;
    summary?: string;
    answer: string;
    colleges: LiveCollegeCard[];
    sources: WebSource[];
    isLiveWebGrounded?: boolean;
  } | null>(null);

  useEffect(() => {
    fetch('/api/institutions')
      .then((r) => r.json())
      .then((d) => setInstitutions(d.institutions || []))
      .catch(() => {});

    authFetch('/api/ai/admission/history')
      .then((r) => r.json())
      .then((d) => {
        if (d.messages) setMessages(d.messages);
        if (d.latestRecommendation?.recommendations) {
          const loaded = (d.latestRecommendation.recommendations as CollegeRec[]).filter(
            (r) => r.eligibilityStatus !== 'Reach',
          );
          setRecommendations(loaded.slice(0, 10));
        }
      })
      .catch(() => {});
  }, []);

  function handleTrackChange(nextId: ProgramCategory) {
    const track = PROGRAM_TRACKS.find((t) => t.id === nextId) ?? PROGRAM_TRACKS[0];
    setProgramCategory(nextId);
    setQualification(track.defaultQualification);
    setPreferredCourse(track.defaultCourse);
    setPreferredLocation(track.defaultLocation);
    setBudgetInr(track.defaultBudgetInr);
    setAcademicScore(track.scoreType === 'cgpa' ? 8.5 : track.scoreType === 'mbbsPercent' ? 74 : 91);
  }

  function buildStructuredExamSummary(): {
    summary: string;
    structured: Record<string, string>;
  } {
    if (programCategory === 'ug_engineering') {
      const structured: Record<string, string> = {};
      if (jeeMainScore.trim()) structured['JEE Main'] = jeeMainScore.trim();
      if (jeeAdvRank.trim()) structured['JEE Advanced'] = jeeAdvRank.trim();
      if (stateCetScore.trim() && stateCetName !== 'None') {
        structured[stateCetName] = stateCetScore.trim();
      }
      structured['Class 12 PCM'] = `${academicScore}%`;
      const summary = Object.entries(structured)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ');
      return { summary, structured };
    }
    if (programCategory === 'ug_medical') {
      const structured: Record<string, string> = {
        'NEET UG Score': neetUgScore.trim() || 'Not specified',
        'NEET UG AIR': neetUgRank.trim() || 'Not specified',
        'Class 12 PCB': `${academicScore}%`,
      };
      return {
        summary: `NEET UG Score: ${structured['NEET UG Score']} | AIR: ${structured['NEET UG AIR']} | 12th PCB: ${academicScore}%`,
        structured,
      };
    }
    if (programCategory === 'ug_general') {
      const structured = { 'CUET UG': cuetScore.trim(), 'Class 12 %': `${academicScore}%` };
      return { summary: `CUET UG: ${cuetScore.trim()} | Class 12: ${academicScore}%`, structured };
    }
    if (programCategory === 'ug_law') {
      const structured = { CLAT: clatScore.trim(), 'Class 12 %': `${academicScore}%` };
      return { summary: `CLAT: ${clatScore.trim()} | Class 12: ${academicScore}%`, structured };
    }
    if (programCategory === 'pg_engineering') {
      const structured: Record<string, string> = {
        [`GATE (${gatePaper})`]: gateScore.trim(),
        'B.Tech/B.E. CGPA': `${academicScore}/10`,
      };
      if (globalExams.trim()) structured['Optional Global Exams'] = globalExams.trim();
      return {
        summary: Object.entries(structured)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | '),
        structured,
      };
    }
    if (programCategory === 'pg_science') {
      const structured = { [pgExamName]: pgExamScore.trim(), 'Graduation CGPA': `${academicScore}/10` };
      return { summary: `${pgExamName}: ${pgExamScore.trim()} | CGPA: ${academicScore}/10`, structured };
    }
    if (programCategory === 'pg_management') {
      const structured = {
        'CAT / XAT': catPercentile.trim(),
        'Graduation CGPA': `${academicScore}/10`,
        'Work Experience': `${workExpMonths || '0'} months`,
      };
      return {
        summary: `CAT/XAT: ${catPercentile.trim()} | Graduation CGPA: ${academicScore}/10 | Work Exp: ${workExpMonths} months`,
        structured,
      };
    }
    if (programCategory === 'pg_medical') {
      const structured = { 'NEET PG / INI-CET': neetPgScore.trim(), 'MBBS %': `${academicScore}%` };
      return { summary: `NEET PG / INI-CET: ${neetPgScore.trim()} | MBBS: ${academicScore}%`, structured };
    }
    const structured = { 'GRE / Language Exams': globalExams.trim(), CGPA: `${academicScore}/10` };
    return { summary: `${globalExams.trim()} | CGPA: ${academicScore}/10`, structured };
  }

  async function sendQuestion(questionText: string) {
    if (!questionText.trim()) return;
    setError(null);
    setSending(true);
    const optimistic: ChatMessage = {
      id: Date.now(),
      role: 'user',
      message: questionText.trim(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setInput('');

    try {
      const res = await authFetch('/api/ai/admission/chat', {
        method: 'POST',
        body: JSON.stringify({ message: questionText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chat request failed.');
      setMessages((prev) => [...prev, data.reply]);
      if (data.suggestedFollowUps?.length) {
        setFollowUps(data.suggestedFollowUps);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleRunMatcher(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMatching(true);
    setLiveMatcherWebInsights(null);

    const { summary, structured } = buildStructuredExamSummary();
    const normalizedCgpa =
      currentTrack.scoreType === 'cgpa' ? academicScore : Number((academicScore / 10).toFixed(2));

    try {
      const res = await authFetch('/api/ai/admission/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          programCategory,
          qualification,
          cgpa: normalizedCgpa,
          academicScoreLabel: `${currentTrack.defaultScoreLabel}: ${academicScore}`,
          preferredCourse,
          preferredLocation,
          budgetUsd: currentTrack.id === 'global_ms' ? budgetUsd : Math.round(budgetInr / 84),
          budgetInr: currentTrack.id === 'global_ms' ? undefined : budgetInr,
          examScores: summary,
          structuredExams: structured,
          includeLiveWebSearch: includeLiveWebSearch && currentTrack.id !== 'global_ms',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Recommendation failed.');
      const eligibleRecs = ((data.report?.recommendations || []) as CollegeRec[])
        .filter((r) => r.eligibilityStatus !== 'Reach')
        .slice(0, 10);
      setRecommendations(eligibleRecs);
      if (data.liveWebInsights) {
        const gsColleges = (Array.isArray(data.liveWebInsights.colleges) ? data.liveWebInsights.colleges : []).filter(
          (c: LiveCollegeCard) => c.eligibilityStatus !== 'Reach',
        );
        setLiveMatcherWebInsights({
          summary: data.liveWebInsights.summary || '',
          answer: data.liveWebInsights.answer || '',
          colleges: gsColleges,
          sources: Array.isArray(data.liveWebInsights.sources) ? data.liveWebInsights.sources : [],
          isLiveWebGrounded: Boolean(data.liveWebInsights.isLiveWebGrounded),
        });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to match institutions.');
    } finally {
      setMatching(false);
    }
  }

  async function handleLiveLookup(e: FormEvent) {
    e.preventDefault();
    if (!liveLookupQuery.trim()) return;
    setError(null);
    setLiveLookupLoading(true);
    try {
      const res = await authFetch('/api/ai/admission/live-lookup', {
        method: 'POST',
        body: JSON.stringify({ query: liveLookupQuery.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Live university lookup failed.');
      const gsColleges = (Array.isArray(data.colleges) ? data.colleges : []).filter(
        (c: LiveCollegeCard) => c.eligibilityStatus !== 'Reach',
      );
      setLiveLookupResult({
        query: liveLookupQuery.trim(),
        summary: data.summary || '',
        answer: data.answer || '',
        colleges: gsColleges,
        sources: Array.isArray(data.sources) ? data.sources : [],
        isLiveWebGrounded: Boolean(data.isLiveWebGrounded),
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to look up university.');
    } finally {
      setLiveLookupLoading(false);
    }
  }

  function downloadEligibleCollegesExcel(mode: 'matcher' | 'lookup') {
    const { summary: examSummary } = buildStructuredExamSummary();

    interface ExportRow {
      Rank: number;
      'College Name': string;
      Location: string;
      'Course / Program': string;
      Source: string;
      'Eligibility Status': string;
      'Criteria Marks / Cutoff': string;
      'Likely Percentage (%)': string;
      'Best For That Marks': string;
      'Annual Fees': string;
      'Required Exam Route': string;
      'Counselling Portal': string;
      'Scholarships / Fee Waivers': string;
      'Key Admission Facts': string;
      'Admission Fit Note': string;
    }

    const rows: ExportRow[] = [];

    if (mode === 'matcher') {
      recommendations.forEach((rec) => {
        rows.push({
          Rank: rows.length + 1,
          'College Name': rec.institutionName,
          Location: rec.location,
          'Course / Program': rec.program,
          Source: 'Verified Catalog',
          'Eligibility Status': rec.eligibilityStatus || 'Eligible',
          'Criteria Marks / Cutoff': rec.criteriaMarks || rec.verifiedFacts[0] || 'Meets catalog threshold',
          'Likely Percentage (%)': `${rec.likelyPercentage ?? 82}%`,
          'Best For That Marks': rec.bestForMarks || `Top eligible match for ${examSummary}`,
          'Annual Fees': rec.tuitionDisplay || `$${rec.tuitionAnnualUsd.toLocaleString()}/yr`,
          'Required Exam Route': rec.requiredExamMatch || examSummary,
          'Counselling Portal': rec.counsellingPortal || 'Official Admissions Portal',
          'Scholarships / Fee Waivers':
            rec.scholarships?.map((s) => `${s.name} (${s.amount})`).join('; ') || 'Check portal merit waivers',
          'Key Admission Facts': rec.verifiedFacts.join(' | '),
          'Admission Fit Note': rec.aiAdvisoryNote,
        });
      });

      liveMatcherWebInsights?.colleges.forEach((col) => {
        rows.push({
          Rank: rows.length + 1,
          'College Name': col.institutionName,
          Location: col.location,
          'Course / Program': col.program,
          Source: 'AI suggestions',
          'Eligibility Status': col.eligibilityStatus || 'Eligible',
          'Criteria Marks / Cutoff': col.criteriaMarks || col.verifiedFacts[0] || 'Check official cutoff',
          'Likely Percentage (%)': `${col.likelyPercentage ?? 80}%`,
          'Best For That Marks': col.bestForMarks || `Top search match for ${examSummary}`,
          'Annual Fees': col.tuitionDisplay,
          'Required Exam Route': col.requiredExamMatch,
          'Counselling Portal': col.counsellingPortal || 'Official Portal',
          'Scholarships / Fee Waivers': 'Refer to state/central portal scholarships',
          'Key Admission Facts': 'AI-generated; verify with official sources',
          'Admission Fit Note': col.aiAdvisoryNote,
        });
      });
    } else if (liveLookupResult) {
      liveLookupResult.colleges.forEach((col) => {
        rows.push({
          Rank: rows.length + 1,
          'College Name': col.institutionName,
          Location: col.location,
          'Course / Program': col.program,
          Source: 'AI suggestions',
          'Eligibility Status': col.eligibilityStatus || 'Eligible',
          'Criteria Marks / Cutoff': col.criteriaMarks || col.verifiedFacts[0] || 'Check official cutoff',
          'Likely Percentage (%)': `${col.likelyPercentage ?? 82}%`,
          'Best For That Marks': col.bestForMarks || 'Strong top-college fit for query criteria',
          'Annual Fees': col.tuitionDisplay,
          'Required Exam Route': col.requiredExamMatch,
          'Counselling Portal': col.counsellingPortal || 'Official Portal',
          'Scholarships / Fee Waivers': 'Refer to university portal',
          'Key Admission Facts': 'AI-generated; verify with official sources',
          'Admission Fit Note': col.aiAdvisoryNote,
        });
      });
    }

    if (rows.length === 0) return;

    const wb = XLSX.utils.book_new();
    const wsColleges = XLSX.utils.json_to_sheet(rows);
    wsColleges['!cols'] = [
      { wch: 6 },
      { wch: 38 },
      { wch: 24 },
      { wch: 32 },
      { wch: 16 },
      { wch: 16 },
      { wch: 38 },
      { wch: 20 },
      { wch: 40 },
      { wch: 22 },
      { wch: 28 },
      { wch: 24 },
      { wch: 34 },
      { wch: 52 },
      { wch: 52 },
    ];
    XLSX.utils.book_append_sheet(wb, wsColleges, 'Eligible Top Colleges');

    const profileRows =
      mode === 'matcher'
        ? [
            { Field: 'Course Track', Value: currentTrack.label },
            { Field: 'Qualification', Value: qualification },
            { Field: currentTrack.defaultScoreLabel, Value: String(academicScore) },
            { Field: 'Entered Exam Scores', Value: examSummary },
            { Field: 'Preferred Specialization', Value: preferredCourse },
            { Field: 'Preferred Location', Value: preferredLocation },
            {
              Field: 'Max Annual Budget',
              Value:
                currentTrack.id === 'global_ms'
                  ? `$${budgetUsd.toLocaleString()}/yr`
                  : `₹${budgetInr.toLocaleString('en-IN')}/yr`,
            },
            { Field: 'Total Eligible Top Colleges Exported', Value: String(rows.length) },
            { Field: 'Export Date', Value: new Date().toLocaleDateString() },
          ]
        : [
            { Field: 'Search Query', Value: liveLookupResult?.query || '' },
            { Field: 'Summary', Value: liveLookupResult?.summary || '' },
            { Field: 'Total Eligible Colleges Exported', Value: String(rows.length) },
            { Field: 'Export Date', Value: new Date().toLocaleDateString() },
          ];
    const wsProfile = XLSX.utils.json_to_sheet(profileRows);
    wsProfile['!cols'] = [{ wch: 34 }, { wch: 64 }];
    XLSX.utils.book_append_sheet(wb, wsProfile, 'Candidate Profile');

    const filename =
      mode === 'matcher'
        ? `Scholaris_Eligible_Top_Colleges_${currentTrack.id}.xlsx`
        : 'Scholaris_Google_Search_Eligible_Colleges.xlsx';
    XLSX.writeFile(wb, filename);
  }

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return institutions.filter((inst) => {
      if (regionFilter === 'India' && inst.country !== 'India') return false;
      if (regionFilter === 'Global' && inst.country === 'India') return false;

      if (levelFilter === 'ug') {
        const hasUg = inst.programs.some((p) => /\b(B\.Tech|B\.E\.|MBBS|B\.Sc|B\.A\.|B\.Com|LL\.B)\b/i.test(p));
        if (!hasUg) return false;
      }
      if (levelFilter === 'pg') {
        const hasPg = inst.programs.some((p) => /\b(M\.Tech|M\.S\.|M\.Sc|M\.E\.|M\.Comp|MBA|MD|MS|MCA|LL\.M)\b/i.test(p));
        if (!hasPg) return false;
      }

      if (examFilter !== 'all') {
        const examsJoined = inst.requiredExams.join(' ').toLowerCase();
        if (examFilter === 'jee' && !examsJoined.includes('jee')) return false;
        if (examFilter === 'cet' && !/(mht-cet|kcet|wbjee|tnea|comedk|bitsat|viteee)/.test(examsJoined)) return false;
        if (examFilter === 'neet' && !examsJoined.includes('neet') && !examsJoined.includes('ini-cet')) return false;
        if (examFilter === 'gate' && !examsJoined.includes('gate')) return false;
        if (examFilter === 'cuet' && !examsJoined.includes('cuet') && !examsJoined.includes('jam') && !examsJoined.includes('nimcet')) return false;
        if (examFilter === 'cat' && !examsJoined.includes('cat')) return false;
        if (examFilter === 'clat' && !examsJoined.includes('clat')) return false;
        if (examFilter === 'gre' && !/(gre|toefl|ielts)/.test(examsJoined)) return false;
      }

      if (!q) return true;
      const haystack = [
        inst.name,
        inst.location,
        inst.country,
        inst.institutionType,
        ...inst.programs,
        ...inst.requiredExams,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [institutions, catalogSearch, regionFilter, levelFilter, examFilter]);

  const indiaCount = institutions.filter((i) => i.country === 'India').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-4 pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
        <div>
          <p className="text-xs font-medium text-[#2563EB]">
            Module 01 · Indian & Global Admissions ({indiaCount} Indian + {institutions.length - indiaCount} Global Catalog + Live Web Lookup)
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">AI Admission Assistant</h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Select your Graduation (UG), Master&apos;s/MS, Medical, MBA, or Law field to enter exact exam scores (JEE, CET, NEET, GATE, CUET, CAT, CLAT).
          </p>
        </div>

        <div className="w-full max-w-3xl">
          <SpringTabs
            layoutId="admission-tabs"
            activeTab={tab}
            onChange={setTab}
            equalWidth
            tabs={[
              { id: 'matcher', label: 'Course & Exam Matcher' },
              { id: 'catalog', label: 'Universities Directory' },
              { id: 'chat', label: 'AI Advisor Chat' },
            ]}
          />
        </div>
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

      <AnimatePresence mode="wait">
        {tab === 'matcher' && (
          <motion.div
            key="tab-matcher"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_SETTLE }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <form
              onSubmit={handleRunMatcher}
              className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 dark:bg-[#111827] dark:border-[#1E293B] self-start"
            >
              <div>
                <h2 className="font-display text-base font-semibold">Select Field & Entrance Exam Scores</h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                  Score fields adapt automatically to your chosen course level.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  Target Degree & Field
                </label>
                <select
                  value={programCategory}
                  onChange={(e) => handleTrackChange(e.target.value as ProgramCategory)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-medium focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                >
                  {PROGRAM_TRACKS.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-[#2563EB] dark:text-[#60A5FA]">
                  Accepted routes: {currentTrack.requiredExamsHint}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Current Qualification</label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{currentTrack.defaultScoreLabel}</label>
                  <input
                    type="number"
                    step={currentTrack.scoreType === 'cgpa' ? '0.05' : '0.5'}
                    min="0"
                    max={currentTrack.scoreType === 'cgpa' ? 10 : 100}
                    value={academicScore}
                    onChange={(e) => setAcademicScore(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>
              </div>

              {/* Dynamic Exam-Specific Inputs per Selected Course */}
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3 dark:bg-[#0B1120] dark:border-[#1E293B]">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8]">
                  Required Entrance Scores ({currentTrack.shortLevel})
                </p>

                {programCategory === 'ug_engineering' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">JEE Main (%ile / Rank)</label>
                        <input
                          type="text"
                          value={jeeMainScore}
                          onChange={(e) => setJeeMainScore(e.target.value)}
                          placeholder="e.g. 97.8 percentile"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">JEE Advanced (IITs/IISc)</label>
                        <input
                          type="text"
                          value={jeeAdvRank}
                          onChange={(e) => setJeeAdvRank(e.target.value)}
                          placeholder="Optional AIR, e.g. 4200"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">State CET / Univ Exam</label>
                        <select
                          value={stateCetName}
                          onChange={(e) => setStateCetName(e.target.value)}
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs dark:bg-[#111827] dark:border-[#1E293B]"
                        >
                          <option value="MHT-CET">MHT-CET (Maharashtra)</option>
                          <option value="KCET">KCET (Karnataka)</option>
                          <option value="WBJEE">WBJEE (West Bengal)</option>
                          <option value="AP/TS EAPCET">AP / TS EAPCET</option>
                          <option value="BITSAT">BITSAT</option>
                          <option value="VITEEE">VITEEE</option>
                          <option value="COMEDK">COMEDK</option>
                          <option value="None">None</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">{stateCetName} Score / Rank</label>
                        <input
                          type="text"
                          disabled={stateCetName === 'None'}
                          value={stateCetScore}
                          onChange={(e) => setStateCetScore(e.target.value)}
                          placeholder="e.g. 99.1 %ile / Rank 950"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono disabled:opacity-50 dark:bg-[#111827] dark:border-[#1E293B]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {programCategory === 'ug_medical' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">NEET UG Score (/ 720)</label>
                      <input
                        type="text"
                        value={neetUgScore}
                        onChange={(e) => setNeetUgScore(e.target.value)}
                        placeholder="e.g. 645 / 720"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">NEET UG All India Rank</label>
                      <input
                        type="text"
                        value={neetUgRank}
                        onChange={(e) => setNeetUgRank(e.target.value)}
                        placeholder="e.g. AIR 8,400"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                      />
                    </div>
                  </div>
                )}

                {programCategory === 'ug_general' && (
                  <div>
                    <label className="block text-xs font-medium mb-1">CUET UG Score / Percentile</label>
                    <input
                      type="text"
                      value={cuetScore}
                      onChange={(e) => setCuetScore(e.target.value)}
                      placeholder="e.g. 735 / 800 (98%ile)"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                    />
                  </div>
                )}

                {programCategory === 'ug_law' && (
                  <div>
                    <label className="block text-xs font-medium mb-1">CLAT Score / Rank</label>
                    <input
                      type="text"
                      value={clatScore}
                      onChange={(e) => setClatScore(e.target.value)}
                      placeholder="e.g. AIR 450 / 98.5 marks"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                    />
                  </div>
                )}

                {programCategory === 'pg_engineering' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">GATE Subject Paper</label>
                        <select
                          value={gatePaper}
                          onChange={(e) => setGatePaper(e.target.value)}
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs dark:bg-[#111827] dark:border-[#1E293B]"
                        >
                          <option value="CS (Computer Science)">GATE CS</option>
                          <option value="DA (Data Science & AI)">GATE DA (Data Sci & AI)</option>
                          <option value="EC (Electronics)">GATE EC</option>
                          <option value="EE (Electrical)">GATE EE</option>
                          <option value="ME (Mechanical)">GATE ME</option>
                          <option value="CE (Civil)">GATE CE</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">GATE Score / AIR</label>
                        <input
                          type="text"
                          value={gateScore}
                          onChange={(e) => setGateScore(e.target.value)}
                          placeholder="e.g. Score 690 / AIR 920"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Optional GRE / TOEFL (if also eyeing MS abroad)</label>
                      <input
                        type="text"
                        value={globalExams}
                        onChange={(e) => setGlobalExams(e.target.value)}
                        placeholder="Optional: GRE 320, TOEFL 105"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                      />
                    </div>
                  </div>
                )}

                {programCategory === 'pg_science' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">PG Entrance Exam</label>
                      <select
                        value={pgExamName}
                        onChange={(e) => setPgExamName(e.target.value)}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs dark:bg-[#111827] dark:border-[#1E293B]"
                      >
                        <option value="CUET PG">CUET PG</option>
                        <option value="IIT JAM">IIT JAM</option>
                        <option value="NIMCET">NIMCET (MCA)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Score / Rank</label>
                      <input
                        type="text"
                        value={pgExamScore}
                        onChange={(e) => setPgExamScore(e.target.value)}
                        placeholder="e.g. 235 / 300 or AIR 420"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                      />
                    </div>
                  </div>
                )}

                {programCategory === 'pg_management' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">CAT / XAT Percentile</label>
                      <input
                        type="text"
                        value={catPercentile}
                        onChange={(e) => setCatPercentile(e.target.value)}
                        placeholder="e.g. CAT 98.5 %ile"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Work Experience (Months)</label>
                      <input
                        type="text"
                        value={workExpMonths}
                        onChange={(e) => setWorkExpMonths(e.target.value)}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                      />
                    </div>
                  </div>
                )}

                {programCategory === 'pg_medical' && (
                  <div>
                    <label className="block text-xs font-medium mb-1">NEET PG / INI-CET Rank & Score</label>
                    <input
                      type="text"
                      value={neetPgScore}
                      onChange={(e) => setNeetPgScore(e.target.value)}
                      placeholder="e.g. NEET PG Rank 3,200"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                    />
                  </div>
                )}

                {programCategory === 'global_ms' && (
                  <div>
                    <label className="block text-xs font-medium mb-1">GRE / GMAT & TOEFL / IELTS Scores</label>
                    <input
                      type="text"
                      value={globalExams}
                      onChange={(e) => setGlobalExams(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-mono dark:bg-[#111827] dark:border-[#1E293B]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Specific Specialization / Course</label>
                <input
                  type="text"
                  value={preferredCourse}
                  onChange={(e) => setPreferredCourse(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Preferred State / City / Country</label>
                  <input
                    type="text"
                    value={preferredLocation}
                    onChange={(e) => setPreferredLocation(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm dark:bg-[#0B1120] dark:border-[#1E293B]"
                  />
                </div>

                {currentTrack.id === 'global_ms' ? (
                  <div>
                    <label className="block text-xs font-medium mb-1">Max Annual Budget ($ USD)</label>
                    <input
                      type="number"
                      step="1000"
                      value={budgetUsd}
                      onChange={(e) => setBudgetUsd(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono dark:bg-[#0B1120] dark:border-[#1E293B]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium mb-1">Max Annual Tuition (₹ INR)</label>
                    <input
                      type="number"
                      step="25000"
                      value={budgetInr}
                      onChange={(e) => setBudgetInr(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono dark:bg-[#0B1120] dark:border-[#1E293B]"
                    />
                  </div>
                )}
              </div>

              {currentTrack.id !== 'global_ms' && (
                <label className="flex items-start gap-2.5 text-xs text-[#475569] dark:text-[#94A3B8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLiveWebSearch}
                    onChange={(e) => setIncludeLiveWebSearch(e.target.checked)}
                    className="mt-0.5 rounded border-[#CBD5E1] text-[#2563EB]"
                  />
                  <span>
                    Suggest additional state and central colleges matching my score; label estimates as AI guidance and tell me to verify official cutoffs.
                  </span>
                </label>
              )}

              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                disabled={matching}
                className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50"
              >
                {matching ? 'Matching Exam Scores & Official Portals...' : 'Find Eligible Universities'}
              </motion.button>
            </form>

            <div className="lg:col-span-7 space-y-4">
              {matching && (
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]">
                  <TypingIndicator label="Evaluating verified catalog & live Indian counselling data..." />
                </div>
              )}

              {!matching && recommendations.length === 0 && !liveMatcherWebInsights ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-10 text-center dark:bg-[#111827] dark:border-[#1E293B]">
                  <BookMarked className="h-8 w-8 text-[#2563EB] mx-auto mb-3" />
                  <p className="font-display font-semibold">Select Your Course &amp; Exam Scores to Match</p>
                  <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
                    Pick B.Tech (JEE / MHT-CET / KCET / WBJEE), MBBS (NEET UG), M.Tech / M.S. (GATE), B.Sc / B.A / M.Sc (CUET / JAM), MBA (CAT), or Law (CLAT) to view only your top eligible colleges and export to Excel.
                  </p>
                </div>
              ) : (
                <>
                  {(recommendations.length > 0 || (liveMatcherWebInsights?.colleges.length ?? 0) > 0) && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-5 py-3.5 dark:bg-[#111827] dark:border-[#1E293B]">
                      <div>
                        <p className="font-display text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          Top Eligible Colleges ({recommendations.length + (liveMatcherWebInsights?.colleges.length ?? 0)})
                        </p>
                        <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                          Showing only top colleges where you meet eligibility marks &amp; exam criteria
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadEligibleCollegesExcel('matcher')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/40 bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#047857] hover:bg-[#D1FAE5] transition-colors dark:bg-[#064E3B]/40 dark:border-[#10B981]/40 dark:text-[#6EE7B7]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Excel (.xlsx)
                      </button>
                    </div>
                  )}

                  {recommendations.length > 0 && (
                    <motion.div variants={containerStagger} initial="hidden" animate="visible" className="space-y-4">
                      {recommendations.map((rec, idx) => (
                        <motion.div
                          key={`${rec.institutionName}-${rec.program}`}
                          variants={itemFadeUp}
                          whileHover={{ y: -2 }}
                          transition={{ duration: 0.18, ease: EASE_SETTLE }}
                          className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="inline-flex items-center rounded-md bg-[#0F172A] px-2 py-0.5 text-[10px] font-bold text-white dark:bg-[#334155]">
                                  #{idx + 1} Top Eligible
                                </span>
                                <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                                  {rec.location} · {rec.tuitionDisplay || `$${rec.tuitionAnnualUsd.toLocaleString()}/yr`}
                                </span>
                              </div>
                              <h3 className="font-display text-lg font-semibold">{rec.institutionName}</h3>
                              <p className="text-sm font-medium text-[#2563EB]">{rec.program}</p>
                              {rec.requiredExamMatch && (
                                <p className="mt-1 text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                                  Exam Route: {rec.requiredExamMatch}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="inline-flex items-center rounded-md border border-[#10B981]/30 bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#047857] dark:bg-[#064E3B]/30 dark:border-[#10B981]/40 dark:text-[#6EE7B7]">
                                Verified Catalog
                              </span>
                              <span className="text-xs font-semibold text-[#10B981] tabular-nums">
                                ● Eligible{rec.likelyPercentage ? ` · ${rec.likelyPercentage}% Likely` : ''}
                              </span>
                            </div>
                          </div>

                          {/* Structured Eligibility Summary Grid */}
                          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs dark:bg-[#0B1120] dark:border-[#1E293B]">
                            <div>
                              <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                Criteria Marks / Cutoff
                              </span>
                              <p className="mt-0.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                {rec.criteriaMarks || rec.verifiedFacts[0] || 'Meets catalog requirements'}
                              </p>
                            </div>
                            <div>
                              <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                Likely Chance &amp; Fees
                              </span>
                              <p className="mt-0.5 font-mono font-semibold text-[#10B981] tabular-nums">
                                {rec.likelyPercentage ?? 82}% Match · {rec.tuitionDisplay || `$${rec.tuitionAnnualUsd.toLocaleString()}/yr`}
                              </p>
                            </div>
                            <div>
                              <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                Best For Your Marks
                              </span>
                              <p className="mt-0.5 font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                {rec.bestForMarks || 'High-ROI eligible option for your score'}
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-3 text-sm">
                            <div>
                              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Verified Catalog Facts</p>
                              <ul className="mt-1 space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                                {rec.verifiedFacts.map((f) => (
                                  <li key={f} className="flex items-start gap-1.5">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                                    <span>{f}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            {rec.counsellingPortal && (
                              <p className="text-xs text-[#0F172A] dark:text-[#E2E8F0]">
                                <span className="font-semibold">Counselling Portal: </span>
                                {rec.counsellingPortal}
                              </p>
                            )}

                            {rec.scholarships && rec.scholarships.length > 0 && (
                              <p className="text-xs text-[#10B981]">
                                <span className="font-semibold">Fee Waivers / Scholarships: </span>
                                {rec.scholarships.map((s) => `${s.name} (${s.amount})`).join(' · ')}
                              </p>
                            )}

                            <div>
                              <p className="text-xs font-semibold text-[#2563EB]">AI Exam &amp; Admission Fit Note</p>
                              <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                                {rec.aiAdvisoryNote}
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </motion.div>
                  )}

                  {liveMatcherWebInsights && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                          <Globe className="h-4 w-4" />
                          <span>Additional AI College Suggestions</span>
                        </div>
                        {liveMatcherWebInsights.summary && (
                          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                            {liveMatcherWebInsights.summary}
                          </p>
                        )}
                      </div>

                      {liveMatcherWebInsights.colleges.length > 0 ? (
                        <motion.div variants={containerStagger} initial="hidden" animate="visible" className="space-y-4">
                          {liveMatcherWebInsights.colleges.map((col, idx) => (
                            <motion.div
                              key={`gs-match-${col.institutionName}-${col.program}`}
                              variants={itemFadeUp}
                              whileHover={{ y: -2 }}
                              transition={{ duration: 0.18, ease: EASE_SETTLE }}
                              className="rounded-xl border border-[#2563EB]/25 bg-white p-6 dark:bg-[#111827] dark:border-[#2563EB]/35"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2 mb-1">
                                    <span className="inline-flex items-center rounded-md bg-[#2563EB] px-2 py-0.5 text-[10px] font-bold text-white">
                                      #{recommendations.length + idx + 1} Potential Match
                                    </span>
                                    <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                                      {col.location} · {col.tuitionDisplay}
                                    </span>
                                  </div>
                                  <h3 className="font-display text-lg font-semibold">{col.institutionName}</h3>
                                  <p className="text-sm font-medium text-[#2563EB]">{col.program}</p>
                                  {col.requiredExamMatch && (
                                    <p className="mt-1 text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                                      Exam Route: {col.requiredExamMatch}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[#2563EB]/30 bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:bg-[#1E3A8A]/30 dark:border-[#3B82F6]/40 dark:text-[#93C5FD]">
                                    <Globe className="h-3 w-3" />
                                    AI suggestions
                                  </span>
                                  <span className="text-xs font-semibold text-[#10B981] tabular-nums">
                                    ● AI-estimated fit{col.likelyPercentage ? ` · ${col.likelyPercentage}%` : ''}
                                  </span>
                                </div>
                              </div>

                              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs dark:bg-[#0B1120] dark:border-[#1E293B]">
                                <div>
                                  <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                    Estimated Criteria (verify officially)
                                  </span>
                                  <p className="mt-0.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                    {col.criteriaMarks || col.verifiedFacts[0] || 'Check official cutoff'}
                                  </p>
                                </div>
                                <div>
                                  <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                    Estimated Fit &amp; Fees
                                  </span>
                                  <p className="mt-0.5 font-mono font-semibold text-[#10B981] tabular-nums">
                                    {col.likelyPercentage ?? 80}% Match · {col.tuitionDisplay}
                                  </p>
                                </div>
                                <div>
                                  <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                    Best For Your Marks
                                  </span>
                                  <p className="mt-0.5 font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                    {col.bestForMarks || 'Strong top-tier fit for your score'}
                                  </p>
                                </div>
                              </div>

                              <div className="mt-4 pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-3 text-sm">
                                {col.verifiedFacts.length > 0 && (
                                  <div>
                                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                      AI-Generated Admission Guidance
                                    </p>
                                    <ul className="mt-1 space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                                      {col.verifiedFacts.map((f) => (
                                        <li key={f} className="flex items-start gap-1.5">
                                          <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                                          <span>{f}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {col.counsellingPortal && (
                                  <p className="text-xs text-[#10B981]">
                                    <span className="font-semibold">Counselling Portal: </span>
                                    {col.counsellingPortal}
                                  </p>
                                )}

                                <div>
                                  <p className="text-xs font-semibold text-[#2563EB]">AI Exam &amp; Admission Fit Note</p>
                                  <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                                    {col.aiAdvisoryNote}
                                  </p>
                                </div>
                              </div>
                            </motion.div>
                          ))}
                        </motion.div>
                      ) : (
                        <div className="rounded-xl border border-[#2563EB]/30 bg-[#EFF6FF]/60 p-6 dark:bg-[#111827] dark:border-[#2563EB]/40 text-xs leading-relaxed whitespace-pre-wrap text-[#0F172A] dark:text-[#E2E8F0]">
                          {liveMatcherWebInsights.answer}
                        </div>
                      )}

                      {liveMatcherWebInsights.sources.length > 0 && (
                        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:bg-[#111827] dark:border-[#1E293B]">
                          <p className="text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] mb-2">
                            Grounded Web Sources:
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {liveMatcherWebInsights.sources.map((src) => (
                              <a
                                key={src.uri}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-white text-[11px] font-medium text-[#2563EB] hover:underline dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#60A5FA]"
                              >
                                <span className="max-w-[200px] truncate">{src.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}

        {tab === 'catalog' && (
          <motion.div
            key="tab-catalog"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_SETTLE }}
            className="space-y-6"
          >
            {/* Live Lookup for ANY Indian University */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold flex items-center gap-2">
                    <Globe className="h-4 w-4 text-[#2563EB]" />
                    Live Official Lookup — Search Any Indian University or College
                  </h2>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                    Suggest central, state, private, or medical institutions across India using AI guidance (e.g., SPPU Pune, NIT Rourkela, AIIMS Rishikesh, Manipal MIT, IIM Bangalore). Verify current cutoffs and fees on official sites.
                  </p>
                </div>
              </div>

              <form onSubmit={handleLiveLookup} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={liveLookupQuery}
                  onChange={(e) => setLiveLookupQuery(e.target.value)}
                  placeholder="Enter any Indian university, course & exam (e.g. 'PICT Pune B.Tech MHT-CET fees cutoff' or 'AIIMS Rishikesh MBBS NEET cutoff')..."
                  className="flex-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                />
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.98 }}
                  disabled={liveLookupLoading || !liveLookupQuery.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Search className="h-4 w-4" />
                  {liveLookupLoading ? 'Generating suggestions...' : 'Get AI Suggestions'}
                </motion.button>
              </form>

              {liveLookupResult && (
                <div className="space-y-4 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2563EB]/25 bg-[#EFF6FF]/60 px-4 py-2.5 dark:bg-[#0B1120] dark:border-[#2563EB]/35">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                      <Globe className="h-4 w-4 shrink-0" />
                      <span>AI College Suggestions for: &ldquo;{liveLookupResult.query}&rdquo;</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#2563EB]/30 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:bg-[#111827] dark:border-[#3B82F6]/40 dark:text-[#93C5FD]">
                        <Globe className="h-3 w-3" />
                        AI suggestions
                      </span>
                      {liveLookupResult.colleges.length > 0 && (
                        <button
                          type="button"
                          onClick={() => downloadEligibleCollegesExcel('lookup')}
                          className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/40 bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857] hover:bg-[#D1FAE5] transition-colors dark:bg-[#064E3B]/40 dark:border-[#10B981]/40 dark:text-[#6EE7B7]"
                        >
                          <Download className="h-3 w-3" />
                          Download Excel (.xlsx)
                        </button>
                      )}
                    </div>
                  </div>

                  {liveLookupResult.summary && (
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] px-1">
                      {liveLookupResult.summary}
                    </p>
                  )}

                  {liveLookupResult.colleges.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {liveLookupResult.colleges.map((col, idx) => (
                        <motion.div
                          key={`lookup-${col.institutionName}-${col.program}`}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          whileHover={{ y: -2 }}
                          transition={{ duration: 0.18, ease: EASE_SETTLE }}
                          className="rounded-xl border border-[#2563EB]/25 bg-white p-6 dark:bg-[#111827] dark:border-[#2563EB]/35"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="inline-flex items-center rounded-md bg-[#2563EB] px-2 py-0.5 text-[10px] font-bold text-white">
                                  #{idx + 1} Potential Match
                                </span>
                                <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                                  {col.location} · {col.tuitionDisplay}
                                </span>
                              </div>
                              <h3 className="font-display text-lg font-semibold">{col.institutionName}</h3>
                              <p className="text-sm font-medium text-[#2563EB]">{col.program}</p>
                              {col.requiredExamMatch && (
                                <p className="mt-1 text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                                  Exam Route: {col.requiredExamMatch}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="inline-flex items-center gap-1 rounded-md border border-[#2563EB]/30 bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:bg-[#1E3A8A]/30 dark:border-[#3B82F6]/40 dark:text-[#93C5FD]">
                                <Globe className="h-3 w-3" />
                                AI suggestions
                              </span>
                              <span className="text-xs font-semibold text-[#10B981] tabular-nums">
                                ● AI-estimated fit{col.likelyPercentage ? ` · ${col.likelyPercentage}%` : ''}
                              </span>
                            </div>
                          </div>

                          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs dark:bg-[#0B1120] dark:border-[#1E293B]">
                            <div>
                              <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                Estimated Criteria (verify officially)
                              </span>
                              <p className="mt-0.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                {col.criteriaMarks || col.verifiedFacts[0] || 'Check official cutoff'}
                              </p>
                            </div>
                            <div>
                              <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                Estimated Fit &amp; Fees
                              </span>
                              <p className="mt-0.5 font-mono font-semibold text-[#10B981] tabular-nums">
                                {col.likelyPercentage ?? 82}% Match · {col.tuitionDisplay}
                              </p>
                            </div>
                            <div>
                              <span className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                                Best For That Marks
                              </span>
                              <p className="mt-0.5 font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                {col.bestForMarks || 'Strong top-tier fit for query marks'}
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-3 text-sm">
                            {col.verifiedFacts.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                  AI-Generated Admission Guidance
                                </p>
                                <ul className="mt-1 space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                                  {col.verifiedFacts.map((f) => (
                                    <li key={f} className="flex items-start gap-1.5">
                                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                                      <span>{f}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {col.counsellingPortal && (
                              <p className="text-xs text-[#10B981]">
                                <span className="font-semibold">Counselling Portal: </span>
                                {col.counsellingPortal}
                              </p>
                            )}

                            <div>
                              <p className="text-xs font-semibold text-[#2563EB]">AI Exam &amp; Admission Fit Note</p>
                              <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                                {col.aiAdvisoryNote}
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs leading-relaxed whitespace-pre-wrap text-[#0F172A] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#E2E8F0]">
                      {liveLookupResult.answer}
                    </div>
                  )}

                  {liveLookupResult.sources.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                      {liveLookupResult.sources.map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-white text-[11px] font-medium text-[#2563EB] hover:underline dark:bg-[#111827] dark:border-[#1E293B] dark:text-[#60A5FA]"
                        >
                          <span className="max-w-[220px] truncate">{src.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Filters for Curated Database Catalog */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filter catalog (IIT, NIT, CET, NEET, Mumbai...)"
                className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs focus:outline-none focus:border-[#2563EB] dark:bg-[#111827] dark:border-[#1E293B] dark:text-white"
              />
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value as 'all' | 'India' | 'Global')}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs dark:bg-[#111827] dark:border-[#1E293B] dark:text-white"
              >
                <option value="India">India Only ({indiaCount})</option>
                <option value="Global">Global Only ({institutions.length - indiaCount})</option>
                <option value="all">All Institutions ({institutions.length})</option>
              </select>
              <select
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value as 'all' | 'ug' | 'pg')}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs dark:bg-[#111827] dark:border-[#1E293B] dark:text-white"
              >
                <option value="all">All Levels (UG &amp; PG)</option>
                <option value="ug">Graduation (B.Tech / MBBS / UG)</option>
                <option value="pg">Master&apos;s / PG (M.Tech / MS / MBA / MD)</option>
              </select>
              <select
                value={examFilter}
                onChange={(e) => setExamFilter(e.target.value)}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs dark:bg-[#111827] dark:border-[#1E293B] dark:text-white"
              >
                <option value="all">All Entrance Exams</option>
                <option value="jee">JEE Main / JEE Advanced</option>
                <option value="cet">State CET / BITSAT / VITEEE</option>
                <option value="neet">NEET UG / NEET PG / INI-CET</option>
                <option value="gate">GATE (M.Tech / M.S.)</option>
                <option value="cuet">CUET / IIT JAM / NIMCET</option>
                <option value="cat">CAT (MBA)</option>
                <option value="clat">CLAT (Law)</option>
                <option value="gre">GRE / TOEFL / IELTS</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredCatalog.map((inst) => (
                <motion.div
                  key={inst.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.18, ease: EASE_SETTLE }}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:bg-[#111827] dark:border-[#1E293B]"
                >
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    {inst.location}, {inst.country} · {inst.institutionType}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-semibold">{inst.name}</h3>

                  <div className="mt-4 grid grid-cols-3 gap-3 text-xs border-t border-b border-[#E2E8F0] py-3 dark:border-[#1E293B]">
                    <div>
                      <span className="text-[#475569] dark:text-[#94A3B8]">Tuition Estimate</span>
                      <p className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate" title={formatCatalogTuition(inst)}>
                        {inst.country === 'India'
                          ? `~₹${Math.round((inst.tuitionAnnualUsd * 84) / 1000).toLocaleString('en-IN')}k/yr`
                          : `$${inst.tuitionAnnualUsd.toLocaleString()}/yr`}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#475569] dark:text-[#94A3B8]">Min CGPA</span>
                      <p className="font-mono font-semibold tabular-nums">{inst.minCgpa} / 10</p>
                    </div>
                    <div>
                      <span className="text-[#475569] dark:text-[#94A3B8]">Selectivity</span>
                      <p className="font-mono font-semibold tabular-nums">{inst.acceptanceRate}%</p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 text-xs">
                    <p>
                      <span className="font-semibold">Courses: </span>
                      <span className="text-[#475569] dark:text-[#94A3B8]">{inst.programs.join(' · ')}</span>
                    </p>
                    <p>
                      <span className="font-semibold">Required Exams: </span>
                      <span className="text-[#2563EB] dark:text-[#60A5FA] font-medium">{inst.requiredExams.join(' · ')}</span>
                    </p>
                    <p>
                      <span className="font-semibold">Counselling Windows: </span>
                      <span className="text-[#475569] dark:text-[#94A3B8]">
                        {inst.deadlines.map((d) => `${d.cycle}: ${d.date}`).join(' / ')}
                      </span>
                    </p>
                    <p>
                      <span className="font-semibold">Fee Details &amp; Portals: </span>
                      <span className="text-[#475569] dark:text-[#94A3B8]">{inst.verifiedSourceNote}</span>
                    </p>
                    <p>
                      <span className="font-semibold">Scholarships / Waivers: </span>
                      <span className="text-[#10B981]">
                        {inst.scholarships.map((s) => `${s.name} (${s.amount})`).join(' · ')}
                      </span>
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}

        {tab === 'chat' && (
          <motion.div
            key="tab-chat"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_SETTLE }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <div className="lg:col-span-8 flex flex-col rounded-xl border border-[#E2E8F0] bg-white overflow-hidden dark:bg-[#111827] dark:border-[#1E293B] min-h-[520px]">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between text-xs dark:bg-[#0B1120] dark:border-[#1E293B]">
                <span className="font-medium flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                  Grounded in {institutions.length} curated Indian &amp; global university records
                </span>
                <span className="text-[#475569] dark:text-[#94A3B8]">[Verified Database Fact] vs [AI Guidance]</span>
              </div>

              <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
                {messages.length === 0 ? (
                  <div className="py-12 text-center">
                    <Compass className="h-8 w-8 text-[#2563EB] mx-auto mb-3" />
                    <p className="font-display font-semibold text-base">Ask about Indian &amp; Global Admissions</p>
                    <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                      Ask about JEE, MHT-CET, KCET, WBJEE, NEET UG/PG, GATE, CUET, CAT, CLAT, JoSAA/COAP/CCMT/MCC counselling, or scholarships.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => (
                    <motion.div
                      key={m.id}
                      initial={{ opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.22, ease: EASE_SETTLE }}
                      className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          m.role === 'user'
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#F8FAFC]'
                        }`}
                      >
                        {m.message}
                        {m.verifiedFactsUsed && m.verifiedFactsUsed.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] text-xs text-[#475569] dark:text-[#94A3B8]">
                            <span className="font-semibold text-[#10B981]">Verified Facts Referenced: </span>
                            {m.verifiedFactsUsed.join(' · ')}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))
                )}
                <AnimatePresence>
                  {sending && <TypingIndicator label="Checking catalog and generating guidance..." />}
                </AnimatePresence>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendQuestion(input);
                }}
                className="p-4 border-t border-[#E2E8F0] flex items-center gap-2 dark:border-[#1E293B]"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about JEE, MHT-CET, NEET, GATE, CUET, CAT, CLAT, fees, or scholarships..."
                  className="flex-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#2563EB] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-white"
                />
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={sending || !input.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="h-4 w-4" />
                  Send
                </motion.button>
              </form>
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 dark:bg-[#111827] dark:border-[#1E293B]">
                <h2 className="font-display text-sm font-semibold">Suggested Questions</h2>
                <div className="mt-3 space-y-2">
                  {followUps.map((q) => (
                    <motion.button
                      key={q}
                      type="button"
                      whileHover={{ x: 2 }}
                      whileTap={{ scale: 0.99 }}
                      transition={{ duration: 0.14, ease: EASE_SETTLE }}
                      disabled={sending}
                      onClick={() => sendQuestion(q)}
                      className="w-full text-left rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs text-[#0F172A] hover:border-[#2563EB] transition-colors dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#F8FAFC]"
                    >
                      {q}
                    </motion.button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:bg-[#111827] dark:border-[#1E293B]">
                <h2 className="font-display text-sm font-semibold">Official Counselling Reference</h2>
                <p className="mt-2 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                  Counselling cutoffs shift every round across JoSAA, CSAB, COAP, CCMT, MCC, MHT-CET CAP, KEA, WBJEEB, and CUET Samarth. Use the Live Official Lookup inside the Universities Directory tab to check any college outside the curated database.
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
