const GROQ_API_URL = 'https://api.groq.com/openai/v1';
const GROQ_MODEL = process.env['GROQ_MODEL'] || 'openai/gpt-oss-120b';

const Type = {
  ARRAY: 'array',
  BOOLEAN: 'boolean',
  INTEGER: 'integer',
  NUMBER: 'number',
  OBJECT: 'object',
  STRING: 'string',
} as const;

const ThinkingLevel = {
  LOW: 'low',
  MEDIUM: 'medium',
} as const;

type JsonSchema = {
  type?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: string[];
};

type GenerateParams = {
  model: string;
  contents: string;
  maxCompletionTokens?: number;
  signal?: AbortSignal;
  config?: {
    systemInstruction?: string;
    responseMimeType?: string;
    responseSchema?: JsonSchema;
    thinkingConfig?: unknown;
    tools?: unknown[];
  };
};

function getGroqApiKey(): string {
  const apiKey = process.env['GROQ_API_KEY'];
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured on the server.');
  }
  return apiKey;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  );
}

function safeParseJson<T>(rawText: string | undefined, fallback: string): T {
  const cleaned = (rawText ?? fallback)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

async function generateWithRetry(
  params: GenerateParams,
): Promise<{ text: string }> {
  const apiKey = getGroqApiKey();

  const delays = [600, 1400, 2600];
  let lastError: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const schema = params.config?.responseSchema;
      const isArraySchema = schema?.type === Type.ARRAY;
      const outputSchema = isArraySchema
        ? {
            type: Type.OBJECT,
            properties: { result: schema },
            required: ['result'],
          }
        : schema;
      const systemPrompt = [
        params.config?.systemInstruction,
        outputSchema
          ? `Return only valid JSON matching this schema: ${JSON.stringify(outputSchema)}`
          : undefined,
      ]
        .filter(Boolean)
        .join('\n\n');
      const messages = [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: params.contents },
      ];

      const response = await fetch(`${GROQ_API_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages,
          ...(schema ? { response_format: { type: 'json_object' } } : {}),
          max_completion_tokens: params.maxCompletionTokens ?? 8192,
        }),
        signal: params.signal,
      });
      const body = (await response.json()) as {
        error?: { message?: string };
        choices?: Array<{ message?: { content?: string | null } }>;
      };

      if (!response.ok) {
        const error = new Error(body.error?.message || `Groq request failed (${response.status}).`) as Error & {
          status: number;
        };
        error.status = response.status;
        throw error;
      }

      const text = body.choices?.[0]?.message?.content;
      if (!text) {
        throw new Error('Groq returned an empty response.');
      }
      if (!isArraySchema) {
        return { text };
      }

      const parsed = JSON.parse(text) as { result?: unknown };
      if (!Array.isArray(parsed.result)) {
        throw new Error('Groq returned an invalid structured response.');
      }
      return { text: JSON.stringify(parsed.result) };
    } catch (err) {
      lastError = err;
      if (params.signal?.aborted) throw err;
      if (!isTransientAiError(err) || attempt === delays.length) {
        throw err;
      }
      await sleep(delays[attempt] + Math.floor(Math.random() * 250));
    }
  }
  throw lastError;
}

function handleAiError(err: unknown, context: string): never {
  console.error(`Groq AI Error (${context}):`, err);
  const message = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  if (
    message.includes('401') ||
    message.includes('403') ||
    message.includes('invalid_api_key') ||
    message.includes('GROQ_API_KEY')
  ) {
    throw new Error('AI service key is missing or invalid. Check GROQ_API_KEY in your .env file.');
  }
  if (message.includes('429') || message.includes('rate_limit')) {
    throw new Error('AI service rate limit reached. Please wait a moment and try again.');
  }
  if (message.includes('503') || message.includes('UNAVAILABLE') || message.includes('server_error')) {
    throw new Error(`AI service is temporarily busy during ${context}. Please retry in a few seconds.`);
  }
  if (typeof status === 'number' && status >= 400 && status < 500) {
    throw new Error(`Groq rejected the ${context} request (HTTP ${status}): ${message.slice(0, 240)}`);
  }

  const cause = err instanceof Error ? (err as Error & { cause?: unknown }).cause : undefined;
  const causeMessage = cause instanceof Error ? cause.message : '';
  if (/fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND/i.test(message)) {
    if (/certificate|TLS|SSL/i.test(causeMessage)) {
      throw new Error(`Could not connect to Groq during ${context} because TLS certificate validation failed.`);
    }
    throw new Error(`Could not reach the Groq API during ${context}. Check the server's outbound network connection.`);
  }

  throw new Error(`AI request failed during ${context}: ${message.slice(0, 240)}`);
}

export interface VerifiedInstitutionRecord {
  id: number;
  name: string;
  location: string;
  country: string;
  institutionType: string;
  tuitionAnnualUsd: number;
  acceptanceRate: number;
  minCgpa: number;
  requiredExams: string[];
  programs: string[];
  deadlines: Array<{ cycle: string; date: string; degree: string }>;
  scholarships: Array<{ name: string; amount: string; eligibility: string }>;
  verifiedSourceNote: string;
}

function getAdmissionCatalogSubset(
  profile: {
    programCategory?: string;
    preferredCourse: string;
    preferredLocation: string;
    examScores: string;
  },
  institutions: VerifiedInstitutionRecord[],
) {
  const programPatterns: Record<string, RegExp> = {
    ug_engineering: /\b(b\.?\s?tech|b\.?\s?e\.?|engineering|computer|technology|artificial intelligence|data science)\b/i,
    ug_medical: /\b(mbbs|bds|medicine|medical|dentistry)\b/i,
    ug_general: /\b(b\.?\s?sc|b\.?\s?a\.?|b\.?\s?com|bba|undergraduate|bachelor)\b/i,
    ug_law: /\b(llb|law|legal)\b/i,
    pg_engineering: /\b(m\.?\s?tech|m\.?\s?s\.?|m\.?\s?eng|master|engineering|computer|artificial intelligence|data science|robotics|informatics)\b/i,
    pg_science: /\b(m\.?\s?sc|mca|m\.?\s?a\.?|master|science|computer|data)\b/i,
    pg_management: /\b(mba|management|business|pgp|pgdm)\b/i,
    pg_medical: /\b(md|m\.?\s?s\.?|medical|medicine|surgery)\b/i,
    global_ms: /\b(m\.?\s?s\.?|m\.?\s?comp|master|m\.?\s?sc|graduate)\b/i,
  };
  const trackPattern = programPatterns[profile.programCategory || ''];
  const preferredTerms = profile.preferredCourse
    .toLowerCase()
    .match(/[a-z]{3,}/g)
    ?.filter((term) => !['and', 'for', 'the', 'with', 'research', 'degree'].includes(term)) ?? [];
  const examTerms = profile.examScores.match(/\b(?:GATE|JEE|NEET|CAT|XAT|CUET|CLAT|GRE|GMAT|IELTS|TOEFL|JAM|NIMCET|PGEE|BITSAT|MHT-CET|KCET|WBJEE|VITEEE|INI-CET)\b/gi) ?? [];
  const location = profile.preferredLocation.toLowerCase();

  const ranked = institutions.map((institution) => {
    const programsText = institution.programs.join(' ');
    const requiredExamsText = institution.requiredExams.join(' ');
    const trackMatch = Boolean(trackPattern?.test(programsText));
    const courseMatches = preferredTerms.filter((term) => programsText.toLowerCase().includes(term)).length;
    const examMatches = examTerms.filter((exam) => requiredExamsText.toLowerCase().includes(exam.toLowerCase())).length;
    const locationMatch =
      location.includes(institution.country.toLowerCase()) ||
      location.includes(institution.location.toLowerCase());
    const score = (trackMatch ? 10 : 0) + Math.min(courseMatches, 5) + examMatches * 4 + (locationMatch ? 2 : 0);

    return { institution, trackMatch, score };
  });
  const trackMatches = ranked.filter((candidate) => candidate.trackMatch);
  const candidates = (trackMatches.length > 0 ? trackMatches : ranked)
    .sort((a, b) => b.score - a.score || a.institution.id - b.institution.id)
    .slice(0, 12);

  return candidates.map(({ institution }) => ({
    name: institution.name,
    location: institution.location,
    country: institution.country,
    institutionType: institution.institutionType,
    tuitionAnnualUsd: institution.tuitionAnnualUsd,
    minCgpa: institution.minCgpa,
    requiredExams: institution.requiredExams.slice(0, 5),
    programs: institution.programs
      .filter((program) => !trackPattern || trackPattern.test(program))
      .slice(0, 4),
    deadlines: institution.deadlines.slice(0, 2),
    scholarships: institution.scholarships.slice(0, 2),
    verifiedSourceNote: institution.verifiedSourceNote.slice(0, 320),
  }));
}

