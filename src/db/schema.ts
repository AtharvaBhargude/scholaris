import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

export const universities = pgTable('universities', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  joinCode: text('join_code').notNull().unique(),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('student'), // 'student' | 'faculty' | 'admin' | 'developer'
  avatarUrl: text('avatar_url'),
  department: text('department').default(''),
  universityId: integer('university_id').references(() => universities.id),
  isDemo: boolean('is_demo').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const institutions = pgTable('institutions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  location: text('location').notNull(),
  country: text('country').notNull(),
  institutionType: text('institution_type').notNull(),
  tuitionAnnualUsd: integer('tuition_annual_usd').notNull(),
  acceptanceRate: real('acceptance_rate').notNull(),
  minCgpa: real('min_cgpa').notNull(),
  requiredExams: jsonb('required_exams').$type<string[]>().notNull(),
  programs: jsonb('programs').$type<string[]>().notNull(),
  deadlines: jsonb('deadlines').$type<Array<{ cycle: string; date: string; degree: string }>>().notNull(),
  scholarships: jsonb('scholarships').$type<Array<{ name: string; amount: string; eligibility: string }>>().notNull(),
  verifiedSourceNote: text('verified_source_note').notNull(),
  isVerified: boolean('is_verified').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id').references(() => universities.id),
  code: text('code').notNull(),
  title: text('title').notNull(),
  department: text('department').notNull(),
  credits: integer('credits').notNull().default(4),
  semester: text('semester').notNull().default('Fall 2026'),
  facultyUserId: integer('faculty_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [unique('courses_university_code_unique').on(table.universityId, table.code)]);

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id').references(() => courses.id).notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  maxMarks: integer('max_marks').notNull().default(100),
});

export const studentProfiles = pgTable('student_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull().unique(),
  studentCode: text('student_code').notNull(),
  department: text('department').notNull().default(''),
  collegeName: text('college_name').notNull().default(''),
  semester: integer('semester').notNull().default(0),
  cgpa: real('cgpa').notNull().default(0),
  targetCareer: text('target_career'),
  targetDegree: text('target_degree'),
  preferredLocation: text('preferred_location'),
  budgetUsd: integer('budget_usd'),
  entranceScores: jsonb('entrance_scores').$type<Record<string, string | number>>().default({}),
  skills: jsonb('skills').$type<string[]>().default([]),
  interests: jsonb('interests').$type<string[]>().default([]),
  strengths: jsonb('strengths').$type<string[]>().default([]),
  workEnvironment: text('work_environment'),
  bio: text('bio').default(''),
  assignedFacultyId: integer('assigned_faculty_id').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const facultyProfiles = pgTable('faculty_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull().unique(),
  employeeCode: text('employee_code').notNull(),
  department: text('department').notNull(),
  designation: text('designation').notNull().default(''),
  specialization: text('specialization').default(''),
  officeHours: text('office_hours').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const enrollments = pgTable('enrollments', {
  id: serial('id').primaryKey(),
  studentUserId: integer('student_user_id').references(() => users.id).notNull(),
  courseId: integer('course_id').references(() => courses.id).notNull(),
  enrolledAt: timestamp('enrolled_at').defaultNow().notNull(),
});

export const attendance = pgTable('attendance', {
  id: serial('id').primaryKey(),
  studentUserId: integer('student_user_id').references(() => users.id).notNull(),
  courseId: integer('course_id').references(() => courses.id).notNull(),
  date: text('date').notNull(),
  status: text('status').notNull(), // 'present' | 'absent' | 'late'
  recordedBy: integer('recorded_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const academicRecords = pgTable('academic_records', {
  id: serial('id').primaryKey(),
  studentUserId: integer('student_user_id').references(() => users.id).notNull(),
  courseId: integer('course_id').references(() => courses.id).notNull(),
  term: text('term').notNull(),
  assessmentType: text('assessment_type').notNull(), // 'midterm' | 'final' | 'assignment' | 'lab' | 'quiz'
  title: text('title').notNull(),
  score: real('score').notNull(),
  maxScore: real('max_score').notNull().default(100),
  gradeLetter: text('grade_letter').notNull().default('A'),
  facultyRemark: text('faculty_remark'),
  recordedBy: integer('recorded_by').references(() => users.id),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id').references(() => courses.id).notNull(),
  studentUserId: integer('student_user_id').references(() => users.id).notNull(),
  title: text('title').notNull(),
  dueDate: text('due_date').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'submitted' | 'graded'
  score: real('score'),
  maxScore: real('max_score').notNull().default(100),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const performancePredictions = pgTable('performance_predictions', {
  id: serial('id').primaryKey(),
  studentUserId: integer('student_user_id').references(() => users.id).notNull(),
  predictedScoreRange: text('predicted_score_range').notNull(),
  predictedGpa: real('predicted_gpa').notNull(),
  riskLevel: text('risk_level').notNull(), // 'low' | 'moderate' | 'elevated'
  confidenceScore: real('confidence_score').notNull(),
  modelMetrics: jsonb('model_metrics').$type<{
    modelName: string;
    r2: number;
    mae: number;
    accuracy: number;
    trainingSamples: number;
  }>().notNull(),
  contributingFactors: jsonb('contributing_factors').$type<Array<{
    factor: string;
    value: string;
    impactWeight: number;
    direction: 'positive' | 'neutral' | 'negative';
    explanation: string;
  }>>().notNull(),
  atRiskSubjects: jsonb('at_risk_subjects').$type<Array<{
    courseCode: string;
    courseTitle: string;
    currentAverage: number;
    attendancePct: number;
    riskNote: string;
  }>>().notNull(),
  aiRecommendations: jsonb('ai_recommendations').$type<string[]>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const resumes = pgTable('resumes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  rawText: text('raw_text').notNull(),
  targetRole: text('target_role').notNull(),
  jobDescription: text('job_description').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const resumeAnalysisReports = pgTable('resume_analysis_reports', {
  id: serial('id').primaryKey(),
  resumeId: integer('resume_id').references(() => resumes.id).notNull(),
  userId: integer('user_id').references(() => users.id).notNull(),
  atsCompatibilityScore: integer('ats_compatibility_score').notNull(),
  jobMatchScore: integer('job_match_score').notNull(),
  readabilityScore: integer('readability_score').notNull(),
  structureScore: integer('structure_score').notNull(),
  technicalSkills: jsonb('technical_skills').$type<string[]>().notNull(),
  softSkills: jsonb('soft_skills').$type<string[]>().notNull(),
  missingSkills: jsonb('missing_skills').$type<string[]>().notNull(),
  missingSections: jsonb('missing_sections').$type<string[]>().notNull(),
  grammarIssues: jsonb('grammar_issues').$type<string[]>().notNull(),
  recommendations: jsonb('recommendations').$type<string[]>().notNull(),
  recommendedProjects: jsonb('recommended_projects').$type<Array<{ title: string; description: string }>>().notNull(),
  suggestedCertifications: jsonb('suggested_certifications').$type<string[]>().notNull(),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const careerRecommendations = pgTable('career_recommendations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  profileInput: jsonb('profile_input').$type<Record<string, unknown>>().notNull(),
  recommendations: jsonb('recommendations').$type<Array<{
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
  }>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const learningPaths = pgTable('learning_paths', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  targetGoal: text('target_goal').notNull(),
  weeklyHours: integer('weekly_hours').notNull().default(10),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const learningModules = pgTable('learning_modules', {
  id: serial('id').primaryKey(),
  pathId: integer('path_id').references(() => learningPaths.id).notNull(),
  stepOrder: integer('step_order').notNull(),
  title: text('title').notNull(),
  objectives: jsonb('objectives').$type<string[]>().notNull(),
  topics: jsonb('topics').$type<string[]>().notNull(),
  estimatedHours: integer('estimated_hours').notNull(),
  resources: jsonb('resources').$type<Array<{ title: string; type: string; provider: string }>>().notNull(),
  assignmentTask: text('assignment_task').notNull(),
  quizQuestions: jsonb('quiz_questions').$type<Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>>().notNull(),
  status: text('status').notNull().default('not_started'), // 'not_started' | 'in_progress' | 'completed'
  progressPercent: integer('progress_percent').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const learningProgress = pgTable('learning_progress', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  moduleId: integer('module_id').references(() => learningModules.id).notNull(),
  completedTopics: jsonb('completed_topics').$type<string[]>().default([]).notNull(),
  quizScore: integer('quiz_score'),
  notes: text('notes').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const interviewSessions = pgTable('interview_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  targetRole: text('target_role').notNull(),
  difficulty: text('difficulty').notNull(),
  interviewType: text('interview_type').notNull(),
  overallScore: real('overall_score'),
  finalFeedback: text('final_feedback'),
  status: text('status').notNull().default('active'), // 'active' | 'completed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const interviewQuestions = pgTable('interview_questions', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id').references(() => interviewSessions.id).notNull(),
  questionOrder: integer('question_order').notNull(),
  category: text('category').notNull(),
  questionText: text('question_text').notNull(),
  idealPoints: jsonb('ideal_points').$type<string[]>().notNull(),
});

export const interviewResponses = pgTable('interview_responses', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id').references(() => interviewSessions.id).notNull(),
  questionId: integer('question_id').references(() => interviewQuestions.id).notNull(),
  answerText: text('answer_text').notNull(),
  scores: jsonb('scores').$type<{
    relevance: number;
    technicalAccuracy: number;
    clarity: number;
    communication: number;
    problemSolving: number;
    structure: number;
  }>().notNull(),
  feedback: text('feedback').notNull(),
  improvedAnswerExample: text('improved_answer_example').notNull(),
  followUpQuestion: text('follow_up_question').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const admissionQueries = pgTable('admission_queries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  message: text('message').notNull(),
  verifiedFactsUsed: jsonb('verified_facts_used').$type<string[]>().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const collegeRecommendations = pgTable('college_recommendations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  profileSnapshot: jsonb('profile_snapshot').$type<Record<string, unknown>>().notNull(),
  recommendations: jsonb('recommendations').$type<Array<{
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
    eligibilityStatus: 'Eligible' | 'Competitive' | 'Reach';
    verifiedFacts: string[];
    aiAdvisoryNote: string;
    deadlines: Array<{ cycle: string; date: string; degree: string }>;
    scholarships: Array<{ name: string; amount: string; eligibility: string }>;
  }>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  category: text('category').notNull().default('academic'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  resetCode: text('reset_code').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  used: boolean('used').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userReports = pgTable('user_reports', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  universityId: integer('university_id').references(() => universities.id),
  category: text('category').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appRatings = pgTable('app_ratings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull().unique(),
  rating: integer('rating').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const apiUsageEvents = pgTable('api_usage_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  universityId: integer('university_id').references(() => universities.id),
  path: text('path').notNull(),
  method: text('method').notNull(),
  statusCode: integer('status_code').notNull(),
  durationMs: integer('duration_ms').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quizzes = pgTable('quizzes', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').default(''),
  courseId: integer('course_id').references(() => courses.id).notNull(),
  createdBy: integer('created_by').references(() => users.id).notNull(),
  timeLimitMinutes: integer('time_limit_minutes').notNull().default(15),
  status: text('status').notNull().default('draft'), // 'draft' | 'active' | 'stopped'
  questions: jsonb('questions').$type<Array<{
    id: string;
    question: string;
    options: string[];
    correctIndex: number;
    explanation?: string;
    marks?: number;
  }>>().notNull(),
  startedAt: timestamp('started_at'),
  stoppedAt: timestamp('stopped_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const quizAttempts = pgTable('quiz_attempts', {
  id: serial('id').primaryKey(),
  quizId: integer('quiz_id').references(() => quizzes.id).notNull(),
  studentUserId: integer('student_user_id').references(() => users.id).notNull(),
  answers: jsonb('answers').$type<number[]>().notNull(),
  score: real('score').notNull(),
  maxScore: real('max_score').notNull(),
  percentage: real('percentage').notNull(),
  correctCount: integer('correct_count').notNull(),
  totalQuestions: integer('total_questions').notNull(),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

export const practiceTests = pgTable('practice_tests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  subject: text('subject').notNull(),
  difficulty: text('difficulty').notNull().default('Mixed'),
  questionCount: integer('question_count').notNull(),
  questions: jsonb('questions').$type<Array<{
    id: string;
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    topicTag?: string;
  }>>().notNull(),
  selectedAnswers: jsonb('selected_answers').$type<number[] | null>(),
  score: integer('score'),
  percentage: real('percentage'),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  studentProfile: one(studentProfiles, {
    fields: [users.id],
    references: [studentProfiles.userId],
  }),
  facultyProfile: one(facultyProfiles, {
    fields: [users.id],
    references: [facultyProfiles.userId],
  }),
  enrollments: many(enrollments),
  academicRecords: many(academicRecords),
  notifications: many(notifications),
}));