export async function runAdmissionChatAI(
  userMessage: string,
  history: Array<{ role: string; message: string }>,
  verifiedInstitutions: VerifiedInstitutionRecord[],
) {
  try {
    const systemInstruction = `You are the Scholaris AI Admission Advisor.
You have access to the following VERIFIED institutional catalog from the platform database:
${JSON.stringify(verifiedInstitutions, null, 2)}

CRITICAL HONESTY & GROUNDING RULES:
1. NEVER invent or fabricate admission deadlines, tuition fees, minimum GPA cutoffs, acceptance rates, or scholarship amounts.
2. Whenever citing a specific university deadline, fee, GPA threshold, or scholarship from the catalog above, explicitly mark it as [Verified Database Fact].
3. When providing strategic guidance, essay tips, exam prep advice, or discussing universities outside the verified catalog, explicitly mark it as [AI Guidance] and advise the student to verify exact deadlines on the university's official admissions portal.
4. Keep responses concise, structured, and encouraging.`;

    const formattedHistory = history
      .slice(-8)
      .map((h) => `${h.role === 'user' ? 'Student' : 'Advisor'}: ${h.message}`)
      .join('\n');

    const prompt = formattedHistory
      ? `Previous conversation:\n${formattedHistory}\n\nStudent's new question: ${userMessage}`
      : `Student's question: ${userMessage}`;

    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Helpful, well-structured response clearly distinguishing [Verified Database Fact] from [AI Guidance].',
            },
            verifiedFactsUsed: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'List of verified institutional facts referenced from the database catalog.',
            },
            suggestedFollowUps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2-3 helpful follow-up questions the student can ask next.',
            },
          },
          required: ['reply', 'verifiedFactsUsed', 'suggestedFollowUps'],
        },
      },
    });

    return safeParseJson<{
      reply: string;
      verifiedFactsUsed: string[];
      suggestedFollowUps: string[];
    }>(response.text, '{}');
  } catch (err) {
    handleAiError(err, 'admission chat');
  }
}

export async function runAdmissionRecommendationsAI(
  profile: {
    programCategory?: string;
    qualification: string;
    cgpa: number;
    academicScoreLabel?: string;
    preferredCourse: string;
    preferredLocation: string;
    budgetUsd: number;
    budgetInr?: number;
    examScores: string;
    structuredExams?: Record<string, string>;
  },
  verifiedInstitutions: VerifiedInstitutionRecord[],
) {
  try {
    const catalogSubset = getAdmissionCatalogSubset(profile, verifiedInstitutions);
    const response = await generateWithRetry({
      model: GROQ_MODEL,
      maxCompletionTokens: 2500,
      contents: `Student Profile:\n${JSON.stringify(profile)}\n\nVerified Institutions Catalog:\n${JSON.stringify(catalogSubset)}\n\nEvaluate which TOP institutions from the Verified Institutions Catalog the student is GENUINELY ELIGIBLE for based on their selected course level (${profile.programCategory || 'general'}), academic marks (${profile.academicScoreLabel || profile.cgpa}), budget, and exact entrance exam scores (${profile.examScores}).

CRITICAL RULES:
1. ONLY return TOP institutions where the student is ELIGIBLE right now with their entered marks and exam scores (eligibilityStatus MUST be "Eligible").
2. STRICTLY EXCLUDE any "Reach" or ineligible colleges (for example: if JEE Advanced is empty, do NOT include IITs for B.Tech; if NEET score/CGPA/budget falls short of the college criteria, do NOT include it).
3. Return up to the TOP 10 highest-ranked eligible colleges (aim for 8 to 10 when eligible options exist), ordered from #1 best prestige & marks fit downward.
4. For each eligible college, provide:
   - criteriaMarks: exact minimum board/CGPA & entrance exam score cutoff criteria (e.g. "12th PCM >= 75%; JEE Main >= 97.5 %ile")
   - likelyPercentage: realistic integer (60 to 98) representing admission likelihood % for the student's entered marks
   - bestForMarks: short concise headline explaining why this college is best for the student's exact marks/score (e.g. "Top NIT CSE/AI value for 98.2 %ile JEE Main")
   - counsellingPortal: official portal (e.g. "JoSAA / CSAB", "MHT-CET CAP Cell", "COAP / CCMT", "MCC NEET")
   - tuitionDisplay: INR fee from verifiedSourceNote for Indian universities (e.g. "~₹1,48,000/yr") or USD fee for global universities.
   - Never invent exact future round dates or unverified cutoffs outside the catalog.`,
      config: {
        systemInstruction:
          'You are an expert Indian & Global University Admissions Evaluator. Return ONLY the top 10 Eligible colleges where the student genuinely meets the academic marks, exam route, and budget criteria. Strictly exclude Reach or ineligible colleges.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              institutionName: { type: Type.STRING },
              location: { type: Type.STRING },
              program: { type: Type.STRING },
              tuitionAnnualUsd: { type: Type.INTEGER },
              tuitionDisplay: { type: Type.STRING, description: 'Clear fee string, e.g. ~₹2,68,000/yr or $38,500/yr' },
              requiredExamMatch: { type: Type.STRING, description: 'Exam & counselling portal required for this program' },
              counsellingPortal: { type: Type.STRING, description: 'Official admissions/counselling portal name' },
              criteriaMarks: { type: Type.STRING, description: 'Minimum board % / CGPA and exam cutoff criteria' },
              likelyPercentage: { type: Type.INTEGER, description: 'Realistic admission likelihood percentage (60-98) for the student marks' },
              bestForMarks: { type: Type.STRING, description: 'Why this college is best for the student exact marks/score' },
              eligibilityStatus: { type: Type.STRING, description: 'Must be Eligible' },
              verifiedFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
              aiAdvisoryNote: { type: Type.STRING },
              deadlines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    cycle: { type: Type.STRING },
                    date: { type: Type.STRING },
                    degree: { type: Type.STRING },
                  },
                  required: ['cycle', 'date', 'degree'],
                },
              },
              scholarships: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    amount: { type: Type.STRING },
                    eligibility: { type: Type.STRING },
                  },
                  required: ['name', 'amount', 'eligibility'],
                },
              },
            },
            required: [
              'institutionName',
              'location',
              'program',
              'tuitionAnnualUsd',
              'tuitionDisplay',
              'requiredExamMatch',
              'counsellingPortal',
              'criteriaMarks',
              'likelyPercentage',
              'bestForMarks',
              'eligibilityStatus',
              'verifiedFacts',
              'aiAdvisoryNote',
              'deadlines',
              'scholarships',
            ],
          },
        },
      },
    });
    const parsed = safeParseJson<
      Array<{
        institutionName: string;
        location: string;
        program: string;
        tuitionAnnualUsd: number;
        tuitionDisplay: string;
        requiredExamMatch: string;
        counsellingPortal: string;
        criteriaMarks: string;
        likelyPercentage: number;
        bestForMarks: string;
        eligibilityStatus: 'Eligible' | 'Competitive' | 'Reach';
        verifiedFacts: string[];
        aiAdvisoryNote: string;
        deadlines: Array<{ cycle: string; date: string; degree: string }>;
        scholarships: Array<{ name: string; amount: string; eligibility: string }>;
      }>
    >(response.text, '[]');

    const eligibleOnly = parsed.filter((item) => item.eligibilityStatus !== 'Reach');
    const strictEligible = eligibleOnly.filter((item) => item.eligibilityStatus === 'Eligible');
    return (strictEligible.length > 0 ? strictEligible : eligibleOnly)
      .map((item) => ({
        ...item,
        eligibilityStatus: 'Eligible' as const,
        likelyPercentage: Math.min(99, Math.max(55, Number(item.likelyPercentage) || 82)),
      }))
      .sort((a, b) => b.likelyPercentage - a.likelyPercentage)
      .slice(0, 10);
  } catch (err) {
    handleAiError(err, 'admission recommendations');
  }
}

export interface LiveCollegeCard {
  institutionName: string;
  location: string;
  program: string;
  tuitionDisplay: string;
  requiredExamMatch: string;
  criteriaMarks: string;
  likelyPercentage: number;
  bestForMarks: string;
  eligibilityStatus: 'Eligible' | 'Competitive' | 'Reach';
  verifiedFacts: string[];
  counsellingPortal: string;
  aiAdvisoryNote: string;
  sourceTag: 'AI suggestions';
}

export async function runLiveIndianUniversitySearchAI(params: {
  query: string;
  programCategory?: string;
  examScores?: string;
  location?: string;
  budgetInr?: number;
}): Promise<{
  summary: string;
  answer: string;
  colleges: LiveCollegeCard[];
  sources: Array<{ title: string; uri: string }>;
  isLiveWebGrounded: boolean;
}> {
  const hasExamFilter = Boolean(params.examScores && params.examScores.trim());
  const prompt = `Suggest Indian universities and colleges that may fit this query. You do not have live web access, so do not claim that any information is verified:
Query: "${params.query}"
${params.programCategory ? `Target Course Field: ${params.programCategory}` : ''}
${params.examScores ? `Candidate Exam Scores: ${params.examScores}` : ''}
${params.location ? `Preferred State/Location in India: ${params.location}` : ''}
${params.budgetInr ? `Max Annual Tuition Budget: ₹${params.budgetInr.toLocaleString('en-IN')}/year` : ''}

CRITICAL RULES:
- Return up to 8 potentially relevant colleges, considering the student's marks${hasExamFilter ? ` and exam scores (${params.examScores})` : ''}.
- Do not guarantee eligibility or invent verified facts, current cutoffs, deadlines, or fees.
- Return eligibilityStatus as "Competitive" for every suggestion and verifiedFacts as an empty array.
- Treat chances and fee amounts as rough estimates and tell the student to confirm them with official sources.
- Rank them from best potential fit downward.
- Return JSON with:
  - summary: 1-2 sentence overview of the top eligible colleges & counselling routes.
  - colleges: array of objects, each with:
    - institutionName: official university/college name
    - location: City, State (India)
    - program: specific degree & specialization
    - tuitionDisplay: realistic annual tuition in INR (e.g. "~₹1,48,000/yr")
    - requiredExamMatch: accepted entrance exam(s)
    - criteriaMarks: minimum board % / CGPA & entrance cutoff requirement (e.g. "12th PCM >= 45%; MHT-CET >= 98.5 %ile")
    - likelyPercentage: integer (0 to 100) representing a rough, non-guaranteed fit estimate
    - bestForMarks: concise highlight explaining why this college is best for that score/marks
    - eligibilityStatus: "Competitive"
    - verifiedFacts: empty array
    - counsellingPortal: official counselling portal name (e.g. "JoSAA / CSAB", "MHT-CET CAP Cell", "MCC NEET")
    - aiAdvisoryNote: 1-2 sentence honest guidance reminding the student to check current round-wise cutoffs on the official portal.`;

  const normalizeCards = (
    rawColleges: Array<Partial<LiveCollegeCard>> | undefined,
  ): LiveCollegeCard[] =>
    (Array.isArray(rawColleges) ? rawColleges : [])
      .filter((c) => Boolean(c && c.institutionName))
      .map((c) => ({
        institutionName: String(c.institutionName || '').trim(),
        location: String(c.location || 'India').trim(),
        program: String(c.program || 'Degree Program').trim(),
        tuitionDisplay: String(c.tuitionDisplay || 'Check official fee structure').trim(),
        requiredExamMatch: String(c.requiredExamMatch || 'Entrance Exam / Merit').trim(),
        criteriaMarks: String(c.criteriaMarks || c.verifiedFacts?.[0] || 'Check official eligibility marks').trim(),
        likelyPercentage: Math.min(100, Math.max(0, Number(c.likelyPercentage) || 0)),
        bestForMarks: String(c.bestForMarks || 'Strong top-tier fit for your current score band').trim(),
        eligibilityStatus: 'Competitive' as const,
        verifiedFacts: [],
        counsellingPortal: String(c.counsellingPortal || 'Official University Portal').trim(),
        aiAdvisoryNote: String(
          `${c.aiAdvisoryNote || 'Compare your qualifications against the official admission requirements.'} This is AI-generated guidance, not verified admission information; confirm cutoffs, fees, and eligibility on the official portal.`,
        ).trim(),
        sourceTag: 'AI suggestions' as const,
      }))
      .sort((a, b) => b.likelyPercentage - a.likelyPercentage)
      .slice(0, 10);

  try {
    const fallbackResponse = await generateWithRetry({
      model: GROQ_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are an Indian higher-education admissions advisor. Give potential matches only; do not claim eligibility or current facts are verified. Treat cutoffs, chance estimates, and fees as uncertain and tell the student to verify them on official portals.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            colleges: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  institutionName: { type: Type.STRING },
                  location: { type: Type.STRING },
                  program: { type: Type.STRING },
                  tuitionDisplay: { type: Type.STRING },
                  requiredExamMatch: { type: Type.STRING },
                  criteriaMarks: { type: Type.STRING },
                  likelyPercentage: { type: Type.INTEGER },
                  bestForMarks: { type: Type.STRING },
                  eligibilityStatus: { type: Type.STRING, description: 'Competitive' },
                  verifiedFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  counsellingPortal: { type: Type.STRING },
                  aiAdvisoryNote: { type: Type.STRING },
                },
                required: [
                  'institutionName',
                  'location',
                  'program',
                  'tuitionDisplay',
                  'requiredExamMatch',
                  'criteriaMarks',
                  'likelyPercentage',
                  'bestForMarks',
                  'eligibilityStatus',
                  'verifiedFacts',
                  'counsellingPortal',
                  'aiAdvisoryNote',
                ],
              },
            },
          },
          required: ['summary', 'colleges'],
        },
      },
    });
    const parsed = safeParseJson<{ summary?: string; colleges?: Array<Partial<LiveCollegeCard>> }>(
      fallbackResponse.text,
      '{}',
    );
    const cards = normalizeCards(parsed.colleges);
    return {
      summary: (parsed.summary || 'AI-generated potential matches. Verify eligibility, cutoffs, and fees on official portals.').trim(),
      answer: (parsed.summary || '').trim(),
      colleges: cards,
      sources: [] as Array<{ title: string; uri: string }>,
      isLiveWebGrounded: false,
    };
  } catch (err) {
    handleAiError(err, 'Indian university lookup');
  }
}

export async function runPerformanceImprovementAI(
  studentName: string,
  predictionSummary: {
    predictedScoreRange: string;
    riskLevel: string;
    atRiskSubjects: Array<{ courseCode: string; courseTitle: string; currentAverage: number; attendancePct: number }>;
    contributingFactors: Array<{ factor: string; value: string; direction: string }>;
  },
) {
  try {
    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Student: ${studentName}\nPrediction Context:\n${JSON.stringify(predictionSummary, null, 2)}\n\nGenerate 4 concrete, actionable, non-generic study and attendance improvement steps tailored to these metrics. Never claim the prediction is guaranteed.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['recommendations'],
        },
      },
    });
    const parsed = safeParseJson<{ recommendations?: string[] }>(response.text, '{}');
    return parsed.recommendations || [];
  } catch (err) {
    handleAiError(err, 'performance recommendations');
  }
}

export async function runResumeAnalysisAI(params: {
  resumeText?: string;
  targetRole: string;
  jobDescription: string;
}) {
  try {
    const promptText = `Analyze this resume for the target role: "${params.targetRole}".
${params.jobDescription ? `Target Job Description:\n${params.jobDescription}` : 'No specific job description provided; evaluate against industry standards for the target role.'}

Provide:
- Realistic ATS compatibility score (0-100) — remember ATS compatibility estimates formatting & keyword alignment and NEVER guarantees interview selection.
- Job description match score (0-100).
- Readability score (0-100) and Structure score (0-100).
- Extracted technical skills, soft skills, missing skills for target role, missing important resume sections, grammar/readability issues, concrete bullet-point improvement recommendations, 2-3 recommended portfolio projects, and suggested certifications.
- If a PDF was attached, also extract the plain text content into extractedText.`;

    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `${promptText}\n\nResume Content:\n${params.resumeText || ''}`,
      config: {
        systemInstruction:
          'You are an expert technical recruiter and ATS curriculum vitae analyst. Be objective, constructive, and honest. Never claim an ATS score guarantees selection.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            extractedText: { type: Type.STRING },
            atsCompatibilityScore: { type: Type.INTEGER },
            jobMatchScore: { type: Type.INTEGER },
            readabilityScore: { type: Type.INTEGER },
            structureScore: { type: Type.INTEGER },
            technicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            softSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingSections: { type: Type.ARRAY, items: { type: Type.STRING } },
            grammarIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendedProjects: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ['title', 'description'],
              },
            },
            suggestedCertifications: { type: Type.ARRAY, items: { type: Type.STRING } },
            summary: { type: Type.STRING },
          },
          required: [
            'atsCompatibilityScore',
            'jobMatchScore',
            'readabilityScore',
            'structureScore',
            'technicalSkills',
            'softSkills',
            'missingSkills',
            'missingSections',
            'grammarIssues',
            'recommendations',
            'recommendedProjects',
            'suggestedCertifications',
            'summary',
          ],
        },
      },
    });
    return safeParseJson<{
      extractedText?: string;
      atsCompatibilityScore?: number;
      jobMatchScore?: number;
      readabilityScore?: number;
      structureScore?: number;
      technicalSkills?: string[];
      softSkills?: string[];
      missingSkills?: string[];
      missingSections?: string[];
      grammarIssues?: string[];
      recommendations?: string[];
      recommendedProjects?: Array<{ title: string; description: string }>;
      suggestedCertifications?: string[];
      summary?: string;
    }>(response.text, '{}');
  } catch (err) {
    handleAiError(err, 'resume analysis');
  }
}

export async function runCareerRecommendationsAI(profileInput: {
  academicBackground: string;
  skills: string[];
  interests: string[];
  preferredIndustries: string[];
  careerGoals: string;
  strengths: string[];
  workEnvironment: string;
}) {
  try {
    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Student Career Profile:\n${JSON.stringify(profileInput, null, 2)}\n\nRecommend 4 distinct, well-suited career paths with rich analytical breakdown so the student can compare options side-by-side.`,
      config: {
        systemInstruction:
          'You are a senior career strategist and university placement advisor. Provide realistic, actionable career recommendations grounded in the student profile.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              roleTitle: { type: Type.STRING },
              careerPath: { type: Type.STRING },
              fitScore: { type: Type.INTEGER },
              whyItMatches: { type: Type.STRING },
              possessedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
              skillsToImprove: { type: Type.ARRAY, items: { type: Type.STRING } },
              requiredTechnicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
              requiredSoftSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
              certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedProjects: { type: Type.ARRAY, items: { type: Type.STRING } },
              industryOpportunities: { type: Type.STRING },
              careerProgression: { type: Type.ARRAY, items: { type: Type.STRING } },
              nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'roleTitle',
              'careerPath',
              'fitScore',
              'whyItMatches',
              'possessedSkills',
              'skillsToImprove',
              'requiredTechnicalSkills',
              'requiredSoftSkills',
              'certifications',
              'recommendedProjects',
              'industryOpportunities',
              'careerProgression',
              'nextSteps',
            ],
          },
        },
      },
    });
    return safeParseJson<
      Array<{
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
      }>
    >(response.text, '[]');
  } catch (err) {
    handleAiError(err, 'career recommendations');
  }
}

export async function runLearningPathAI(params: {
  targetGoal: string;
  currentSkills: string[];
  weeklyHours: number;
  experienceLevel: string;
}) {
  try {
    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Generate a structured 6-stage personalized learning path for goal: "${params.targetGoal}".
Current Skills: ${params.currentSkills.join(', ') || 'Beginner fundamentals'}
Experience Level: ${params.experienceLevel}
Available Study Time: ${params.weeklyHours} hours/week.

Each stage must have: logical sequence, learning objectives, specific topics, estimated hours, recommended real-world resources (books/courses/docs), one practical hands-on assignment, and 2 multiple-choice practice quiz questions with explanations.`,
      config: {
        systemInstruction:
          'You are an expert curriculum architect. Create logically sequenced, practical, industry-aligned learning stages.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            modules: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stepOrder: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
                  topics: { type: Type.ARRAY, items: { type: Type.STRING } },
                  estimatedHours: { type: Type.INTEGER },
                  resources: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        type: { type: Type.STRING },
                        provider: { type: Type.STRING },
                      },
                      required: ['title', 'type', 'provider'],
                    },
                  },
                  assignmentTask: { type: Type.STRING },
                  quizQuestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        question: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctIndex: { type: Type.INTEGER },
                        explanation: { type: Type.STRING },
                      },
                      required: ['question', 'options', 'correctIndex', 'explanation'],
                    },
                  },
                },
                required: [
                  'stepOrder',
                  'title',
                  'objectives',
                  'topics',
                  'estimatedHours',
                  'resources',
                  'assignmentTask',
                  'quizQuestions',
                ],
              },
            },
          },
          required: ['summary', 'modules'],
        },
      },
    });
    return safeParseJson<{
      summary: string;
      modules: Array<{
        stepOrder: number;
        title: string;
        objectives: string[];
        topics: string[];
        estimatedHours: number;
        resources: Array<{ title: string; type: string; provider: string }>;
        assignmentTask: string;
        quizQuestions: Array<{ question: string; options: string[]; correctIndex: number; explanation: string }>;
      }>;
    }>(response.text, '{}');
  } catch (err) {
    handleAiError(err, 'learning path generation');
  }
}

export async function runInterviewQuestionsAI(params: {
  targetRole: string;
  difficulty: string;
  interviewType: string;
  questionCount?: number;
}) {
  try {
    const count = params.questionCount ?? 4;
    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Generate ${count} realistic ${params.difficulty}-level ${params.interviewType} interview questions for a "${params.targetRole}" candidate. Include key ideal rubric points for evaluating the answer.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              questionOrder: { type: Type.INTEGER },
              category: { type: Type.STRING },
              questionText: { type: Type.STRING },
              idealPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['questionOrder', 'category', 'questionText', 'idealPoints'],
          },
        },
      },
    });
    return safeParseJson<
      Array<{
        questionOrder: number;
        category: string;
        questionText: string;
        idealPoints: string[];
      }>
    >(response.text, '[]');
  } catch (err) {
    handleAiError(err, 'interview question generation');
  }
}

export async function runInterviewEvaluationAI(params: {
  targetRole: string;
  difficulty: string;
  questionText: string;
  idealPoints: string[];
  answerText: string;
  signal?: AbortSignal;
}) {
  try {
    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Target Role: ${params.targetRole} (${params.difficulty})
Question: ${params.questionText}
Ideal Rubric Points: ${params.idealPoints.join('; ')}
Candidate's Answer: ${params.answerText}

Evaluate the answer on a 0-100 scale across 6 dimensions: relevance, technicalAccuracy, clarity, communication, problemSolving, structure.
Provide:
1. feedback: detailed written critique highlighting strengths and gaps.
2. spokenReview: 2 to 3 natural, plain-English spoken sentences (no markdown or bullets) telling the candidate directly how their answer was and 1-2 specific improvements to make next time.
3. improvedAnswerExample: a concrete stronger rewrite using STAR or structured technical framing.
4. followUpQuestion: one sharp follow-up interviewer question.`,
      signal: params.signal,
      config: {
        systemInstruction:
          'You are a rigorous yet supportive senior hiring manager conducting a mock interview evaluation.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scores: {
              type: Type.OBJECT,
              properties: {
                relevance: { type: Type.INTEGER },
                technicalAccuracy: { type: Type.INTEGER },
                clarity: { type: Type.INTEGER },
                communication: { type: Type.INTEGER },
                problemSolving: { type: Type.INTEGER },
                structure: { type: Type.INTEGER },
              },
              required: [
                'relevance',
                'technicalAccuracy',
                'clarity',
                'communication',
                'problemSolving',
                'structure',
              ],
            },
            feedback: { type: Type.STRING },
            spokenReview: {
              type: Type.STRING,
              description: '2-3 crisp spoken sentences summarizing how the answer was and concrete improvements, plain text without markdown.',
            },
            improvedAnswerExample: { type: Type.STRING },
            followUpQuestion: { type: Type.STRING },
          },
          required: ['scores', 'feedback', 'spokenReview', 'improvedAnswerExample', 'followUpQuestion'],
        },
      },
    });
    return safeParseJson<{
      scores: {
        relevance: number;
        technicalAccuracy: number;
        clarity: number;
        communication: number;
        problemSolving: number;
        structure: number;
      };
      feedback: string;
      spokenReview?: string;
      improvedAnswerExample: string;
      followUpQuestion: string;
    }>(response.text, '{}');
  } catch (err) {
    if (params.signal?.aborted) throw err;
    handleAiError(err, 'interview answer evaluation');
  }
}

export type VoiceNavTab =
  | 'dashboard'
  | 'admission'
  | 'students'
  | 'quizzes'
  | 'practice'
  | 'performance'
  | 'resume'
  | 'career'
  | 'learning'
  | 'interview'
  | 'settings';

import type { VoiceActionTab, VoiceActionValue } from '../types/voice.ts';

const VALID_NAV_TABS: ReadonlySet<string> = new Set([
  'dashboard',
  'admission',
  'students',
  'quizzes',
  'practice',
  'performance',
  'resume',
  'career',
  'learning',
  'interview',
  'settings',
]);

const VALID_VOICE_OPERATIONS: Record<VoiceActionTab, ReadonlySet<string>> = {
  dashboard: new Set(),
  admission: new Set(['match', 'lookup', 'chat']),
  students: new Set(['record_attendance', 'record_marks', 'create_course', 'update_student']),
  quizzes: new Set(['create']),
  practice: new Set(['generate']),
  performance: new Set(['predict']),
  resume: new Set(['analyze']),
  career: new Set(['generate']),
  learning: new Set(['generate', 'update_progress']),
  interview: new Set(['start']),
  settings: new Set(['update_profile']),
};

function isVoiceActionTab(value: string): value is VoiceActionTab {
  return value === 'dashboard' ||
    value === 'admission' ||
    value === 'students' ||
    value === 'quizzes' ||
    value === 'practice' ||
    value === 'performance' ||
    value === 'resume' ||
    value === 'career' ||
    value === 'learning' ||
    value === 'interview' ||
    value === 'settings';
}

function normalizeVoiceActionValue(value: unknown, depth = 0): VoiceActionValue | undefined {
  if (depth > 4) return undefined;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value === null
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    const items: VoiceActionValue[] = [];
    for (const item of value) {
      const normalized = normalizeVoiceActionValue(item, depth + 1);
      if (normalized === undefined) return undefined;
      items.push(normalized);
    }
    return items;
  }
  if (typeof value === 'object') {
    const fields: Record<string, VoiceActionValue> = {};
    for (const [key, nestedValue] of Object.entries(value)) {
      const normalized = normalizeVoiceActionValue(nestedValue, depth + 1);
      if (normalized === undefined) return undefined;
      fields[key] = normalized;
    }
    return fields;
  }
  return undefined;
}

const REQUIRED_VOICE_FIELDS: Record<string, string[]> = {
  'admission.match': ['programCategory', 'qualification', 'preferredCourse', 'cgpa'],
  'admission.lookup': ['query'],
  'admission.chat': ['query'],
  'students.record_attendance': ['attendanceDate', 'attendanceStatus'],
  'students.record_marks': ['assessmentTitle', 'score'],
  'students.create_course': ['courseCode', 'courseTitle', 'department'],
  'students.update_student': [],
  'quizzes.create': ['title', 'topic', 'questionCount'],
  'practice.generate': ['subject', 'questionCount'],
  'performance.predict': [],
  'resume.analyze': ['targetRole', 'resumeText'],
  'career.generate': ['academicBackground', 'skillsText', 'interestsText'],
  'learning.generate': ['targetGoal'],
  'learning.update_progress': ['moduleName'],
  'interview.start': ['targetRole'],
  'settings.update_profile': [],
};

function normalizeVoiceAction(raw: {
  targetTab?: string;
  operation?: string;
  summary?: string;
  fields?: Record<string, unknown>;
} | undefined, userRole: string) {
  if (!raw || userRole === 'developer') return null;
  const rawTargetTab = (raw.targetTab || '').trim();
  if (!isVoiceActionTab(rawTargetTab)) return null;
  const targetTab = rawTargetTab;
  const operation = (raw.operation || '').trim().toLowerCase();
  if (!VALID_VOICE_OPERATIONS[targetTab]?.has(operation)) return null;

  const fields: Record<string, VoiceActionValue> = {};
  for (const [key, value] of Object.entries(raw.fields || {})) {
    const normalized = normalizeVoiceActionValue(value);
    if (typeof normalized === 'string') {
      fields[key] = normalized.slice(0, key === 'resumeText' ? 10000 : 1000);
    } else if (normalized !== undefined) {
      fields[key] = normalized;
    }
  }

  const requiredFields = REQUIRED_VOICE_FIELDS[`${targetTab}.${operation}`] || [];
  if (requiredFields.some((field) => fields[field] === undefined || fields[field] === null || fields[field] === '')) {
    return null;
  }
  const hasStudent = typeof fields['studentId'] === 'number' || typeof fields['studentName'] === 'string';
  const hasCourse = typeof fields['courseId'] === 'number' || typeof fields['courseName'] === 'string';
  if (
    (targetTab === 'students' &&
      ['record_attendance', 'record_marks'].includes(operation) &&
      (!hasStudent || !hasCourse)) ||
    (targetTab === 'students' && operation === 'update_student' && userRole !== 'student' && !hasStudent) ||
    (targetTab === 'quizzes' && operation === 'create' && !hasCourse) ||
    (targetTab === 'performance' && operation === 'predict' && userRole !== 'student' && !hasStudent)
  ) {
    return null;
  }
  if (
    targetTab === 'students' &&
    operation === 'update_student' &&
    !['cgpa', 'semester', 'targetCareer', 'department'].some((field) => fields[field] !== undefined)
  ) {
    return null;
  }
  if (
    ((targetTab === 'students' && ['record_attendance', 'record_marks'].includes(operation)) ||
      (targetTab === 'quizzes' && operation === 'create')) &&
    userRole !== 'faculty' &&
    userRole !== 'admin'
  ) {
    return null;
  }
  if (targetTab === 'students' && operation === 'create_course' && userRole !== 'admin') {
    return null;
  }
  if (
    targetTab === 'practice' &&
    operation === 'generate' &&
    (typeof fields['questionCount'] !== 'number' ||
      !Number.isInteger(fields['questionCount']) ||
      fields['questionCount'] < 5 ||
      fields['questionCount'] > 20)
  ) {
    return null;
  }
  if (
    targetTab === 'learning' &&
    operation === 'generate' &&
    fields['weeklyHours'] !== undefined &&
    (typeof fields['weeklyHours'] !== 'number' ||
      fields['weeklyHours'] < 2 ||
      fields['weeklyHours'] > 50)
  ) {
    return null;
  }
  if (
    targetTab === 'learning' &&
    operation === 'update_progress' &&
    fields['status'] === undefined &&
    fields['progressPercent'] === undefined
  ) {
    return null;
  }
  if (
    targetTab === 'learning' &&
    operation === 'update_progress' &&
    typeof fields['progressPercent'] === 'number' &&
    (fields['progressPercent'] < 0 || fields['progressPercent'] > 100)
  ) {
    return null;
  }
  if (
    targetTab === 'resume' &&
    operation === 'analyze' &&
    typeof fields['resumeText'] === 'string' &&
    fields['resumeText'].trim().length < 40
  ) {
    return null;
  }
  if (
    targetTab === 'quizzes' &&
    operation === 'create' &&
    (typeof fields['questionCount'] !== 'number' ||
      !Number.isInteger(fields['questionCount']) ||
      fields['questionCount'] < 1 ||
      fields['questionCount'] > 20)
  ) {
    return null;
  }
  if (operation === 'update_profile' && Object.keys(fields).length === 0) return null;

  return {
    targetTab,
    operation,
    summary: (raw.summary || '').trim().slice(0, 300),
    fields,
  };
}

export async function runVoiceAssistantAI(params: {
  message: string;
  activeTab: string;
  pageContext?: string;
  userRole: string;
  userName: string;
  userDepartment: string | null;
  history: Array<{ role: string; message: string }>;
  verifiedInstitutions: VerifiedInstitutionRecord[];
  academicSnapshot?: Record<string, unknown>;
}) {
  try {
    const admissionIntent =
      params.activeTab === 'admission' ||
      /\b(admission|college|university|universities|percentile|cutoff|scholarship|tuition|fees?|eligib(?:le|ility)|entrance|exam|jee|neet|gate|cat|cuet|clat|iit|nit|iiit)\b/i.test(
        params.message,
      );
    const queryTerms = (params.message.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(
      (term) =>
        ![
          'admission',
          'admissions',
          'college',
          'colleges',
          'university',
          'universities',
          'percentile',
          'cutoff',
          'scholarship',
          'tuition',
          'fee',
          'fees',
          'eligible',
          'eligibility',
          'entrance',
          'exam',
          'exams',
          'which',
          'what',
          'where',
          'should',
          'best',
          'with',
          'from',
          'have',
        ].includes(term),
    );
    const matchedInstitutions = params.verifiedInstitutions.filter((institution) => {
      const searchableFields = [
        institution.name,
        institution.location,
        institution.country,
        ...institution.programs,
        ...institution.requiredExams,
      ]
        .join(' ')
        .toLowerCase();
      return queryTerms.some((term) => searchableFields.includes(term));
    });
    const institutionContext = admissionIntent
      ? (matchedInstitutions.length > 0 ? matchedInstitutions : params.verifiedInstitutions)
          .slice(0, 12)
          .map((institution) => ({
            name: institution.name,
            location: institution.location,
            country: institution.country,
            tuitionAnnualUsd: institution.tuitionAnnualUsd,
            minCgpa: institution.minCgpa,
            requiredExams: institution.requiredExams.slice(0, 4),
            programs: institution.programs.slice(0, 4),
            deadlines: institution.deadlines.slice(0, 2),
            scholarships: institution.scholarships.slice(0, 1),
            verifiedSourceNote: institution.verifiedSourceNote.slice(0, 240),
          }))
      : [];

    const tabCatalog = [
      { id: 'dashboard', label: 'Dashboard', purpose: 'Platform overview, personal metrics, shortcuts to every module' },
      { id: 'admission', label: 'AI Admission Assistant', purpose: 'College admissions chat, 49 Indian & global university directory, exam matcher (JEE/CET/NEET/GATE/CUET/CAT/CLAT), top 10 eligible colleges, Excel export' },
      { id: 'students', label: 'Student Management', purpose: 'Attendance, marks, courses, assignments, faculty remarks, admin institutional controls' },
      { id: 'quizzes', label: 'Quizzes & Attendance', purpose: 'Faculty create and start/stop live quizzes, mark class attendance, view quiz results and cohort reports; students appear for active quizzes and review scores' },
      { id: 'practice', label: 'Practice Tests', purpose: 'AI-generated randomized practice quizzes (5 to 20 questions) on any subject entered by the student with instant explanations' },
      { id: 'performance', label: 'Performance Prediction', purpose: 'Random Forest ML score & GPA forecast, academic risk levels, subject-by-subject breakdown, study tips' },
      { id: 'resume', label: 'Resume Analyzer', purpose: 'Upload PDF/DOCX/text resumes, ATS compatibility score, job match, skill gaps, resume improvement edits' },
      { id: 'career', label: 'Career Recommendations', purpose: 'AI career role matching, fit scores, skill gap analysis, career progression roadmaps' },
      { id: 'learning', label: 'Learning Paths', purpose: 'Personalized multi-stage study roadmap, resources, assignments, and quizzes' },
      { id: 'interview', label: 'Interview Preparation', purpose: 'Offline & Live Voice AI mock technical and behavioral interviews, voice/text practice, STAR rubric scoring and improvements' },
      { id: 'settings', label: 'Settings', purpose: 'Profile management, password reset, notification alerts, light/dark theme switch' },
    ];

    const systemInstruction = `You are the Scholaris Voice AI Assistant embedded across the entire Scholaris Education & Career Intelligence Platform.
Your answers are SPOKEN ALOUD via voice synthesis, so keep every reply natural, clear, direct, and concise (2 to 5 sentences in plain spoken English with NO markdown asterisks, NO bullet points, NO hashtags, and NO URLs).

CURRENT USER & LIVE TAB CONTEXT:
- Name: ${params.userName}
- Role: ${params.userRole}
- Department: ${params.userDepartment || 'General'}
- Currently viewing tab: ${params.activeTab}
- Live visible content on the user's current screen (${params.activeTab} tab):
${(params.pageContext || 'Not captured').slice(0, 2800)}

COMPLETE SAVED PLATFORM SNAPSHOT (ALL TABS — Admissions, Attendance/Grades, ML Performance, Resume ATS, Careers, Learning Paths, Interviews):
${JSON.stringify(params.academicSnapshot ?? {})}

AVAILABLE PLATFORM TABS FOR NAVIGATION:
${JSON.stringify(tabCatalog)}

SELECTED VERIFIED INSTITUTIONS (only supplied for admission-related questions; this may be a subset):
${JSON.stringify(institutionContext)}

RULES:
1. TAB SUMMARIZATION & AWARENESS: You know what is inside EVERY tab in Scholaris. If the user says "summarize", "summarize this tab", "what is on my screen", or asks about their data in ANY module (e.g., their resume ATS score, matched eligible colleges, ML performance prediction, attendance, career fit, learning path progress, or mock interview scores), summarize the actual numbers, names, and insights from the live visible tab content and saved platform snapshot clearly.
2. PERCENTILE / SCORE -> BEST COLLEGE QUESTIONS: If the user asks score-based college questions such as "I have 91 percentile, which is the best college?" or "I scored 620 in NEET / 650 in GATE, where should I apply?", give concrete, helpful, realistic recommendations using the Verified Institutions Catalog AND general Indian admission pathways (covering JEE Main home-state NITs/IIITs via CSAB, MHT-CET/KCET/WBJEE CAP rounds, BITSAT/VIT/Manipal/COEP/VJTI, GATE COAP/CCMT, NEET MCC, etc.), naming the best realistic options for that exact percentile/score, approximate fees, and counselling portal. Ask or clarify exam type briefly only if needed, AFTER giving top actionable suggestions immediately!
3. ANSWER EVERY TYPE OF QUESTION: Answer any question the user asks—admissions, percentiles/cutoffs, tab summaries, coding, ML concepts, resume edits, career advice, study plans, interview tips, or general academic questions—accurately and helpfully without refusing normal queries.
4. VERIFIED DATA INTEGRITY: When citing figures from the Verified Institutions Catalog or user snapshot, stick to accurate numbers and never fabricate fake personal grades not present in the snapshot.
5. TAB SWITCHING: If the user asks to open/switch/go to a tab OR explicitly asks to start a tool on another tab (e.g., "open resume analyzer", "open live mock interview", "take me to admissions", "show my attendance", "go to dashboard"), set targetTab to that exact tab ID and confirm naturally. Otherwise set targetTab to "".
6. VOICE FORM ACTIONS: Help users prepare create, edit, lookup, and generation actions in the tabs. The app will read the proposed changes back and will only perform them after the user explicitly confirms. Never perform delete, ban, account-role change, credential change, publish/activate/stop, or other destructive/security-sensitive actions by voice. Never invent student IDs, scores, dates, course IDs, profile values, or exam results. For an incomplete request, ask one concise follow-up question and leave voiceAction.targetTab, operation, and summary empty.
7. ACTIONS YOU MAY PROPOSE (only after all required values are known):
- admission: "match" requires programCategory, qualification, preferredCourse, and cgpa from the user's saved profile or explicit answer; "lookup" and "chat" require query. Optional fields: academicScoreLabel, examScores, preferredLocation, budgetInr, budgetUsd, includeLiveWebSearch. Never invent grades.
- students: "record_attendance" requires a student name or ID, course name or ID, attendanceDate, attendanceStatus; "record_marks" requires a student name or ID, course name or ID, assessmentTitle, score; "create_course" requires courseCode, courseTitle, and department; "update_student" requires at least one of cgpa, semester, targetCareer, or department, plus a student name or ID for faculty/admin. For student accounts, update only the signed-in student's own profile. Only propose actions allowed for the current role.
- quizzes: "create" requires title, course name or ID, topic, questionCount. Keep newly created quizzes as drafts. Do not start or publish them.
- practice: "generate" requires subject and questionCount from 5 to 20; difficulty is optional.
- performance: "predict" requires a student name or ID for faculty/admin; for a student account use the signed-in student's own record.
- resume: "analyze" requires targetRole and at least 40 characters of resumeText; optional jobDescription. Ask the user to paste or dictate resume text; never invoke file picking.
- career: "generate" requires academicBackground, skillsText, and interestsText. Use the current user's saved profile only when those details are actually present in the supplied snapshot; otherwise ask. Optional fields are industriesText, careerGoals, strengthsText, and workEnvironment.
- learning: "generate" requires targetGoal; optional currentSkills, weeklyHours (2-50), and experienceLevel. "update_progress" requires a moduleName and either status or progressPercent; only update the signed-in student's own learning path.
- interview: "start" requires targetRole; optional interviewMode, difficulty, and interviewType. Never delete or overwrite an existing session.
- settings: "update_profile" may include only fields explicitly provided by the user: fullName, department, collegeName, targetCareer, targetDegree, cgpa, semester, designation, officeHours, skillsText, interestsText, strengthsText, and workEnvironment.
Do not propose actions for read-only dashboard content.`;

    const formattedHistory = params.history
      .slice(-6)
      .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.message}`)
      .join('\n');

    const prompt = formattedHistory
      ? `Recent dialogue:\n${formattedHistory}\n\nUser's request: ${params.message}`
      : `User's request: ${params.message}`;

    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: prompt,
      maxCompletionTokens: 768,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Clear natural spoken answer in plain text suitable for Text-to-Speech (2-5 sentences, no markdown).',
            },
            targetTab: {
              type: Type.STRING,
              description:
                'One of dashboard, admission, students, quizzes, practice, performance, resume, career, learning, interview, settings when navigation is requested, or empty string "" otherwise.',
            },
            tabLabel: {
              type: Type.STRING,
              description: 'Human-readable label of targetTab if targetTab is non-empty, otherwise empty string "".',
            },
            suggestedPrompts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2-3 short follow-up voice questions or commands.',
            },
            voiceAction: {
              type: Type.OBJECT,
              properties: {
                targetTab: { type: Type.STRING },
                operation: { type: Type.STRING },
                summary: { type: Type.STRING },
                fields: {
                  type: Type.OBJECT,
                  properties: {
                    programCategory: { type: Type.STRING },
                    qualification: { type: Type.STRING },
                    academicScoreLabel: { type: Type.STRING },
                    cgpa: { type: Type.NUMBER },
                    examScores: { type: Type.STRING },
                    preferredCourse: { type: Type.STRING },
                    preferredLocation: { type: Type.STRING },
                    budgetInr: { type: Type.NUMBER },
                    budgetUsd: { type: Type.NUMBER },
                    includeLiveWebSearch: { type: Type.BOOLEAN },
                    query: { type: Type.STRING },
                    studentId: { type: Type.NUMBER },
                    studentName: { type: Type.STRING },
                    courseId: { type: Type.NUMBER },
                    courseName: { type: Type.STRING },
                    moduleName: { type: Type.STRING },
                    status: { type: Type.STRING },
                    progressPercent: { type: Type.NUMBER },
                    attendanceDate: { type: Type.STRING },
                    attendanceStatus: { type: Type.STRING },
                    assessmentTitle: { type: Type.STRING },
                    assessmentType: { type: Type.STRING },
                    score: { type: Type.NUMBER },
                    maxScore: { type: Type.NUMBER },
                    remark: { type: Type.STRING },
                    courseCode: { type: Type.STRING },
                    courseTitle: { type: Type.STRING },
                    department: { type: Type.STRING },
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    timeLimitMinutes: { type: Type.NUMBER },
                    topic: { type: Type.STRING },
                    questionCount: { type: Type.NUMBER },
                    difficulty: { type: Type.STRING },
                    subject: { type: Type.STRING },
                    targetGoal: { type: Type.STRING },
                    currentSkills: { type: Type.STRING },
                    weeklyHours: { type: Type.NUMBER },
                    experienceLevel: { type: Type.STRING },
                    targetRole: { type: Type.STRING },
                    interviewMode: { type: Type.STRING },
                    interviewType: { type: Type.STRING },
                    resumeText: { type: Type.STRING },
                    useUploadedResume: { type: Type.BOOLEAN },
                    jobDescription: { type: Type.STRING },
                    academicBackground: { type: Type.STRING },
                    skillsText: { type: Type.STRING },
                    interestsText: { type: Type.STRING },
                    industriesText: { type: Type.STRING },
                    careerGoals: { type: Type.STRING },
                    strengthsText: { type: Type.STRING },
                    workEnvironment: { type: Type.STRING },
                    fullName: { type: Type.STRING },
                    collegeName: { type: Type.STRING },
                    targetDegree: { type: Type.STRING },
                    semester: { type: Type.NUMBER },
                    designation: { type: Type.STRING },
                    officeHours: { type: Type.STRING },
                  },
                },
              },
              required: ['targetTab', 'operation', 'summary', 'fields'],
            },
          },
          required: ['reply', 'targetTab', 'tabLabel', 'suggestedPrompts', 'voiceAction'],
        },
      },
    });

    const parsed = safeParseJson<{
      reply?: string;
      targetTab?: string;
      tabLabel?: string;
      suggestedPrompts?: string[];
      voiceAction?: {
        targetTab?: string;
        operation?: string;
        summary?: string;
        fields?: Record<string, unknown>;
      };
    }>(response.text, '{}');

    const rawTab = (parsed.targetTab || '').trim().toLowerCase();
    const validTab: VoiceNavTab | null = VALID_NAV_TABS.has(rawTab) ? (rawTab as VoiceNavTab) : null;

    return {
      reply: (parsed.reply || 'I am here to help. What would you like to explore in Scholaris?').trim(),
      targetTab: validTab,
      tabLabel: validTab ? (parsed.tabLabel || validTab) : '',
      suggestedPrompts: Array.isArray(parsed.suggestedPrompts) ? parsed.suggestedPrompts.slice(0, 3) : [],
      voiceAction: normalizeVoiceAction(parsed.voiceAction, params.userRole),
    };
  } catch (err) {
    handleAiError(err, 'voice assistant response');
  }
}

export async function transcribeVoiceAudioAI(base64Audio: string, mimeType: string, signal?: AbortSignal) {
  try {
    const audioMimeType = mimeType || 'audio/webm';
    const extension = audioMimeType.split('/')[1]?.split(';')[0] || 'webm';
    const formData = new FormData();
    formData.set(
      'file',
      new Blob([new Uint8Array(Buffer.from(base64Audio, 'base64'))], { type: audioMimeType }),
      `recording.${extension}`,
    );
    formData.set('model', 'whisper-large-v3-turbo');

    const response = await fetch(`${GROQ_API_URL}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getGroqApiKey()}` },
      body: formData,
      signal,
    });
    const result = (await response.json()) as { text?: string; error?: { message?: string } };
    if (!response.ok) {
      const error = new Error(result.error?.message || `Groq transcription failed (${response.status}).`) as Error & {
        status: number;
      };
      error.status = response.status;
      throw error;
    }
    return (result.text || '').trim();
  } catch (err) {
    if (signal?.aborted) throw err;
    handleAiError(err, 'voice audio transcription');
  }
}

export async function synthesizeVoiceSpeechAI(
  text: string,
  signal?: AbortSignal,
): Promise<{ audioBase64: string; mimeType: string } | null> {
  try {
    const cleanText = text.replace(/[*_`#]/g, '').trim().slice(0, 900);
    if (!cleanText) return null;

    const response = await fetch(`${GROQ_API_URL}/audio/speech`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getGroqApiKey()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'canopylabs/orpheus-v1-english',
        input: cleanText,
        voice: 'hannah',
        response_format: 'wav',
      }),
      signal,
    });
    if (!response.ok) return null;
    const audioBase64 = Buffer.from(await response.arrayBuffer()).toString('base64');
    return audioBase64 ? { audioBase64, mimeType: 'audio/wav' } : null;
  } catch {
    // Client speechSynthesis handles playback seamlessly when server TTS is unavailable
    return null;
  }
}

export interface GeneratedMcqQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topicTag: string;
}

export async function runPracticeQuizGeneratorAI(params: {
  subject: string;
  questionCount: number;
  difficulty?: string;
}): Promise<GeneratedMcqQuestion[]> {
  try {
    const count = Math.min(20, Math.max(5, Math.round(Number(params.questionCount) || 10)));
    const difficulty = (params.difficulty || 'Mixed').trim();
    const randomSeed = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Generate EXACTLY ${count} fresh, randomized multiple-choice practice test questions on the subject: "${params.subject}".
Difficulty level: ${difficulty}.
Randomization seed: ${randomSeed} (ensure fresh, varied questions covering diverse subtopics, edge cases, applied scenarios, and core theory — avoid repetitive boilerplate).

Requirements for EVERY question:
- Clear, unambiguous question stem.
- Exactly 4 distinct answer options (no "A)" prefixes inside option strings).
- correctIndex: integer 0, 1, 2, or 3 indicating the single correct option (vary correctIndex naturally across 0, 1, 2, 3).
- explanation: concise 1-2 sentence rationale explaining why the correct answer is right.
- topicTag: short 2-4 word subtopic label.`,
      config: {
        systemInstruction:
          'You are a university professor and assessment designer. Generate accurate, varied, non-trivial multiple-choice practice questions with verified answers and clear explanations.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                  topicTag: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation', 'topicTag'],
              },
            },
          },
          required: ['questions'],
        },
      },
    });

    const parsed = safeParseJson<{
      questions?: Array<{
        question?: string;
        options?: string[];
        correctIndex?: number;
        explanation?: string;
        topicTag?: string;
      }>;
    }>(response.text, '{}');

    const rawList = Array.isArray(parsed.questions) ? parsed.questions : [];
    const normalized: GeneratedMcqQuestion[] = rawList
      .filter((q) => q && typeof q.question === 'string' && Array.isArray(q.options) && q.options.length >= 2)
      .slice(0, count)
      .map((q, idx) => {
        const opts = (q.options || []).map((o) => String(o).trim()).filter(Boolean).slice(0, 4);
        while (opts.length < 4) {
          opts.push(`Option ${opts.length + 1}`);
        }
        const safeCorrect =
          Number.isInteger(q.correctIndex) && (q.correctIndex as number) >= 0 && (q.correctIndex as number) < opts.length
            ? (q.correctIndex as number)
            : 0;
        return {
          id: `pq-${Date.now()}-${idx + 1}`,
          question: String(q.question).trim(),
          options: opts,
          correctIndex: safeCorrect,
          explanation: String(q.explanation || 'Review the core concept for this topic.').trim(),
          topicTag: String(q.topicTag || params.subject).trim().slice(0, 48),
        };
      });

    if (normalized.length === 0) {
      throw new Error('Could not generate practice questions for this subject.');
    }

    return normalized;
  } catch (err) {
    handleAiError(err, 'practice test generation');
  }
}

export async function runFacultyQuizDraftAI(params: {
  courseTitle: string;
  topic: string;
  questionCount: number;
  difficulty?: string;
}): Promise<Array<{ id: string; question: string; options: string[]; correctIndex: number; explanation: string; marks: number }>> {
  try {
    const count = Math.min(20, Math.max(3, Math.round(Number(params.questionCount) || 5)));
    const difficulty = (params.difficulty || 'Intermediate').trim();

    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Draft ${count} academic quiz questions for course "${params.courseTitle}" focusing on topic "${params.topic}".
Difficulty: ${difficulty}.
Each question must have 4 options, 0-indexed correctIndex (0..3), and a concise explanation.`,
      config: {
        systemInstruction: 'You are an expert university instructor drafting a fair, high-signal classroom quiz.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      },
    });

    const parsed = safeParseJson<{
      questions?: Array<{
        question?: string;
        options?: string[];
        correctIndex?: number;
        explanation?: string;
      }>;
    }>(response.text, '{}');

    return (Array.isArray(parsed.questions) ? parsed.questions : [])
      .filter((q) => q && typeof q.question === 'string' && Array.isArray(q.options) && q.options.length >= 2)
      .slice(0, count)
      .map((q, idx) => {
        const opts = (q.options || []).map((o) => String(o).trim()).filter(Boolean).slice(0, 4);
        while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
        const safeCorrect =
          Number.isInteger(q.correctIndex) && (q.correctIndex as number) >= 0 && (q.correctIndex as number) < opts.length
            ? (q.correctIndex as number)
            : 0;
        return {
          id: `fq-${Date.now()}-${idx + 1}`,
          question: String(q.question).trim(),
          options: opts,
          correctIndex: safeCorrect,
          explanation: String(q.explanation || '').trim(),
          marks: 1,
        };
      });
  } catch (err) {
    handleAiError(err, 'faculty quiz draft');
  }
}

export interface WalkthroughTabStep {
  tabId: VoiceNavTab;
  title: string;
  headline: string;
  explanation: string;
  uses: string[];
  quickTip: string;
}

const WALKTHROUGH_TAB_CATALOG: Array<{ tabId: VoiceNavTab; title: string; capabilities: string }> = [
  {
    tabId: 'dashboard',
    title: 'Dashboard',
    capabilities: 'Personal KPIs, attendance and CGPA metrics, subject chart, assignments, admission deadlines, and quick shortcuts',
  },
  {
    tabId: 'admission',
    title: 'AI Admission Assistant',
    capabilities: 'Verified Indian & global university catalog, exam matcher (JEE, CET, NEET, GATE, CUET, CAT, CLAT), top 10 eligible colleges, live search, Excel export, and AI advisor chat',
  },
  {
    tabId: 'students',
    title: 'Student Management',
    capabilities: 'Course roster, attendance logs, grades, faculty remarks, assignments, and admin user/course controls',
  },
  {
    tabId: 'quizzes',
    title: 'Quizzes & Attendance',
    capabilities: 'Faculty create quizzes with AI drafting, start/stop live quiz windows, mark bulk class attendance, view cohort & quiz reports with Excel export; students appear for live quizzes and review graded answers',
  },
  {
    tabId: 'practice',
    title: 'Practice Tests',
    capabilities: 'Students enter any subject and pick 5 to 20 randomized AI-generated MCQs with difficulty control, instant scoring, topic breakdown, and answer explanations',
  },
  {
    tabId: 'performance',
    title: 'Performance Prediction',
    capabilities: 'Random Forest ML grade and GPA forecasting, risk level classification, subject difficulty breakdown, and AI study action plans',
  },
  {
    tabId: 'resume',
    title: 'Resume Analyzer',
    capabilities: 'Upload PDF, DOCX, or text resumes to get ATS compatibility score, job description match score, missing skills, and tailored improvement edits',
  },
  {
    tabId: 'career',
    title: 'Career Recommendations',
    capabilities: 'AI role matching with fit scores, skill gap breakdown, target certifications, portfolio project ideas, and career progression paths',
  },
  {
    tabId: 'learning',
    title: 'Learning Paths',
    capabilities: 'Personalized multi-stage study roadmap viewable as Stage List, Flow Chart, or Tree Chart with resources, assignments, and checkpoint quizzes',
  },
  {
    tabId: 'interview',
    title: 'Interview Preparation',
    capabilities: 'Fullscreen Offline and Live Voice AI mock interviews with speech questions, voice answer capture, 6-dimension rubric scoring, and spoken improvement feedback',
  },
  {
    tabId: 'settings',
    title: 'Settings',
    capabilities: 'Account profile editing, password reset, notification alerts center, and smooth Light/Dark theme switching',
  },
];

export async function runWalkthroughGuideAI(params: {
  userName: string;
  userRole: string;
  department: string | null;
}): Promise<WalkthroughTabStep[]> {
  try {
    const firstName = params.userName.split(' ')[0] || params.userName;
    const response = await generateWithRetry({
      model: GROQ_MODEL,
      contents: `Create a warm, clear, role-tailored interactive walkthrough script for ${firstName} (role: ${params.userRole}, department: ${params.department || 'General'}) covering EVERY ONE of the 11 tabs below in exact order:
${JSON.stringify(WALKTHROUGH_TAB_CATALOG, null, 2)}

For each tab:
- tabId: exact matching tabId string
- title: exact tab title
- headline: crisp 4-7 word value headline
- explanation: 2 concise, natural plain-English sentences suitable for reading aloud (no markdown, no asterisks, no bullet symbols) explaining what the tab does and how a ${params.userRole} benefits from it.
- uses: array of 3 short, practical bullet strings showing real actions/uses in that tab.
- quickTip: 1 short practical tip to get the best result on that tab.`,
      config: {
        systemInstruction:
          'You are the Scholaris AI Onboarding Guide. Deliver clear, encouraging, practical tab-by-tab explanations tailored to the user role without filler or jargon.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  tabId: { type: Type.STRING },
                  title: { type: Type.STRING },
                  headline: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  uses: { type: Type.ARRAY, items: { type: Type.STRING } },
                  quickTip: { type: Type.STRING },
                },
                required: ['tabId', 'title', 'headline', 'explanation', 'uses', 'quickTip'],
              },
            },
          },
          required: ['steps'],
        },
      },
    });

    const parsed = safeParseJson<{ steps?: Array<Partial<WalkthroughTabStep>> }>(response.text, '{}');
    const byId = new Map<string, Partial<WalkthroughTabStep>>();
    for (const s of Array.isArray(parsed.steps) ? parsed.steps : []) {
      if (s?.tabId) byId.set(String(s.tabId).toLowerCase(), s);
    }

    return WALKTHROUGH_TAB_CATALOG.map((cat) => {
      const aiStep = byId.get(cat.tabId);
      const cleanExplanation = String(aiStep?.explanation || cat.capabilities).replace(/[*_`#]/g, '').trim();
      const uses = Array.isArray(aiStep?.uses) && aiStep.uses.length > 0
        ? aiStep.uses.map((u) => String(u).trim()).filter(Boolean).slice(0, 3)
        : [cat.capabilities];
      return {
        tabId: cat.tabId,
        title: cat.title,
        headline: String(aiStep?.headline || `Explore ${cat.title}`).trim(),
        explanation: cleanExplanation,
        uses,
        quickTip: String(aiStep?.quickTip || `Use the ${cat.title} tools directly or ask the Voice Bot for help anytime.`).trim(),
      };
    });
  } catch (err) {
    handleAiError(err, 'guided walkthrough generation');
  }
}



