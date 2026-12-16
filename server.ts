import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { and, avg, count, desc, eq, gte, inArray, isNotNull, isNull, like, ne, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';

import { db } from './src/db/index.ts';
import {
  users,
  institutions,
  courses,
  studentProfiles,
  facultyProfiles,
  enrollments,
  attendance,
  academicRecords,
  assignments,
  performancePredictions,
  resumes,
  resumeAnalysisReports,
  careerRecommendations,
  learningPaths,
  learningModules,
  learningProgress,
  interviewSessions,
  interviewQuestions,
  interviewResponses,
  admissionQueries,
  collegeRecommendations,
  notifications,
  passwordResets,
  quizzes,
  quizAttempts,
  practiceTests,
  universities,
  userReports,
  appRatings,
  platformSettings,
  apiUsageEvents,
} from './src/db/schema.ts';
import {
  requireAuth,
  requireUniversity,
  requireRole,
  hashPassword,
  verifyPassword,
  signSessionToken,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { ensureSeeded } from './src/server/seed.ts';
import { performanceMlModel } from './src/server/ml-predictor.ts';
import {
  runAdmissionChatAI,
  runAdmissionRecommendationsAI,
  runLiveIndianUniversitySearchAI,
  runPerformanceImprovementAI,
  runResumeAnalysisAI,
  runCareerRecommendationsAI,
  runLearningPathAI,
  runInterviewQuestionsAI,
  runInterviewEvaluationAI,
  runVoiceAssistantAI,
  transcribeVoiceAudioAI,
  synthesizeVoiceSpeechAI,
  runPracticeQuizGeneratorAI,
  runFacultyQuizDraftAI,
  runWalkthroughGuideAI,
} from './src/server/ai-service.ts';

const app = express();
const PORT = Number(process.env['PORT'] || 3000);
const DEMO_LOGIN_SETTING_KEY = 'demo_login_enabled';
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be a valid TCP port number.');
}

app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

async function isDemoLoginEnabled(): Promise<boolean> {
  const [setting] = await db
    .select({ value: platformSettings.value })
    .from(platformSettings)
    .where(eq(platformSettings.key, DEMO_LOGIN_SETTING_KEY))
    .limit(1);
  return setting ? setting.value === 'true' : true;
}

function getClientAbortSignal(req: Request, res: Response): AbortSignal {
  const controller = new AbortController();
  req.once('aborted', () => controller.abort());
  res.once('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller.signal;
}

// Simple in-memory API rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests = 120, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait before sending more requests.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}
app.use('/api', rateLimit(150, 60_000));

const authAttemptBuckets = new Map<string, { count: number; resetAt: number }>();
function limitAuthAttempts(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  const ip = req.ip || 'unknown';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const keys = [`ip:${ip}`];
  if (email) keys.push(`account:${ip}:${email}`);

  for (const [key, bucket] of authAttemptBuckets) {
    if (now >= bucket.resetAt) authAttemptBuckets.delete(key);
  }
  const blocked = keys
    .map((key) => authAttemptBuckets.get(key))
    .find((bucket) => bucket && bucket.count >= 5 && now < bucket.resetAt);
  if (blocked) {
    res.setHeader('Retry-After', String(Math.ceil((blocked.resetAt - now) / 1000)));
    res.status(429).json({ error: 'Too many authentication attempts. Try again in 15 minutes.' });
    return;
  }

  for (const key of keys) {
    const bucket = authAttemptBuckets.get(key);
    authAttemptBuckets.set(key, bucket && now < bucket.resetAt
      ? { ...bucket, count: bucket.count + 1 }
      : { count: 1, resetAt: now + 15 * 60_000 });
  }

  res.once('finish', () => {
    if (res.statusCode < 400) {
      for (const key of keys) {
        const bucket = authAttemptBuckets.get(key);
        if (!bucket) continue;
        if (bucket.count <= 1) authAttemptBuckets.delete(key);
        else authAttemptBuckets.set(key, { ...bucket, count: bucket.count - 1 });
      }
    }
  });
  next();
}

app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const startedAt = Date.now();
  res.once('finish', () => {
    const actor = (req as AuthRequest).dbUser;
    db.insert(apiUsageEvents).values({
      userId: actor?.id ?? null,
      universityId: actor?.universityId ?? null,
      path: req.originalUrl.split('?')[0],
      method: req.method,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    }).catch((error: unknown) => console.error('API usage event could not be recorded:', error));
  });
  next();
});

// Safe file upload configuration (memory only, max 5MB, PDF/DOCX/TXT only)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
    ];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedMimes.includes(file.mimetype) || ['.pdf', '.docx', '.txt'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, DOCX, and TXT resume files are supported.'));
    }
  },
});

// Helper: verify student access rights (self, assigned faculty, or admin)
async function canAccessStudent(actor: NonNullable<AuthRequest['dbUser']>, targetStudentId: number): Promise<boolean> {
  if (actor.universityId === null) return false;
  const [target] = await db
    .select({ universityId: users.universityId, role: users.role })
    .from(users)
    .where(eq(users.id, targetStudentId))
    .limit(1);
  if (!target || target.role !== 'student' || target.universityId !== actor.universityId) return false;
  if (actor.role === 'admin') return true;
  if (actor.role === 'student') return actor.id === targetStudentId;
  if (actor.role === 'faculty') {
    const prof = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.userId, targetStudentId))
      .limit(1);
    if (prof.length > 0 && prof[0].assignedFacultyId === actor.id) return true;
    const facCourses = await db
      .select()
      .from(courses)
      .where(and(eq(courses.facultyUserId, actor.id), eq(courses.universityId, getUniversityId(actor))));
    if (facCourses.length === 0) return false;
    const enrolled = await db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.studentUserId, targetStudentId),
          inArray(
            enrollments.courseId,
            facCourses.map((c) => c.id),
          ),
        ),
      )
      .limit(1);
    return enrolled.length > 0;
  }
  return false;
}

function getUniversityId(actor: NonNullable<AuthRequest['dbUser']>): number {
  if (actor.universityId === null) {
    throw new Error('This operation requires an assigned university.');
  }
  return actor.universityId;
}

// ==========================================
// PUBLIC CATALOG & OVERVIEW ROUTES
// ==========================================
app.get('/api/public/overview', async (_req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const [{ value: totalStudents }] = await db
      .select({ value: count() })
      .from(users)
      .where(and(eq(users.role, 'student'), eq(users.isDemo, false)));
    const [{ value: totalCourses }] = await db.select({ value: count() }).from(courses);
    const [{ value: totalInstitutions }] = await db.select({ value: count() }).from(institutions);
    const [{ value: totalRecords }] = await db.select({ value: count() }).from(academicRecords);
    const sampleInstitutions = await db.select().from(institutions).limit(3);

    res.json({
      stats: {
        activeStudents: totalStudents,
        activeCourses: totalCourses,
        verifiedInstitutions: totalInstitutions,
        academicEvaluations: totalRecords,
      },
      mlModelMetrics: performanceMlModel.metrics,
      sampleInstitutions,
    });
  } catch (error) {
    console.error('Public overview error:', error);
    res.status(500).json({ error: 'Failed to load platform overview.' });
  }
});

app.get('/api/public/settings', async (_req: Request, res: Response) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ demoLoginEnabled: await isDemoLoginEnabled() });
  } catch (error) {
    console.error('Public platform settings error:', error);
    res.status(500).json({ error: 'Could not load platform settings.' });
  }
});

app.get('/api/institutions', async (_req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const rows = await db.select().from(institutions);
    res.json({ institutions: rows });
  } catch (error) {
    console.error('Institutions fetch error:', error);
    res.status(500).json({ error: 'Failed to load verified institutions.' });
  }
});

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================
app.post('/api/auth/register', limitAuthAttempts, async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const { email, password, fullName, role, institutionName, joinCode } = req.body as {
      email?: string;
      password?: string;
      fullName?: string;
      role?: string;
      institutionName?: string;
      joinCode?: string;
    };

    if (!email || !password || !fullName) {
      res.status(400).json({ error: 'Full name, email, and password are required.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (normalizedEmail === process.env['DEVELOPER_EMAIL']?.trim().toLowerCase()) {
      res.status(403).json({ error: 'This email is reserved for the private developer account.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const safeRole = role === 'faculty' || role === 'admin' ? role : 'student';
    if (role && !['student', 'faculty', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Choose a valid account role.' });
      return;
    }
    if (safeRole === 'admin' && (!institutionName || institutionName.trim().length < 2)) {
      res.status(400).json({ error: 'College or university name is required for administrator registration.' });
      return;
    }

    let university: typeof universities.$inferSelect | undefined;
    if (safeRole !== 'admin') {
      if (!joinCode?.trim()) {
        res.status(400).json({ error: 'Enter the university join code provided by your administrator.' });
        return;
      }
      const [matchedUniversity] = await db
        .select()
        .from(universities)
        .where(eq(universities.joinCode, joinCode.trim().toUpperCase()))
        .limit(1);
      if (!matchedUniversity || matchedUniversity.isDemo) {
        res.status(400).json({ error: 'That university join code is invalid.' });
        return;
      }
      university = matchedUniversity;
    }

    const uid = `local-${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);

    const registration = await db.transaction(async (tx) => {
      if (safeRole === 'admin') {
        const [createdUniversity] = await tx.insert(universities).values({
          name: institutionName!.trim(),
          joinCode: crypto.randomBytes(8).toString('hex').toUpperCase(),
          isDemo: false,
        }).returning();
        university = createdUniversity;
      }
      const [createdUser] = await tx
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          passwordHash,
          fullName: fullName.trim(),
          role: safeRole,
          department: '',
          universityId: university!.id,
          isDemo: false,
          isActive: true,
        })
        .returning();

      if (safeRole === 'student') {
        await tx.insert(studentProfiles).values({
          userId: createdUser.id,
          studentCode: `SCH-${202600 + createdUser.id}`,
          department: '',
          collegeName: university!.name,
          semester: 0,
          cgpa: 0,
          targetCareer: null,
          targetDegree: null,
          preferredLocation: null,
          budgetUsd: null,
          skills: [],
          interests: [],
          strengths: [],
          workEnvironment: null,
        });
      } else if (safeRole === 'faculty') {
        await tx.insert(facultyProfiles).values({
          userId: createdUser.id,
          employeeCode: `FAC-${200 + createdUser.id}`,
          department: '',
          designation: '',
          specialization: '',
          officeHours: '',
        });
      }
      return createdUser;
    });
    const created = registration;

    const token = signSessionToken({ uid: created.uid, email: created.email, role: created.role });
    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
        department: created.department,
        avatarUrl: created.avatarUrl,
        universityId: created.universityId,
      },
      university: university
        ? { id: university.id, name: university.name, joinCode: safeRole === 'admin' ? university.joinCode : undefined }
        : null,
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', limitAuthAttempts, async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (found.length === 0 || found[0].isDemo || !found[0].passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = found[0];
    if (!user.isActive) {
      res.status(403).json({ error: 'This account is inactive. Contact an administrator.' });
      return;
    }

    const valid = verifyPassword(password, found[0].passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken({ uid: user.uid, email: user.email, role: user.role });
    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        department: user.department,
        avatarUrl: user.avatarUrl,
        universityId: user.universityId,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// Sandbox Demo Login for clearly labeled seeded demo profiles (Student / Faculty / Admin)
app.post('/api/auth/demo-login', limitAuthAttempts, async (req: Request, res: Response) => {
  try {
    if (!(await isDemoLoginEnabled())) {
      res.status(403).json({ error: 'Mock login is currently disabled by the developer.' });
      return;
    }
    await ensureSeeded();
    const { role } = req.body as { role?: 'student' | 'faculty' | 'admin' };
    const targetEmail =
      role === 'admin'
        ? 'admin@scholaris.edu'
        : role === 'faculty'
          ? 'dr.elena.vance@scholaris.edu'
          : 'alex.rivera@scholaris.edu';

    const found = await db.select().from(users).where(and(eq(users.email, targetEmail), eq(users.isDemo, true))).limit(1);
    if (found.length === 0 || !found[0].universityId) {
      res.status(404).json({ error: 'Sandbox profile not found.' });
      return;
    }
    const user = found[0];
    if (!user.isActive) {
      res.status(403).json({ error: 'This sandbox account is inactive.' });
      return;
    }
    (req as AuthRequest).dbUser = {
      id: user.id,
      uid: user.uid,
      email: user.email,
      fullName: user.fullName,
      role: user.role as 'student' | 'faculty' | 'admin',
      avatarUrl: user.avatarUrl,
      department: user.department,
      universityId: user.universityId,
      isDemo: user.isDemo,
      isActive: user.isActive,
    };
    const token = signSessionToken({ uid: user.uid, email: user.email, role: user.role });
    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        department: user.department,
        avatarUrl: user.avatarUrl,
        universityId: user.universityId,
      },
    });
  } catch (error) {
    console.error('Demo login error:', error);
    res.status(500).json({ error: 'Failed to launch sandbox session.' });
  }
});

app.post('/api/auth/developer-login', limitAuthAttempts, async (req: Request, res: Response) => {
  try {
    const configuredEmail = process.env['DEVELOPER_EMAIL']?.trim().toLowerCase();
    const configuredPassword = process.env['DEVELOPER_PASSWORD'];
    if (!configuredEmail || !configuredPassword) {
      res.status(503).json({ error: 'Developer sign-in is not configured on this server.' });
      return;
    }

    const { email, password } = req.body as { email?: string; password?: string };
    const candidateEmail = email?.trim().toLowerCase() || '';
    const candidatePassword = password || '';
    const emailMatches = candidateEmail === configuredEmail;
    const expected = Buffer.from(configuredPassword);
    const provided = Buffer.from(candidatePassword);
    const passwordMatches = expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
    if (!emailMatches || !passwordMatches) {
      res.status(401).json({ error: 'Invalid developer credentials.' });
      return;
    }

    const existingDevelopers = await db.select().from(users).where(eq(users.role, 'developer'));
    if (existingDevelopers.some((account) => account.email !== configuredEmail)) {
      res.status(409).json({ error: 'A different developer account is already configured.' });
      return;
    }
    let [developer] = await db.select().from(users).where(eq(users.email, configuredEmail)).limit(1);
    if (developer && (developer.role !== 'developer' || developer.isDemo)) {
      res.status(409).json({ error: 'The configured developer email is already assigned to another account.' });
      return;
    }
    if (!developer) {
      const uid = `developer-${crypto.createHash('sha256').update(configuredEmail).digest('hex').slice(0, 32)}`;
      const [created] = await db
        .insert(users)
        .values({
          uid,
          email: configuredEmail,
          fullName: process.env['DEVELOPER_NAME']?.trim() || 'Developer',
          role: 'developer',
          department: '',
          universityId: null,
          isDemo: false,
          isActive: true,
        })
        .returning();
      developer = created;
    }
    if (!developer.isActive) {
      res.status(403).json({ error: 'Developer account is deactivated.' });
      return;
    }

    const token = signSessionToken({ uid: developer.uid, email: developer.email, role: developer.role });
    res.json({
      token,
      user: {
        id: developer.id,
        uid: developer.uid,
        email: developer.email,
        fullName: developer.fullName,
        role: developer.role,
        department: developer.department,
        avatarUrl: developer.avatarUrl,
        universityId: developer.universityId,
      },
    });
  } catch (error) {
    console.error('Developer login error:', error);
    res.status(500).json({ error: 'Developer sign-in failed.' });
  }
});

app.post('/api/universities/join', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const { joinCode } = req.body as { joinCode?: string };
    if (!['student', 'faculty', 'admin'].includes(actor.role)) {
      res.status(403).json({ error: 'This account type cannot join by university code.' });
      return;
    }
    if (actor.isDemo) {
      res.status(403).json({ error: 'Demo accounts cannot join real university workspaces.' });
      return;
    }
    if (actor.universityId) {
      res.status(409).json({ error: 'This account already belongs to a university.' });
      return;
    }
    if (!joinCode?.trim()) {
      res.status(400).json({ error: 'A university join code is required.' });
      return;
    }
    const [university] = await db
      .select()
      .from(universities)
      .where(eq(universities.joinCode, joinCode.trim().toUpperCase()))
      .limit(1);
    if (!university || university.isDemo) {
      res.status(400).json({ error: 'That university join code is invalid.' });
      return;
    }
    const joined = await db.transaction(async (tx) => {
      const updatedUsers = await tx
        .update(users)
        .set({ universityId: university.id, updatedAt: new Date() })
        .where(and(eq(users.id, actor.id), isNull(users.universityId)))
        .returning({ id: users.id });
      if (updatedUsers.length === 0) return false;
      if (actor.role === 'student') {
        await tx
          .update(studentProfiles)
          .set({ collegeName: university.name, updatedAt: new Date() })
          .where(eq(studentProfiles.userId, actor.id));
      }
      return true;
    });
    if (!joined) {
      res.status(409).json({ error: 'This account has already joined a university.' });
      return;
    }
    res.json({ message: `Joined ${university.name}.`, university: { id: university.id, name: university.name } });
  } catch (error) {
    console.error('University join error:', error);
    res.status(500).json({ error: 'Could not join this university.' });
  }
});

app.get('/api/admin/institution', requireAuth, requireUniversity, requireRole('admin'), async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    if (actor.universityId === null) {
      res.status(404).json({ error: 'University is not configured for this account.' });
      return;
    }
    const [university] = await db.select().from(universities).where(eq(universities.id, actor.universityId)).limit(1);
    if (!university) {
      res.status(404).json({ error: 'University not found.' });
      return;
    }
    res.json({
      university: {
        id: university.id,
        name: university.name,
        joinCode: university.isDemo ? null : university.joinCode,
        isDemo: university.isDemo,
      },
    });
  } catch (error) {
    console.error('Admin university fetch error:', error);
    res.status(500).json({ error: 'Could not load university settings.' });
  }
});

app.post('/api/auth/forgot-password', limitAuthAttempts, async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const { email } = req.body as { email?: string };
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);

    // Generate a 6-digit verification code for email reset (if account has local password)
    if (found.length > 0) {
      const code = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
      await db.insert(passwordResets).values({
        email: normalizedEmail,
        resetCode: code,
        expiresAt,
        used: false,
      });
      res.json({
        message: 'Password reset verification code generated.',
        previewResetCode: code,
      });
      return;
    }

    res.json({ message: 'If an account matches this email, a verification code has been prepared.' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Failed to initiate password reset.' });
  }
});

app.post('/api/auth/reset-password', limitAuthAttempts, async (req: Request, res: Response) => {
  try {
    const { email, resetCode, newPassword } = req.body as {
      email?: string;
      resetCode?: string;
      newPassword?: string;
    };
    if (!email || !resetCode || !newPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'Valid email, 6-digit code, and password (min 8 chars) are required.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const resets = await db
      .select()
      .from(passwordResets)
      .where(and(eq(passwordResets.email, normalizedEmail), eq(passwordResets.resetCode, resetCode.trim()), eq(passwordResets.used, false)))
      .orderBy(desc(passwordResets.createdAt))
      .limit(1);

    if (resets.length === 0 || resets[0].expiresAt < new Date()) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
      .where(eq(users.email, normalizedEmail));

    await db.update(passwordResets).set({ used: true }).where(eq(passwordResets.id, resets[0].id));
    res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const actor = req.dbUser!;
    let profile: Record<string, unknown> | null = null;

    if (actor.role === 'student') {
      const rows = await db.select().from(studentProfiles).where(eq(studentProfiles.userId, actor.id)).limit(1);
      profile = rows[0] ?? null;
    } else if (actor.role === 'faculty') {
      const rows = await db.select().from(facultyProfiles).where(eq(facultyProfiles.userId, actor.id)).limit(1);
      profile = rows[0] ?? null;
    }

    const userNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, actor.id))
      .orderBy(desc(notifications.createdAt))
      .limit(10);

    res.json({
      user: actor,
      profile,
      notifications: userNotifications,
    });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Failed to load account session.' });
  }
});

app.put('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const { fullName, department, collegeName, cgpa, semester, targetCareer, targetDegree, preferredLocation, budgetUsd, skills, interests, strengths, workEnvironment, bio, designation, specialization, officeHours } = req.body as Record<string, unknown>;

    const userUpdates: { fullName?: string; department?: string; updatedAt: Date } = {
      updatedAt: new Date(),
    };
    if (typeof fullName === 'string' && fullName.trim().length > 1) {
      userUpdates.fullName = fullName.trim();
    }
    if (typeof department === 'string') {
      userUpdates.department = department.trim();
    }
    if (Object.keys(userUpdates).length > 1) {
      await db
        .update(users)
        .set(userUpdates)
        .where(eq(users.id, actor.id));
    }

    if (actor.role === 'student') {
      const existing = await db.select().from(studentProfiles).where(eq(studentProfiles.userId, actor.id)).limit(1);
      if (existing.length > 0) {
        await db
          .update(studentProfiles)
          .set({
            department: typeof department === 'string' ? department : existing[0].department,
            collegeName: typeof collegeName === 'string' ? collegeName : existing[0].collegeName,
            cgpa: typeof cgpa === 'number' ? cgpa : existing[0].cgpa,
            semester: typeof semester === 'number' ? semester : existing[0].semester,
            targetCareer: typeof targetCareer === 'string' ? targetCareer : existing[0].targetCareer,
            targetDegree: typeof targetDegree === 'string' ? targetDegree : existing[0].targetDegree,
            preferredLocation: typeof preferredLocation === 'string' ? preferredLocation : existing[0].preferredLocation,
            budgetUsd: typeof budgetUsd === 'number' ? budgetUsd : existing[0].budgetUsd,
            skills: Array.isArray(skills) ? (skills as string[]) : existing[0].skills,
            interests: Array.isArray(interests) ? (interests as string[]) : existing[0].interests,
            strengths: Array.isArray(strengths) ? (strengths as string[]) : existing[0].strengths,
            workEnvironment: typeof workEnvironment === 'string' ? workEnvironment : existing[0].workEnvironment,
            bio: typeof bio === 'string' ? bio : existing[0].bio,
            updatedAt: new Date(),
          })
          .where(eq(studentProfiles.userId, actor.id));
      }
    } else if (actor.role === 'faculty') {
      const existing = await db.select().from(facultyProfiles).where(eq(facultyProfiles.userId, actor.id)).limit(1);
      if (existing.length > 0) {
        await db
          .update(facultyProfiles)
          .set({
            department: typeof department === 'string' ? department : existing[0].department,
            designation: typeof designation === 'string' ? designation : existing[0].designation,
            specialization: typeof specialization === 'string' ? specialization : existing[0].specialization,
            officeHours: typeof officeHours === 'string' ? officeHours : existing[0].officeHours,
            updatedAt: new Date(),
          })
          .where(eq(facultyProfiles.userId, actor.id));
      }
    }

    const updatedUser = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
    res.json({ user: updatedUser[0], message: 'Profile updated successfully.' });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// ==========================================
// UNIFIED DASHBOARD SUMMARY
// ==========================================
app.get('/api/dashboard/summary', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const actor = req.dbUser!;
    if (actor.role === 'developer') {
      res.status(403).json({ error: 'Use the developer dashboard for platform metrics.' });
      return;
    }

    if (actor.role === 'student') {
      const [profile] = await db.select().from(studentProfiles).where(eq(studentProfiles.userId, actor.id)).limit(1);
      const attRows = await db.select().from(attendance).where(eq(attendance.studentUserId, actor.id));
      const presentCount = attRows.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendancePct = attRows.length > 0 ? Math.round((presentCount / attRows.length) * 100) : 0;

      const records = await db
        .select({
          id: academicRecords.id,
          courseId: academicRecords.courseId,
          courseCode: courses.code,
          courseTitle: courses.title,
          term: academicRecords.term,
          assessmentType: academicRecords.assessmentType,
          title: academicRecords.title,
          score: academicRecords.score,
          maxScore: academicRecords.maxScore,
          gradeLetter: academicRecords.gradeLetter,
          facultyRemark: academicRecords.facultyRemark,
        })
        .from(academicRecords)
        .innerJoin(courses, eq(academicRecords.courseId, courses.id))
        .where(eq(academicRecords.studentUserId, actor.id));

      const studentAssignments = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          dueDate: assignments.dueDate,
          status: assignments.status,
          score: assignments.score,
          courseCode: courses.code,
        })
        .from(assignments)
        .innerJoin(courses, eq(assignments.courseId, courses.id))
        .where(eq(assignments.studentUserId, actor.id));

      const [latestPrediction] = await db
        .select()
        .from(performancePredictions)
        .where(eq(performancePredictions.studentUserId, actor.id))
        .orderBy(desc(performancePredictions.createdAt))
        .limit(1);

      const [latestResume] = await db
        .select()
        .from(resumeAnalysisReports)
        .where(eq(resumeAnalysisReports.userId, actor.id))
        .orderBy(desc(resumeAnalysisReports.createdAt))
        .limit(1);

      const [latestCareer] = await db
        .select()
        .from(careerRecommendations)
        .where(eq(careerRecommendations.userId, actor.id))
        .orderBy(desc(careerRecommendations.createdAt))
        .limit(1);

      const [latestPath] = await db
        .select()
        .from(learningPaths)
        .where(eq(learningPaths.userId, actor.id))
        .orderBy(desc(learningPaths.createdAt))
        .limit(1);

      let learningStats = { totalModules: 0, completedModules: 0, progressPercent: 0, targetGoal: latestPath?.targetGoal || null };
      if (latestPath) {
        const mods = await db.select().from(learningModules).where(eq(learningModules.pathId, latestPath.id));
        const completed = mods.filter((m) => m.status === 'completed').length;
        const avgPct = mods.length > 0 ? Math.round(mods.reduce((s, m) => s + m.progressPercent, 0) / mods.length) : 0;
        learningStats = {
          totalModules: mods.length,
          completedModules: completed,
          progressPercent: avgPct,
          targetGoal: latestPath.targetGoal,
        };
      }

      const interviews = await db
        .select()
        .from(interviewSessions)
        .where(eq(interviewSessions.userId, actor.id))
        .orderBy(desc(interviewSessions.createdAt))
        .limit(5);

      const upcomingInstitutions = await db.select().from(institutions).limit(3);

      // Compute subject averages for charts
      const subjectMap = new Map<string, { course: string; total: number; count: number }>();
      for (const r of records) {
        const pct = (r.score / r.maxScore) * 100;
        const cur = subjectMap.get(r.courseCode) || { course: r.courseCode, total: 0, count: 0 };
        cur.total += pct;
        cur.count += 1;
        subjectMap.set(r.courseCode, cur);
      }
      const subjectChart = Array.from(subjectMap.values()).map((s) => ({
        subject: s.course,
        score: Math.round(s.total / s.count),
      }));

      res.json({
        role: 'student',
        profile,
        attendancePct,
        attendanceTotal: attRows.length,
        records,
        subjectChart,
        assignments: studentAssignments,
        latestPrediction: latestPrediction ?? null,
        latestResume: latestResume ?? null,
        latestCareer: latestCareer ?? null,
        learningStats,
        interviews,
        upcomingInstitutions,
      });
      return;
    }

    if (actor.role === 'faculty') {
      const assignedProfiles = await db
        .select({
          userId: users.id,
          fullName: users.fullName,
          email: users.email,
          studentCode: studentProfiles.studentCode,
          department: studentProfiles.department,
          cgpa: studentProfiles.cgpa,
          semester: studentProfiles.semester,
        })
        .from(studentProfiles)
        .innerJoin(users, eq(studentProfiles.userId, users.id))
        .where(and(eq(studentProfiles.assignedFacultyId, actor.id), eq(users.universityId, getUniversityId(actor))));

      const myCourses = await db
        .select()
        .from(courses)
        .where(and(eq(courses.facultyUserId, actor.id), eq(courses.universityId, getUniversityId(actor))));
      const allRecords = await db.select().from(academicRecords);
      const allAtt = await db.select().from(attendance);

      const studentSummaries = assignedProfiles.map((st) => {
        const stAtt = allAtt.filter((a) => a.studentUserId === st.userId);
        const present = stAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
        const attPct = stAtt.length ? Math.round((present / stAtt.length) * 100) : 100;
        const stRec = allRecords.filter((r) => r.studentUserId === st.userId);
        const avgScore = stRec.length
          ? Math.round(stRec.reduce((sum, r) => sum + (r.score / r.maxScore) * 100, 0) / stRec.length)
          : 0;
        return { ...st, attendancePct: attPct, avgScore };
      });

      res.json({
        role: 'faculty',
        assignedStudents: studentSummaries,
        courses: myCourses,
      });
      return;
    }

    // Admin overview
    const allUsers = await db.select().from(users).where(eq(users.universityId, getUniversityId(actor)));
    const allCourses = await db.select().from(courses).where(eq(courses.universityId, getUniversityId(actor)));
    const studentIds = allUsers.filter((row) => row.role === 'student').map((row) => row.id);
    const allRecords = studentIds.length
      ? await db.select().from(academicRecords).where(inArray(academicRecords.studentUserId, studentIds))
      : [];
    const allAtt = studentIds.length
      ? await db.select().from(attendance).where(inArray(attendance.studentUserId, studentIds))
      : [];
    const [{ value: predictionsCount }] = studentIds.length
      ? await db.select({ value: count() }).from(performancePredictions).where(inArray(performancePredictions.studentUserId, studentIds))
      : [{ value: 0 }];
    const [{ value: resumesCount }] = studentIds.length
      ? await db.select({ value: count() }).from(resumeAnalysisReports).where(inArray(resumeAnalysisReports.userId, studentIds))
      : [{ value: 0 }];

    res.json({
      role: 'admin',
      metrics: {
        totalUsers: allUsers.length,
        totalStudents: allUsers.filter((u) => u.role === 'student').length,
        totalFaculty: allUsers.filter((u) => u.role === 'faculty').length,
        totalCourses: allCourses.length,
        totalEvaluations: allRecords.length,
        avgAttendancePct: allAtt.length
          ? Math.round((allAtt.filter((a) => a.status !== 'absent').length / allAtt.length) * 100)
          : 0,
        predictionsRun: predictionsCount,
        resumesAnalyzed: resumesCount,
      },
      courses: allCourses,
    });
  } catch (error) {
    console.error('Dashboard summary error:', error);
    res.status(500).json({ error: 'Failed to load dashboard summary.' });
  }
});

// ==========================================
// MODULE 2: SMART STUDENT MANAGEMENT
// ==========================================
app.get('/api/students', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const actor = req.dbUser!;

    if (actor.role === 'student') {
      const rows = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          department: users.department,
          studentCode: studentProfiles.studentCode,
          semester: studentProfiles.semester,
          cgpa: studentProfiles.cgpa,
          targetCareer: studentProfiles.targetCareer,
        })
        .from(users)
        .innerJoin(studentProfiles, eq(users.id, studentProfiles.userId))
        .where(eq(users.id, actor.id));
      res.json({ students: rows });
      return;
    }

    const baseQuery = db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        department: users.department,
        studentCode: studentProfiles.studentCode,
        semester: studentProfiles.semester,
        cgpa: studentProfiles.cgpa,
        targetCareer: studentProfiles.targetCareer,
        assignedFacultyId: studentProfiles.assignedFacultyId,
      })
      .from(users)
      .innerJoin(studentProfiles, eq(users.id, studentProfiles.userId));

    const rows =
      actor.role === 'faculty'
        ? await baseQuery.where(
            and(
              eq(users.universityId, getUniversityId(actor)),
              eq(studentProfiles.assignedFacultyId, actor.id),
            ),
          )
        : await baseQuery.where(eq(users.universityId, getUniversityId(actor)));

    res.json({ students: rows });
  } catch (error) {
    console.error('Fetch students error:', error);
    res.status(500).json({ error: 'Failed to load students.' });
  }
});

app.get('/api/students/:id', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId)) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    if (!(await canAccessStudent(req.dbUser!, studentId))) {
      res.status(403).json({ error: 'You do not have permission to view this student record.' });
      return;
    }

    const [student] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        department: users.department,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(eq(users.id, studentId))
      .limit(1);

    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const [profile] = await db.select().from(studentProfiles).where(eq(studentProfiles.userId, studentId)).limit(1);
    const attRows = await db
      .select({
        id: attendance.id,
        date: attendance.date,
        status: attendance.status,
        courseCode: courses.code,
        courseTitle: courses.title,
      })
      .from(attendance)
      .innerJoin(courses, eq(attendance.courseId, courses.id))
      .where(and(eq(attendance.studentUserId, studentId), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .orderBy(desc(attendance.date));

    const records = await db
      .select({
        id: academicRecords.id,
        term: academicRecords.term,
        assessmentType: academicRecords.assessmentType,
        title: academicRecords.title,
        score: academicRecords.score,
        maxScore: academicRecords.maxScore,
        gradeLetter: academicRecords.gradeLetter,
        facultyRemark: academicRecords.facultyRemark,
        courseCode: courses.code,
        courseTitle: courses.title,
        recordedAt: academicRecords.recordedAt,
      })
      .from(academicRecords)
      .innerJoin(courses, eq(academicRecords.courseId, courses.id))
      .where(and(eq(academicRecords.studentUserId, studentId), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .orderBy(desc(academicRecords.recordedAt));

    const studentAssignments = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        dueDate: assignments.dueDate,
        status: assignments.status,
        score: assignments.score,
        maxScore: assignments.maxScore,
        courseCode: courses.code,
      })
      .from(assignments)
      .innerJoin(courses, eq(assignments.courseId, courses.id))
      .where(and(eq(assignments.studentUserId, studentId), eq(courses.universityId, getUniversityId(req.dbUser!))));

    res.json({ student, profile, attendance: attRows, academicRecords: records, assignments: studentAssignments });
  } catch (error) {
    console.error('Student detail error:', error);
    res.status(500).json({ error: 'Failed to load student details.' });
  }
});

app.put('/api/students/:id', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId)) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    if (!(await canAccessStudent(req.dbUser!, studentId))) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const { cgpa, semester, targetCareer, department } = req.body as {
      cgpa?: number;
      semester?: number;
      targetCareer?: string;
      department?: string;
    };

    await db
      .update(studentProfiles)
      .set({
        ...(typeof cgpa === 'number' ? { cgpa } : {}),
        ...(typeof semester === 'number' ? { semester } : {}),
        ...(typeof targetCareer === 'string' ? { targetCareer } : {}),
        ...(typeof department === 'string' ? { department } : {}),
        updatedAt: new Date(),
      })
      .where(eq(studentProfiles.userId, studentId));

    res.json({ message: 'Student profile updated.' });
  } catch (error) {
    console.error('Update student error:', error);
    res.status(500).json({ error: 'Failed to update student record.' });
  }
});

app.get('/api/courses', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select({
        id: courses.id,
        code: courses.code,
        title: courses.title,
        department: courses.department,
        credits: courses.credits,
        semester: courses.semester,
        facultyUserId: courses.facultyUserId,
        facultyName: users.fullName,
      })
      .from(courses)
      .leftJoin(users, eq(courses.facultyUserId, users.id))
      .where(eq(courses.universityId, getUniversityId(req.dbUser!)));
    res.json({ courses: rows });
  } catch (error) {
    console.error('Courses fetch error:', error);
    res.status(500).json({ error: 'Failed to load courses.' });
  }
});

app.post('/api/courses', requireAuth, requireUniversity, requireRole('admin'), async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const { code, title, department, credits, semester, facultyUserId } = req.body as {
      code?: string;
      title?: string;
      department?: string;
      credits?: number;
      semester?: string;
      facultyUserId?: number;
    };
    if (!code || !title || !department) {
      res.status(400).json({ error: 'Course code, title, and department are required.' });
      return;
    }
    if (facultyUserId) {
      const [faculty] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, facultyUserId), eq(users.role, 'faculty'), eq(users.universityId, getUniversityId(actor))))
        .limit(1);
      if (!faculty) {
        res.status(400).json({ error: 'Selected faculty member does not belong to this university.' });
        return;
      }
    }
    const [created] = await db
      .insert(courses)
      .values({
        universityId: getUniversityId(actor),
        code: code.trim().toUpperCase(),
        title: title.trim(),
        department: department.trim(),
        credits: Number(credits) || 4,
        semester: semester?.trim() || 'Fall 2026',
        facultyUserId: facultyUserId || null,
      })
      .returning();
    res.status(201).json({ course: created });
  } catch (error) {
    console.error('Create course error:', error);
    res.status(500).json({ error: 'Failed to create course.' });
  }
});

app.post('/api/attendance', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const { studentUserId, courseId, date, status } = req.body as {
      studentUserId?: number;
      courseId?: number;
      date?: string;
      status?: 'present' | 'absent' | 'late';
    };
    if (!studentUserId || !courseId || !date || !status) {
      res.status(400).json({ error: 'studentUserId, courseId, date, and status are required.' });
      return;
    }
    if (!(await canAccessStudent(req.dbUser!, Number(studentUserId)))) {
      res.status(403).json({ error: 'You are not assigned to this student.' });
      return;
    }
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, Number(courseId)), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .limit(1);
    if (!course) {
      res.status(404).json({ error: 'Course not found in your university.' });
      return;
    }
    const [inserted] = await db
      .insert(attendance)
      .values({
        studentUserId: Number(studentUserId),
        courseId: Number(courseId),
        date,
        status,
        recordedBy: req.dbUser!.id,
      })
      .returning();
    res.status(201).json({ record: inserted });
  } catch (error) {
    console.error('Attendance post error:', error);
    res.status(500).json({ error: 'Failed to record attendance.' });
  }
});

app.get('/api/attendance/:student_id', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = Number(req.params.student_id);
    if (!(await canAccessStudent(req.dbUser!, studentId))) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const rows = await db
      .select({
        id: attendance.id,
        date: attendance.date,
        status: attendance.status,
        courseCode: courses.code,
        courseTitle: courses.title,
      })
      .from(attendance)
      .innerJoin(courses, eq(attendance.courseId, courses.id))
      .where(and(eq(attendance.studentUserId, studentId), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .orderBy(desc(attendance.date));
    res.json({ attendance: rows });
  } catch (error) {
    console.error('Get attendance error:', error);
    res.status(500).json({ error: 'Failed to load attendance.' });
  }
});

app.post('/api/academic-records', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const { studentUserId, courseId, term, assessmentType, title, score, maxScore, facultyRemark } = req.body as {
      studentUserId?: number;
      courseId?: number;
      term?: string;
      assessmentType?: string;
      title?: string;
      score?: number;
      maxScore?: number;
      facultyRemark?: string;
    };
    if (!studentUserId || !courseId || !title || score === undefined) {
      res.status(400).json({ error: 'Student, course, title, and score are required.' });
      return;
    }
    if (!(await canAccessStudent(req.dbUser!, Number(studentUserId)))) {
      res.status(403).json({ error: 'You are not assigned to this student.' });
      return;
    }
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, Number(courseId)), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .limit(1);
    if (!course) {
      res.status(404).json({ error: 'Course not found in your university.' });
      return;
    }
    const maxVal = Number(maxScore) || 100;
    const pct = (Number(score) / maxVal) * 100;
    const gradeLetter =
      pct >= 92 ? 'A+' : pct >= 85 ? 'A' : pct >= 80 ? 'A-' : pct >= 75 ? 'B+' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : 'D';

    const [created] = await db
      .insert(academicRecords)
      .values({
        studentUserId: Number(studentUserId),
        courseId: Number(courseId),
        term: term || 'Sem 6',
        assessmentType: assessmentType || 'midterm',
        title: title.trim(),
        score: Number(score),
        maxScore: maxVal,
        gradeLetter,
        facultyRemark: facultyRemark?.trim() || null,
        recordedBy: req.dbUser!.id,
      })
      .returning();

    await db.insert(notifications).values({
      userId: Number(studentUserId),
      title: `New Grade Posted: ${title.trim()}`,
      body: `Score: ${score}/${maxVal} (${gradeLetter})`,
      category: 'academic',
    });

    res.status(201).json({ record: created });
  } catch (error) {
    console.error('Create academic record error:', error);
    res.status(500).json({ error: 'Failed to save academic record.' });
  }
});

app.get('/api/academic-records/:student_id', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = Number(req.params.student_id);
    if (!(await canAccessStudent(req.dbUser!, studentId))) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const rows = await db
      .select({
        id: academicRecords.id,
        term: academicRecords.term,
        assessmentType: academicRecords.assessmentType,
        title: academicRecords.title,
        score: academicRecords.score,
        maxScore: academicRecords.maxScore,
        gradeLetter: academicRecords.gradeLetter,
        facultyRemark: academicRecords.facultyRemark,
        courseCode: courses.code,
        courseTitle: courses.title,
        recordedAt: academicRecords.recordedAt,
      })
      .from(academicRecords)
      .innerJoin(courses, eq(academicRecords.courseId, courses.id))
      .where(and(eq(academicRecords.studentUserId, studentId), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .orderBy(desc(academicRecords.recordedAt));
    res.json({ records: rows });
  } catch (error) {
    console.error('Get academic records error:', error);
    res.status(500).json({ error: 'Failed to load academic records.' });
  }
});

app.put('/api/assignments/:id', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { status, score } = req.body as { status?: string; score?: number };
    const [existing] = await db
      .select({
        id: assignments.id,
        studentUserId: assignments.studentUserId,
        courseId: assignments.courseId,
        status: assignments.status,
      })
      .from(assignments)
      .innerJoin(courses, eq(assignments.courseId, courses.id))
      .where(and(eq(assignments.id, id), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }
    if (!(await canAccessStudent(req.dbUser!, existing.studentUserId))) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const [updated] = await db
      .update(assignments)
      .set({
        status: status || existing.status,
        ...(typeof score === 'number' && req.dbUser!.role !== 'student' ? { score } : {}),
      })
      .where(eq(assignments.id, id))
      .returning();
    res.json({ assignment: updated });
  } catch (error) {
    console.error('Update assignment error:', error);
    res.status(500).json({ error: 'Failed to update assignment.' });
  }
});

// ==========================================
// ADMIN MANAGEMENT ROUTES
// ==========================================
app.get('/api/admin/users', requireAuth, requireUniversity, requireRole('admin'), async (req: AuthRequest, res: Response) => {
  try {
    const allUsers = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        department: users.department,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.universityId, getUniversityId(req.dbUser!)))
      .orderBy(desc(users.createdAt));
    res.json({ users: allUsers });
  } catch (error) {
    console.error('Admin users error:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

app.put('/api/admin/users/:id', requireAuth, requireUniversity, requireRole('admin'), async (req: AuthRequest, res: Response) => {
  try {
    const targetId = Number(req.params.id);
    const { role, department, isActive } = req.body as {
      role?: 'student' | 'faculty' | 'admin';
      department?: string;
      isActive?: boolean;
    };
    if (role && !['student', 'faculty', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Choose a valid university role.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({
        ...(role ? { role } : {}),
        ...(department ? { department } : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(
        eq(users.id, targetId),
        eq(users.universityId, getUniversityId(req.dbUser!)),
        eq(users.isDemo, req.dbUser!.isDemo),
      ))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        department: users.department,
        isActive: users.isActive,
      });
    if (!updated) {
      res.status(404).json({ error: 'User not found in your university.' });
      return;
    }
    res.json({ user: updated });
  } catch (error) {
    console.error('Admin update user error:', error);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

app.post('/api/reports', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const { category, message } = req.body as { category?: string; message?: string };
    const cleanCategory = category?.trim().toLowerCase();
    const cleanMessage = message?.trim();
    if (actor.role === 'developer') {
      res.status(403).json({ error: 'Developer accounts cannot submit user reports.' });
      return;
    }
    if (!['bug', 'account', 'suggestion', 'other'].includes(cleanCategory || '') || !cleanMessage || cleanMessage.length < 10 || cleanMessage.length > 2000) {
      res.status(400).json({ error: 'Choose a report category and enter a message between 10 and 2,000 characters.' });
      return;
    }
    const [report] = await db
      .insert(userReports)
      .values({
        userId: actor.id,
        universityId: actor.universityId,
        category: cleanCategory!,
        message: cleanMessage,
      })
      .returning({ id: userReports.id, createdAt: userReports.createdAt });
    res.status(201).json({ report, message: 'Your report was sent to the developer.' });
  } catch (error) {
    console.error('User report submission error:', error);
    res.status(500).json({ error: 'Could not submit your report.' });
  }
});

app.get('/api/ratings/me', requireAuth, async (req: AuthRequest, res: Response) => {
  if (req.dbUser!.role === 'developer') {
    res.status(403).json({ error: 'Developer accounts cannot rate the app.' });
    return;
  }
  try {
    const [existing] = await db
      .select({ rating: appRatings.rating })
      .from(appRatings)
      .where(eq(appRatings.userId, req.dbUser!.id))
      .limit(1);
    res.json({ rating: existing?.rating ?? null });
  } catch (error) {
    console.error('Load app rating error:', error);
    res.status(500).json({ error: 'Could not load your rating.' });
  }
});

app.post('/api/ratings', requireAuth, async (req: AuthRequest, res: Response) => {
  if (req.dbUser!.role === 'developer') {
    res.status(403).json({ error: 'Developer accounts cannot rate the app.' });
    return;
  }
  const { rating } = req.body as { rating?: number };
  if (!Number.isInteger(rating) || rating! < 1 || rating! > 5) {
    res.status(400).json({ error: 'Choose a rating from 1 to 5 stars.' });
    return;
  }
  try {
    const [saved] = await db
      .insert(appRatings)
      .values({ userId: req.dbUser!.id, rating: rating! })
      .onConflictDoUpdate({
        target: appRatings.userId,
        set: { rating: rating!, updatedAt: new Date() },
      })
      .returning({ rating: appRatings.rating });
    res.json({ rating: saved.rating, message: 'Thanks for rating Scholaris.' });
  } catch (error) {
    console.error('Save app rating error:', error);
    res.status(500).json({ error: 'Could not save your rating.' });
  }
});

app.get('/api/developer/settings', requireAuth, requireRole('developer'), async (_req: AuthRequest, res: Response) => {
  try {
    res.json({ demoLoginEnabled: await isDemoLoginEnabled() });
  } catch (error) {
    console.error('Developer platform settings error:', error);
    res.status(500).json({ error: 'Could not load platform settings.' });
  }
});

app.put('/api/developer/settings/demo-login', requireAuth, requireRole('developer'), async (req: AuthRequest, res: Response) => {
  const { enabled } = req.body as { enabled?: boolean };
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ error: 'Mock login setting must be a boolean.' });
    return;
  }
  try {
    await db
      .insert(platformSettings)
      .values({ key: DEMO_LOGIN_SETTING_KEY, value: String(enabled), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value: String(enabled), updatedAt: new Date() },
      });
    res.json({ demoLoginEnabled: enabled });
  } catch (error) {
    console.error('Update mock login setting error:', error);
    res.status(500).json({ error: 'Could not update mock login setting.' });
  }
});

app.get('/api/developer/metrics', requireAuth, requireRole('developer'), async (_req: AuthRequest, res: Response) => {
  try {
    const now = Date.now();
    const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const onlineSince = new Date(now - 5 * 60 * 1000);
    const [
      [userCount],
      [bannedCount],
      [universityCount],
      [apiCallsToday],
      [aiCallsToday],
      [sandboxApiCallsToday],
      [ratingSummary],
      [openReports],
      [courseRows],
      [recordRows],
      [attendanceRows],
      [eventRows],
      onlineRows,
      routeRows,
    ] = await Promise.all([
      db.select({ value: count() }).from(users).where(and(eq(users.isDemo, false), ne(users.role, 'developer'))),
      db.select({ value: count() }).from(users).where(and(eq(users.isActive, false), eq(users.isDemo, false), ne(users.role, 'developer'))),
      db.select({ value: count() }).from(universities).where(eq(universities.isDemo, false)),
      db.select({ value: count() }).from(apiUsageEvents).where(gte(apiUsageEvents.createdAt, dayAgo)),
      db.select({ value: count() }).from(apiUsageEvents).where(and(gte(apiUsageEvents.createdAt, dayAgo), like(apiUsageEvents.path, '/api/ai/%'))),
      db.select({ value: count() })
        .from(apiUsageEvents)
        .innerJoin(users, eq(apiUsageEvents.userId, users.id))
        .where(and(gte(apiUsageEvents.createdAt, dayAgo), eq(users.isDemo, true))),
      db.select({ count: count(), average: avg(appRatings.rating) }).from(appRatings),
      db.select({ value: count() }).from(userReports),
      db.select({ value: count() }).from(courses),
      db.select({ value: count() }).from(academicRecords),
      db.select({ value: count() }).from(attendance),
      db.select({ value: count() }).from(apiUsageEvents),
      db.select({ userId: apiUsageEvents.userId })
        .from(apiUsageEvents)
        .innerJoin(users, eq(apiUsageEvents.userId, users.id))
        .where(and(
          gte(apiUsageEvents.createdAt, onlineSince),
          isNotNull(apiUsageEvents.userId),
          eq(users.isDemo, false),
        ))
        .groupBy(apiUsageEvents.userId),
      db.select({ path: apiUsageEvents.path, requests: count() })
        .from(apiUsageEvents)
        .where(gte(apiUsageEvents.createdAt, dayAgo))
        .groupBy(apiUsageEvents.path)
        .orderBy(desc(count()))
        .limit(8),
    ]);
    const databaseSizeResult = await db.execute(sql`SELECT pg_database_size(current_database()) AS bytes`);
    const databaseSizeBytes = Number(databaseSizeResult.rows[0]?.['bytes'] ?? 0);

    res.json({
      metrics: {
        users: userCount.value,
        bannedUsers: bannedCount.value,
        universities: universityCount.value,
        onlineUsers: onlineRows.length,
        apiRequests24h: apiCallsToday.value,
        aiRequests24h: aiCallsToday.value,
        sandboxApiRequests24h: sandboxApiCallsToday.value,
        ratingCount: ratingSummary.count,
        averageRating: Number(ratingSummary.average ?? 0),
        openReports: openReports.value,
        databaseRecords: courseRows.value + recordRows.value + attendanceRows.value + eventRows.value,
        databaseSizeBytes,
      },
      busiestApiRoutes: routeRows,
    });
  } catch (error) {
    console.error('Developer metrics error:', error);
    res.status(500).json({ error: 'Could not load developer metrics.' });
  }
});

app.get('/api/developer/users', requireAuth, requireRole('developer'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
        universityName: universities.name,
      })
      .from(users)
      .leftJoin(universities, eq(users.universityId, universities.id))
      .where(eq(users.isDemo, false))
      .orderBy(desc(users.createdAt))
      .limit(500);
    res.json({ users: rows.filter((user) => user.role !== 'developer') });
  } catch (error) {
    console.error('Developer users error:', error);
    res.status(500).json({ error: 'Could not load users.' });
  }
});

app.put('/api/developer/users/:id', requireAuth, requireRole('developer'), async (req: AuthRequest, res: Response) => {
  try {
    const targetId = Number(req.params.id);
    const { isActive } = req.body as { isActive?: boolean };
    if (!Number.isInteger(targetId) || typeof isActive !== 'boolean') {
      res.status(400).json({ error: 'A valid user ID and active state are required.' });
      return;
    }
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target || target.isDemo || target.role === 'developer' || target.id === req.dbUser!.id) {
      res.status(404).json({ error: 'User not found or cannot be managed.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ isActive, updatedAt: new Date() })
      .where(eq(users.id, targetId))
      .returning({ id: users.id, isActive: users.isActive });
    res.json({ user: updated });
  } catch (error) {
    console.error('Developer user update error:', error);
    res.status(500).json({ error: 'Could not update user status.' });
  }
});

app.get('/api/developer/reports', requireAuth, requireRole('developer'), async (_req: AuthRequest, res: Response) => {
  try {
    const reports = await db
      .select({
        id: userReports.id,
        category: userReports.category,
        message: userReports.message,
        createdAt: userReports.createdAt,
        reporterName: users.fullName,
        reporterEmail: users.email,
        universityName: universities.name,
      })
      .from(userReports)
      .innerJoin(users, eq(userReports.userId, users.id))
      .leftJoin(universities, eq(userReports.universityId, universities.id))
      .orderBy(desc(userReports.createdAt))
      .limit(500);
    res.json({ reports });
  } catch (error) {
    console.error('Developer reports error:', error);
    res.status(500).json({ error: 'Could not load reports.' });
  }
});

app.delete('/api/developer/reports', requireAuth, requireRole('developer'), async (_req: AuthRequest, res: Response) => {
  try {
    const removed = await db.delete(userReports).returning({ id: userReports.id });
    res.json({ cleared: removed.length });
  } catch (error) {
    console.error('Developer report clear error:', error);
    res.status(500).json({ error: 'Could not clear reports.' });
  }
});

// ==========================================
// MODULE 1: AI ADMISSION ASSISTANT
// ==========================================
app.get('/api/ai/admission/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const messages = await db
      .select()
      .from(admissionQueries)
      .where(eq(admissionQueries.userId, req.dbUser!.id))
      .orderBy(admissionQueries.createdAt);
    const [latestRec] = await db
      .select()
      .from(collegeRecommendations)
      .where(eq(collegeRecommendations.userId, req.dbUser!.id))
      .orderBy(desc(collegeRecommendations.createdAt))
      .limit(1);

    res.json({ messages, latestRecommendation: latestRec ?? null });
  } catch (error) {
    console.error('Admission history error:', error);
    res.status(500).json({ error: 'Failed to load admission history.' });
  }
});

app.post('/api/ai/admission/chat', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const { message } = req.body as { message?: string };
    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Please enter an admission question.' });
      return;
    }

    const userId = req.dbUser!.id;
    const history = await db
      .select()
      .from(admissionQueries)
      .where(eq(admissionQueries.userId, userId))
      .orderBy(admissionQueries.createdAt);

    const verifiedInstitutions = await db.select().from(institutions);

    await db.insert(admissionQueries).values({
      userId,
      role: 'user',
      message: message.trim(),
      verifiedFactsUsed: [],
    });

    const aiOutput = await runAdmissionChatAI(
      message.trim(),
      history.map((h) => ({ role: h.role, message: h.message })),
      verifiedInstitutions,
    );

    const [savedReply] = await db
      .insert(admissionQueries)
      .values({
        userId,
        role: 'assistant',
        message: aiOutput.reply,
        verifiedFactsUsed: aiOutput.verifiedFactsUsed,
      })
      .returning();

    res.json({
      reply: savedReply,
      suggestedFollowUps: aiOutput.suggestedFollowUps,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Admission chat failed.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/ai/admission/recommendations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const {
      programCategory,
      qualification,
      cgpa,
      academicScoreLabel,
      preferredCourse,
      preferredLocation,
      budgetUsd,
      budgetInr,
      examScores,
      structuredExams,
      includeLiveWebSearch,
    } = req.body as {
      programCategory?: string;
      qualification?: string;
      cgpa?: number;
      academicScoreLabel?: string;
      preferredCourse?: string;
      preferredLocation?: string;
      budgetUsd?: number;
      budgetInr?: number;
      examScores?: string;
      structuredExams?: Record<string, string>;
      includeLiveWebSearch?: boolean;
    };

    const verifiedInstitutions = await db.select().from(institutions);
    const effectiveBudgetUsd = budgetInr ? Math.round(Number(budgetInr) / 84) : Number(budgetUsd) || 45000;

    const profileInput = {
      programCategory: programCategory || 'pg_engineering',
      qualification: qualification || 'B.Tech / B.S. Computer Science',
      cgpa: Number(cgpa) || 8.4,
      academicScoreLabel: academicScoreLabel || '',
      preferredCourse: preferredCourse || 'M.Tech / M.S. in Artificial Intelligence & Computer Science',
      preferredLocation: preferredLocation || 'India',
      budgetUsd: effectiveBudgetUsd,
      budgetInr: budgetInr ? Number(budgetInr) : undefined,
      examScores: examScores || 'GATE CS 680',
      structuredExams: structuredExams || {},
    };

    const recommendations = await runAdmissionRecommendationsAI(profileInput, verifiedInstitutions);

    let liveWebInsights: Awaited<ReturnType<typeof runLiveIndianUniversitySearchAI>> | null = null;
    if (includeLiveWebSearch) {
      try {
        liveWebInsights = await runLiveIndianUniversitySearchAI({
          query: `Best Indian universities & colleges for ${profileInput.preferredCourse} accepting ${profileInput.examScores} in ${profileInput.preferredLocation}`,
          programCategory: profileInput.programCategory,
          examScores: profileInput.examScores,
          location: profileInput.preferredLocation,
          budgetInr: profileInput.budgetInr,
        });
      } catch {
        liveWebInsights = null;
      }
    }

    const [saved] = await db
      .insert(collegeRecommendations)
      .values({
        userId: req.dbUser!.id,
        profileSnapshot: profileInput,
        recommendations,
      })
      .returning();

    res.json({ report: saved, liveWebInsights });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to generate college recommendations.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/ai/admission/live-lookup', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { query, programCategory, examScores, location, budgetInr } = req.body as {
      query?: string;
      programCategory?: string;
      examScores?: string;
      location?: string;
      budgetInr?: number;
    };

    if (!query || !query.trim()) {
      res.status(400).json({ error: 'Please enter a university, college, or entrance exam query.' });
      return;
    }

    const result = await runLiveIndianUniversitySearchAI({
      query: query.trim(),
      programCategory,
      examScores,
      location,
      budgetInr: budgetInr ? Number(budgetInr) : undefined,
    });

    res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Live university lookup failed.';
    res.status(502).json({ error: msg });
  }
});

// ==========================================
// MODULE 3: STUDENT PERFORMANCE PREDICTION
// ==========================================
app.post('/api/ai/performance/predict', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const actor = req.dbUser!;
    const targetStudentId = Number((req.body as { studentUserId?: number })?.studentUserId || actor.id);

    if (!(await canAccessStudent(actor, targetStudentId))) {
      res.status(403).json({ error: 'Access denied for this student.' });
      return;
    }

    const [targetUser] = await db.select().from(users).where(eq(users.id, targetStudentId)).limit(1);
    if (!targetUser) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const attRows = await db
      .select({ status: attendance.status, courseId: attendance.courseId })
      .from(attendance)
      .where(eq(attendance.studentUserId, targetStudentId));
    const records = await db
      .select({
        courseId: academicRecords.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        assessmentType: academicRecords.assessmentType,
        score: academicRecords.score,
        maxScore: academicRecords.maxScore,
      })
      .from(academicRecords)
      .innerJoin(courses, eq(academicRecords.courseId, courses.id))
      .where(eq(academicRecords.studentUserId, targetStudentId));
    const assignRows = await db.select().from(assignments).where(eq(assignments.studentUserId, targetStudentId));

    const attendanceRate =
      attRows.length > 0
        ? (attRows.filter((a) => a.status === 'present' || a.status === 'late').length / attRows.length) * 100
        : 86;

    const completedAssignments = assignRows.filter((a) => a.status === 'graded' || a.status === 'submitted').length;
    const assignmentCompletionRate = assignRows.length > 0 ? (completedAssignments / assignRows.length) * 100 : 85;

    const midterms = records.filter((r) => r.assessmentType === 'midterm' || r.assessmentType === 'final');
    const midtermAverage =
      midterms.length > 0
        ? midterms.reduce((s, r) => s + (r.score / r.maxScore) * 100, 0) / midterms.length
        : 80;

    const quizLabs = records.filter((r) => r.assessmentType === 'lab' || r.assessmentType === 'quiz' || r.assessmentType === 'assignment');
    const quizLabAverage =
      quizLabs.length > 0
        ? quizLabs.reduce((s, r) => s + (r.score / r.maxScore) * 100, 0) / quizLabs.length
        : midtermAverage;

    const studyConsistency = attendanceRate * 0.5 + assignmentCompletionRate * 0.5;

    const mlResult = performanceMlModel.analyzeStudent({
      attendanceRate,
      assignmentCompletionRate,
      midtermAverage,
      quizLabAverage,
      studyConsistency,
    });

    // Identify per-subject academic difficulty
    const subjectStats = new Map<number, { code: string; title: string; scores: number[]; attTotal: number; attPresent: number }>();
    for (const r of records) {
      const entry = subjectStats.get(r.courseId) || {
        code: r.courseCode,
        title: r.courseTitle,
        scores: [],
        attTotal: 0,
        attPresent: 0,
      };
      entry.scores.push((r.score / r.maxScore) * 100);
      subjectStats.set(r.courseId, entry);
    }
    for (const a of attRows) {
      const entry = subjectStats.get(a.courseId);
      if (entry) {
        entry.attTotal += 1;
        if (a.status !== 'absent') entry.attPresent += 1;
      }
    }

    const atRiskSubjects = Array.from(subjectStats.values())
      .map((s) => {
        const avg = Math.round(s.scores.reduce((a, b) => a + b, 0) / Math.max(1, s.scores.length));
        const attPct = s.attTotal > 0 ? Math.round((s.attPresent / s.attTotal) * 100) : Math.round(attendanceRate);
        return {
          courseCode: s.code,
          courseTitle: s.title,
          currentAverage: avg,
          attendancePct: attPct,
          riskNote:
            avg < 72 || attPct < 75
              ? 'Requires focused revision & faculty office-hour review'
              : avg < 82
                ? 'Moderate standing — strengthen upcoming assessment prep'
                : 'On track with strong conceptual mastery',
        };
      })
      .sort((a, b) => a.currentAverage - b.currentAverage);

    let aiRecommendations: string[] = [];
    let aiWarning: string | null = null;
    try {
      aiRecommendations = await runPerformanceImprovementAI(targetUser.fullName, {
        predictedScoreRange: mlResult.predictedScoreRange,
        riskLevel: mlResult.riskLevel,
        atRiskSubjects,
        contributingFactors: mlResult.contributingFactors.map((f) => ({
          factor: f.factor,
          value: f.value,
          direction: f.direction,
        })),
      });
    } catch (aiErr: unknown) {
      aiWarning = aiErr instanceof Error ? aiErr.message : 'AI advisory tips temporarily unavailable.';
    }

    const [saved] = await db
      .insert(performancePredictions)
      .values({
        studentUserId: targetStudentId,
        predictedScoreRange: mlResult.predictedScoreRange,
        predictedGpa: mlResult.predictedGpa,
        riskLevel: mlResult.riskLevel,
        confidenceScore: mlResult.confidenceScore,
        modelMetrics: mlResult.modelMetrics,
        contributingFactors: mlResult.contributingFactors,
        atRiskSubjects,
        aiRecommendations,
      })
      .returning();

    res.json({ prediction: saved, aiWarning });
  } catch (error: unknown) {
    console.error('Prediction error:', error);
    const msg = error instanceof Error ? error.message : 'Failed to run performance prediction.';
    res.status(502).json({ error: msg });
  }
});

app.get('/api/ai/performance/:student_id', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = Number(req.params.student_id);
    if (!(await canAccessStudent(req.dbUser!, studentId))) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const rows = await db
      .select()
      .from(performancePredictions)
      .where(eq(performancePredictions.studentUserId, studentId))
      .orderBy(desc(performancePredictions.createdAt))
      .limit(5);
    res.json({ predictions: rows, modelMetrics: performanceMlModel.metrics });
  } catch (error) {
    console.error('Get predictions error:', error);
    res.status(500).json({ error: 'Failed to fetch performance predictions.' });
  }
});

// ==========================================
// MODULE 4: AI RESUME ANALYZER
// ==========================================
app.post('/api/ai/resume/analyze', requireAuth, upload.single('file'), async (req: AuthRequest, res: Response) => {
  try {
    const { targetRole, jobDescription, resumeText } = req.body as {
      targetRole?: string;
      jobDescription?: string;
      resumeText?: string;
    };

    const roleTitle = (targetRole || 'Software Engineer').trim();
    const jdText = (jobDescription || '').trim();
    let extractedText = (resumeText || '').trim();
    let fileName = 'pasted-resume.txt';
    let mimeType = 'text/plain';

    if (req.file) {
      fileName = req.file.originalname;
      mimeType = req.file.mimetype;
      const ext = path.extname(fileName).toLowerCase();

      if (ext === '.docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        const result = await mammoth.extractRawText({ buffer: req.file.buffer });
        extractedText = result.value.trim();
      } else if (ext === '.pdf' || mimeType === 'application/pdf') {
        const parser = new PDFParse({ data: req.file.buffer });
        try {
          extractedText = (await parser.getText()).text.trim();
        } finally {
          await parser.destroy();
        }
      } else {
        extractedText = req.file.buffer.toString('utf8').trim();
      }
    }

    if (extractedText.length < 40) {
      res.status(400).json({ error: 'Please upload a text-based PDF/DOCX resume or paste at least 40 characters of resume text.' });
      return;
    }

    const analysis = await runResumeAnalysisAI({
      resumeText: extractedText,
      targetRole: roleTitle,
      jobDescription: jdText,
    });

    const finalText = (analysis.extractedText as string | undefined) || extractedText;

    const [savedResume] = await db
      .insert(resumes)
      .values({
        userId: req.dbUser!.id,
        fileName,
        mimeType,
        rawText: finalText,
        targetRole: roleTitle,
        jobDescription: jdText,
      })
      .returning();

    const [savedReport] = await db
      .insert(resumeAnalysisReports)
      .values({
        resumeId: savedResume.id,
        userId: req.dbUser!.id,
        atsCompatibilityScore: analysis.atsCompatibilityScore ?? 72,
        jobMatchScore: analysis.jobMatchScore ?? 70,
        readabilityScore: analysis.readabilityScore ?? 78,
        structureScore: analysis.structureScore ?? 75,
        technicalSkills: analysis.technicalSkills ?? [],
        softSkills: analysis.softSkills ?? [],
        missingSkills: analysis.missingSkills ?? [],
        missingSections: analysis.missingSections ?? [],
        grammarIssues: analysis.grammarIssues ?? [],
        recommendations: analysis.recommendations ?? [],
        recommendedProjects: analysis.recommendedProjects ?? [],
        suggestedCertifications: analysis.suggestedCertifications ?? [],
        summary: analysis.summary ?? '',
      })
      .returning();

    res.json({ report: savedReport, resume: savedResume });
  } catch (error: unknown) {
    console.error('Resume analyze error:', error);
    const msg = error instanceof Error ? error.message : 'Resume analysis failed.';
    res.status(502).json({ error: msg });
  }
});

app.get('/api/ai/resume/reports', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: resumeAnalysisReports.id,
        resumeId: resumeAnalysisReports.resumeId,
        fileName: resumes.fileName,
        targetRole: resumes.targetRole,
        atsCompatibilityScore: resumeAnalysisReports.atsCompatibilityScore,
        jobMatchScore: resumeAnalysisReports.jobMatchScore,
        readabilityScore: resumeAnalysisReports.readabilityScore,
        structureScore: resumeAnalysisReports.structureScore,
        technicalSkills: resumeAnalysisReports.technicalSkills,
        softSkills: resumeAnalysisReports.softSkills,
        missingSkills: resumeAnalysisReports.missingSkills,
        missingSections: resumeAnalysisReports.missingSections,
        grammarIssues: resumeAnalysisReports.grammarIssues,
        recommendations: resumeAnalysisReports.recommendations,
        recommendedProjects: resumeAnalysisReports.recommendedProjects,
        suggestedCertifications: resumeAnalysisReports.suggestedCertifications,
        summary: resumeAnalysisReports.summary,
        createdAt: resumeAnalysisReports.createdAt,
      })
      .from(resumeAnalysisReports)
      .innerJoin(resumes, eq(resumeAnalysisReports.resumeId, resumes.id))
      .where(eq(resumeAnalysisReports.userId, req.dbUser!.id))
      .orderBy(desc(resumeAnalysisReports.createdAt));
    res.json({ reports: rows });
  } catch (error) {
    console.error('Resume reports error:', error);
    res.status(500).json({ error: 'Failed to load resume reports.' });
  }
});

app.get('/api/ai/resume/reports/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [row] = await db
      .select()
      .from(resumeAnalysisReports)
      .where(and(eq(resumeAnalysisReports.id, id), eq(resumeAnalysisReports.userId, req.dbUser!.id)))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report: row });
  } catch (error) {
    console.error('Resume report detail error:', error);
    res.status(500).json({ error: 'Failed to fetch resume report.' });
  }
});

// ==========================================
// MODULE 5: AI CAREER RECOMMENDATION ENGINE
// ==========================================
app.post('/api/ai/career/recommend', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const {
      academicBackground,
      skills,
      interests,
      preferredIndustries,
      careerGoals,
      strengths,
      workEnvironment,
    } = req.body as {
      academicBackground?: string;
      skills?: string[];
      interests?: string[];
      preferredIndustries?: string[];
      careerGoals?: string;
      strengths?: string[];
      workEnvironment?: string;
    };

    const profileInput = {
      academicBackground: academicBackground || 'B.Tech in Computer Science & Engineering (CGPA 8.6)',
      skills: skills?.length ? skills : ['Python', 'SQL', 'Machine Learning', 'TypeScript'],
      interests: interests?.length ? interests : ['AI Systems', 'Data Engineering'],
      preferredIndustries: preferredIndustries?.length ? preferredIndustries : ['Technology', 'EdTech', 'FinTech'],
      careerGoals: careerGoals || 'Build scalable AI-powered products and grow into a technical leadership role',
      strengths: strengths?.length ? strengths : ['Analytical reasoning', 'System design'],
      workEnvironment: workEnvironment || 'Hybrid / Collaborative Engineering Team',
    };

    const recommendations = await runCareerRecommendationsAI(profileInput);

    const [saved] = await db
      .insert(careerRecommendations)
      .values({
        userId: req.dbUser!.id,
        profileInput,
        recommendations,
      })
      .returning();

    res.json({ report: saved });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Career recommendation failed.';
    res.status(502).json({ error: msg });
  }
});

app.get('/api/ai/career/:student_id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = Number(req.params.student_id);
    if (!(await canAccessStudent(req.dbUser!, studentId))) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const rows = await db
      .select()
      .from(careerRecommendations)
      .where(eq(careerRecommendations.userId, studentId))
      .orderBy(desc(careerRecommendations.createdAt))
      .limit(5);
    res.json({ reports: rows });
  } catch (error) {
    console.error('Get career error:', error);
    res.status(500).json({ error: 'Failed to load career recommendations.' });
  }
});

// ==========================================
// MODULE 6: PERSONALIZED LEARNING PATH GENERATOR
// ==========================================
app.post('/api/ai/learning/generate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { targetGoal, currentSkills, weeklyHours, experienceLevel } = req.body as {
      targetGoal?: string;
      currentSkills?: string[];
      weeklyHours?: number;
      experienceLevel?: string;
    };

    if (!targetGoal || !targetGoal.trim()) {
      res.status(400).json({ error: 'Please specify a target career or learning goal.' });
      return;
    }

    const aiPlan = await runLearningPathAI({
      targetGoal: targetGoal.trim(),
      currentSkills: currentSkills || [],
      weeklyHours: Number(weeklyHours) || 10,
      experienceLevel: experienceLevel || 'Intermediate Undergraduate',
    });

    const [createdPath] = await db
      .insert(learningPaths)
      .values({
        userId: req.dbUser!.id,
        targetGoal: targetGoal.trim(),
        weeklyHours: Number(weeklyHours) || 10,
        summary: aiPlan.summary || `Structured roadmap for ${targetGoal.trim()}`,
      })
      .returning();

    const createdModules = [];
    for (const mod of aiPlan.modules || []) {
      const [insertedMod] = await db
        .insert(learningModules)
        .values({
          pathId: createdPath.id,
          stepOrder: mod.stepOrder,
          title: mod.title,
          objectives: mod.objectives,
          topics: mod.topics,
          estimatedHours: mod.estimatedHours,
          resources: mod.resources,
          assignmentTask: mod.assignmentTask,
          quizQuestions: mod.quizQuestions,
          status: mod.stepOrder === 1 ? 'in_progress' : 'not_started',
          progressPercent: 0,
        })
        .returning();
      createdModules.push(insertedMod);
    }

    res.status(201).json({ path: createdPath, modules: createdModules });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Learning path generation failed.';
    res.status(502).json({ error: msg });
  }
});

app.get('/api/learning/:student_id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = Number(req.params.student_id);
    if (!(await canAccessStudent(req.dbUser!, studentId))) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const paths = await db
      .select()
      .from(learningPaths)
      .where(eq(learningPaths.userId, studentId))
      .orderBy(desc(learningPaths.createdAt));

    const results = [];
    for (const p of paths) {
      const mods = await db
        .select()
        .from(learningModules)
        .where(eq(learningModules.pathId, p.id))
        .orderBy(learningModules.stepOrder);
      results.push({ ...p, modules: mods });
    }
    res.json({ paths: results });
  } catch (error) {
    console.error('Get learning paths error:', error);
    res.status(500).json({ error: 'Failed to load learning paths.' });
  }
});

app.put('/api/learning/progress', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { moduleId, status, progressPercent, completedTopics, quizScore } = req.body as {
      moduleId?: number;
      status?: 'not_started' | 'in_progress' | 'completed';
      progressPercent?: number;
      completedTopics?: string[];
      quizScore?: number;
    };
    if (!moduleId) {
      res.status(400).json({ error: 'moduleId is required.' });
      return;
    }

    const [mod] = await db.select().from(learningModules).where(eq(learningModules.id, Number(moduleId))).limit(1);
    if (!mod) {
      res.status(404).json({ error: 'Learning module not found.' });
      return;
    }
    const [parentPath] = await db.select().from(learningPaths).where(eq(learningPaths.id, mod.pathId)).limit(1);
    if (!parentPath || parentPath.userId !== req.dbUser!.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const nextStatus = status || (progressPercent === 100 ? 'completed' : progressPercent && progressPercent > 0 ? 'in_progress' : mod.status);
    const nextPct = typeof progressPercent === 'number' ? progressPercent : nextStatus === 'completed' ? 100 : mod.progressPercent;

    const [updated] = await db
      .update(learningModules)
      .set({
        status: nextStatus,
        progressPercent: nextPct,
        updatedAt: new Date(),
      })
      .where(eq(learningModules.id, mod.id))
      .returning();

    await db.insert(learningProgress).values({
      userId: req.dbUser!.id,
      moduleId: mod.id,
      completedTopics: completedTopics || [],
      quizScore: typeof quizScore === 'number' ? quizScore : null,
    });

    res.json({ module: updated });
  } catch (error) {
    console.error('Learning progress update error:', error);
    res.status(500).json({ error: 'Failed to update learning progress.' });
  }
});

// ==========================================
// MODULE 7: AI INTERVIEW PREPARATION ASSISTANT
// ==========================================
app.post('/api/ai/interview/start', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { targetRole, difficulty, interviewType } = req.body as {
      targetRole?: string;
      difficulty?: string;
      interviewType?: string;
    };

    const role = (targetRole || 'Machine Learning Engineer').trim();
    const diff = (difficulty || 'Intermediate').trim();
    const iType = (interviewType || 'Mixed Technical & Behavioral').trim();

    const questions = await runInterviewQuestionsAI({
      targetRole: role,
      difficulty: diff,
      interviewType: iType,
      questionCount: 4,
    });

    const [session] = await db
      .insert(interviewSessions)
      .values({
        userId: req.dbUser!.id,
        targetRole: role,
        difficulty: diff,
        interviewType: iType,
        status: 'active',
      })
      .returning();

    const savedQuestions = [];
    for (const q of questions) {
      const [insertedQ] = await db
        .insert(interviewQuestions)
        .values({
          sessionId: session.id,
          questionOrder: q.questionOrder,
          category: q.category,
          questionText: q.questionText,
          idealPoints: q.idealPoints,
        })
        .returning();
      savedQuestions.push(insertedQ);
    }

    res.status(201).json({ session, questions: savedQuestions });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to start interview session.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/ai/interview/answer', requireAuth, async (req: AuthRequest, res: Response) => {
  const signal = getClientAbortSignal(req, res);
  try {
    const { sessionId, questionId, answerText } = req.body as {
      sessionId?: number;
      questionId?: number;
      answerText?: string;
    };

    if (!sessionId || !questionId || !answerText?.trim()) {
      res.status(400).json({ error: 'sessionId, questionId, and answerText are required.' });
      return;
    }

    const [session] = await db
      .select()
      .from(interviewSessions)
      .where(and(eq(interviewSessions.id, Number(sessionId)), eq(interviewSessions.userId, req.dbUser!.id)))
      .limit(1);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found.' });
      return;
    }

    const [question] = await db
      .select()
      .from(interviewQuestions)
      .where(and(eq(interviewQuestions.id, Number(questionId)), eq(interviewQuestions.sessionId, session.id)))
      .limit(1);
    if (!question) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    const evaluation = await runInterviewEvaluationAI({
      targetRole: session.targetRole,
      difficulty: session.difficulty,
      questionText: question.questionText,
      idealPoints: question.idealPoints,
      answerText: answerText.trim(),
      signal,
    });
    if (signal.aborted) return;

    const [savedResponse] = await db
      .insert(interviewResponses)
      .values({
        sessionId: session.id,
        questionId: question.id,
        answerText: answerText.trim(),
        scores: evaluation.scores,
        feedback: evaluation.feedback,
        improvedAnswerExample: evaluation.improvedAnswerExample,
        followUpQuestion: evaluation.followUpQuestion,
      })
      .returning();

    // Check if all questions in session are now answered to compute overall report
    const allQuestions = await db.select().from(interviewQuestions).where(eq(interviewQuestions.sessionId, session.id));
    const allResponses = await db.select().from(interviewResponses).where(eq(interviewResponses.sessionId, session.id));

    let updatedSession = session;
    if (allResponses.length >= allQuestions.length) {
      const avgPerResponse = allResponses.map((r) => {
        const vals = Object.values(r.scores);
        return vals.reduce((a, b) => a + b, 0) / vals.length;
      });
      const overall = Math.round(avgPerResponse.reduce((a, b) => a + b, 0) / avgPerResponse.length);
      const [completed] = await db
        .update(interviewSessions)
        .set({
          overallScore: overall,
          finalFeedback: `Completed ${allResponses.length} questions for ${session.targetRole} (${session.difficulty}). Average rubric score: ${overall}/100.`,
          status: 'completed',
        })
        .where(eq(interviewSessions.id, session.id))
        .returning();
      updatedSession = completed;
    }

    res.json({
      response: savedResponse,
      session: updatedSession,
      spokenReview: evaluation.spokenReview || evaluation.feedback,
    });
  } catch (error: unknown) {
    if (signal.aborted) return;
    const msg = error instanceof Error ? error.message : 'Failed to evaluate interview response.';
    res.status(502).json({ error: msg });
  }
});

app.get('/api/ai/interview/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(interviewSessions)
      .where(eq(interviewSessions.userId, req.dbUser!.id))
      .orderBy(desc(interviewSessions.createdAt));
    res.json({ sessions: rows });
  } catch (error) {
    console.error('Get interview sessions error:', error);
    res.status(500).json({ error: 'Failed to load interview sessions.' });
  }
});

app.delete('/api/ai/interview/sessions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId < 1) {
      res.status(400).json({ error: 'Invalid interview session ID.' });
      return;
    }

    const deleted = await db.transaction(async (tx) => {
      const [session] = await tx
        .select({ id: interviewSessions.id })
        .from(interviewSessions)
        .where(and(eq(interviewSessions.id, sessionId), eq(interviewSessions.userId, req.dbUser!.id)))
        .limit(1);
      if (!session) return false;

      await tx.delete(interviewResponses).where(eq(interviewResponses.sessionId, sessionId));
      await tx.delete(interviewQuestions).where(eq(interviewQuestions.sessionId, sessionId));
      await tx.delete(interviewSessions).where(eq(interviewSessions.id, sessionId));
      return true;
    });

    if (!deleted) {
      res.status(404).json({ error: 'Interview session not found.' });
      return;
    }
    res.json({ message: 'Interview session deleted.' });
  } catch (error) {
    console.error('Delete interview session error:', error);
    res.status(500).json({ error: 'Failed to delete interview session.' });
  }
});

app.get('/api/ai/interview/report/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const sessionId = Number(req.params.id);
    const [session] = await db
      .select()
      .from(interviewSessions)
      .where(and(eq(interviewSessions.id, sessionId), eq(interviewSessions.userId, req.dbUser!.id)))
      .limit(1);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found.' });
      return;
    }
    const questions = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.sessionId, session.id))
      .orderBy(interviewQuestions.questionOrder);
    const responses = await db
      .select()
      .from(interviewResponses)
      .where(eq(interviewResponses.sessionId, session.id));

    res.json({ session, questions, responses });
  } catch (error) {
    console.error('Interview report error:', error);
    res.status(500).json({ error: 'Failed to load interview report.' });
  }
});

// ==========================================
// GLOBAL VOICE AI ASSISTANT & NAVIGATION
// ==========================================
app.post('/api/ai/voice-assistant', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const { message, activeTab, pageContext, history } = req.body as {
      message?: string;
      activeTab?: string;
      pageContext?: string;
      history?: Array<{ role: string; message: string }>;
    };

    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Please speak or type a question.' });
      return;
    }

    const actor = req.dbUser!;
    const verifiedInstitutions = await db.select().from(institutions);

    const academicSnapshot: Record<string, unknown> = {
      role: actor.role,
      department: actor.department,
    };

    if (actor.role === 'student') {
      const [
        [studentProf],
        [latestPred],
        [latestCollegeRec],
        [latestResume],
        [latestCareer],
        [latestLearningPath],
        latestInterviews,
        studentAttendance,
        studentRecords,
        studentAssignments,
      ] = await Promise.all([
        db.select().from(studentProfiles).where(eq(studentProfiles.userId, actor.id)).limit(1),
        db
          .select()
          .from(performancePredictions)
          .where(eq(performancePredictions.studentUserId, actor.id))
          .orderBy(desc(performancePredictions.createdAt))
          .limit(1),
        db
          .select()
          .from(collegeRecommendations)
          .where(eq(collegeRecommendations.userId, actor.id))
          .orderBy(desc(collegeRecommendations.createdAt))
          .limit(1),
        db
          .select()
          .from(resumeAnalysisReports)
          .where(eq(resumeAnalysisReports.userId, actor.id))
          .orderBy(desc(resumeAnalysisReports.createdAt))
          .limit(1),
        db
          .select()
          .from(careerRecommendations)
          .where(eq(careerRecommendations.userId, actor.id))
          .orderBy(desc(careerRecommendations.createdAt))
          .limit(1),
        db
          .select()
          .from(learningPaths)
          .where(eq(learningPaths.userId, actor.id))
          .orderBy(desc(learningPaths.createdAt))
          .limit(1),
        db
          .select()
          .from(interviewSessions)
          .where(eq(interviewSessions.userId, actor.id))
          .orderBy(desc(interviewSessions.createdAt))
          .limit(3),
        db.select().from(attendance).where(eq(attendance.studentUserId, actor.id)).limit(40),
        db.select().from(academicRecords).where(eq(academicRecords.studentUserId, actor.id)).limit(20),
        db.select().from(assignments).where(eq(assignments.studentUserId, actor.id)).limit(20),
      ]);

      if (studentProf) {
        const profileSnapshot = {
          ...(studentProf.cgpa > 0 ? { cgpa: studentProf.cgpa } : {}),
          ...(studentProf.semester > 0 ? { semester: studentProf.semester } : {}),
          ...(studentProf.targetCareer ? { targetCareer: studentProf.targetCareer } : {}),
          ...(studentProf.targetDegree ? { targetDegree: studentProf.targetDegree } : {}),
          ...(studentProf.collegeName ? { collegeName: studentProf.collegeName } : {}),
          ...(studentProf.department ? { department: studentProf.department } : {}),
          ...(studentProf.skills?.length ? { skills: studentProf.skills } : {}),
        };
        if (Object.keys(profileSnapshot).length > 0) {
          academicSnapshot.profile = profileSnapshot;
        }
      }
      if (studentAttendance.length > 0) {
        const present = studentAttendance.filter((a) => a.status === 'present').length;
        academicSnapshot.attendancePct = Math.round((present / studentAttendance.length) * 100);
      }
      if (studentRecords.length > 0) {
        academicSnapshot.recentMarks = studentRecords.slice(0, 6).map((r) => ({
          title: r.title,
          score: `${r.score}/${r.maxScore}`,
          type: r.assessmentType,
        }));
      }
      if (studentAssignments.length > 0) {
        academicSnapshot.assignmentsSummary = {
          total: studentAssignments.length,
          submittedOrGraded: studentAssignments.filter((a) => a.status !== 'pending').length,
        };
      }
      if (latestPred) {
        academicSnapshot.performancePrediction = {
          predictedScoreRange: latestPred.predictedScoreRange,
          riskLevel: latestPred.riskLevel,
          atRiskSubjects: latestPred.atRiskSubjects,
          aiRecommendations: latestPred.aiRecommendations,
        };
      }
      if (latestCollegeRec) {
        academicSnapshot.latestEligibleColleges = latestCollegeRec.recommendations.slice(0, 10).map((c) => ({
          name: c.institutionName,
          program: c.program,
          fees: c.tuitionDisplay || `$${c.tuitionAnnualUsd}/yr`,
          criteriaMarks: c.criteriaMarks,
          likelyPercentage: c.likelyPercentage,
        }));
      }
      if (latestResume) {
        academicSnapshot.latestResumeReport = {
          atsScore: latestResume.atsCompatibilityScore,
          jobMatchScore: latestResume.jobMatchScore,
          technicalSkills: latestResume.technicalSkills.slice(0, 5),
          missingSkills: latestResume.missingSkills.slice(0, 5),
          summary: latestResume.summary,
        };
      }
      if (latestCareer) {
        academicSnapshot.topCareerMatches = latestCareer.recommendations.slice(0, 3).map((c) => ({
          roleTitle: c.roleTitle,
          fitScore: c.fitScore,
          skillsToImprove: c.skillsToImprove?.slice(0, 4),
        }));
      }
      if (latestLearningPath) {
        const mods = await db
          .select()
          .from(learningModules)
          .where(eq(learningModules.pathId, latestLearningPath.id));
        academicSnapshot.learningRoadmap = {
          targetGoal: latestLearningPath.targetGoal,
          summary: latestLearningPath.summary,
          moduleCount: mods.length,
          completedModules: mods.filter((m) => m.status === 'completed').length,
        };
      }
      if (latestInterviews.length > 0) {
        academicSnapshot.recentMockInterviews = latestInterviews.map((s) => ({
          targetRole: s.targetRole,
          overallScore: s.overallScore,
          status: s.status,
          finalFeedback: s.finalFeedback,
        }));
      }
      const [studentQuizAttempts, recentPractice] = await Promise.all([
        db.select().from(quizAttempts).where(eq(quizAttempts.studentUserId, actor.id)).orderBy(desc(quizAttempts.submittedAt)).limit(5),
        db.select({ subject: practiceTests.subject, percentage: practiceTests.percentage, status: practiceTests.status }).from(practiceTests).where(eq(practiceTests.userId, actor.id)).orderBy(desc(practiceTests.createdAt)).limit(5),
      ]);
      const activeQuizRows = actor.universityId === null
        ? []
        : await db.select({ id: quizzes.id, title: quizzes.title })
            .from(quizzes)
            .innerJoin(courses, eq(quizzes.courseId, courses.id))
            .where(and(eq(quizzes.status, 'active'), eq(courses.universityId, actor.universityId)));
      academicSnapshot.quizzesSummary = {
        liveQuizzesAvailable: activeQuizRows.map((q) => q.title),
        completedQuizzes: studentQuizAttempts.length,
        avgQuizPct: studentQuizAttempts.length
          ? Math.round(studentQuizAttempts.reduce((s, a) => s + a.percentage, 0) / studentQuizAttempts.length)
          : null,
      };
      if (recentPractice.length > 0) {
        academicSnapshot.recentPracticeTests = recentPractice;
      }
    } else if (actor.role === 'developer') {
      const [[courseTotal], [studentTotal], [quizTotal], [activeQuizTotal]] = await Promise.all([
        db.select({ value: count() }).from(courses),
        db.select({ value: count() }).from(studentProfiles),
        db.select({ value: count() }).from(quizzes),
        db.select({ value: count() }).from(quizzes).where(eq(quizzes.status, 'active')),
      ]);
      academicSnapshot.totalCourses = courseTotal?.value ?? 0;
      academicSnapshot.totalStudents = studentTotal?.value ?? 0;
      academicSnapshot.totalQuizzes = quizTotal?.value ?? 0;
      academicSnapshot.activeQuizzes = activeQuizTotal?.value ?? 0;
    } else if (actor.universityId !== null) {
      const [[courseTotal], [studentTotal], [quizTotal], [activeQuizTotal]] = await Promise.all([
        db.select({ value: count() }).from(courses).where(eq(courses.universityId, getUniversityId(actor))),
        db.select({ value: count() }).from(studentProfiles)
          .innerJoin(users, eq(studentProfiles.userId, users.id))
          .where(eq(users.universityId, getUniversityId(actor))),
        db.select({ value: count() }).from(quizzes)
          .innerJoin(courses, eq(quizzes.courseId, courses.id))
          .where(eq(courses.universityId, getUniversityId(actor))),
        db.select({ value: count() }).from(quizzes)
          .innerJoin(courses, eq(quizzes.courseId, courses.id))
          .where(and(eq(quizzes.status, 'active'), eq(courses.universityId, getUniversityId(actor)))),
      ]);
      academicSnapshot.totalCourses = courseTotal?.value ?? 0;
      academicSnapshot.totalStudents = studentTotal?.value ?? 0;
      academicSnapshot.totalQuizzes = quizTotal?.value ?? 0;
      academicSnapshot.activeQuizzes = activeQuizTotal?.value ?? 0;
    }

    const result = await runVoiceAssistantAI({
      message: message.trim(),
      activeTab: (activeTab || 'dashboard').trim(),
      pageContext: typeof pageContext === 'string' ? pageContext.trim().slice(0, 2800) : '',
      userRole: actor.role,
      userName: actor.fullName,
      userDepartment: actor.department,
      history: Array.isArray(history) ? history : [],
      verifiedInstitutions,
      academicSnapshot,
    });

    res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Voice assistant request failed.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/ai/voice-tts', requireAuth, async (req: AuthRequest, res: Response) => {
  const signal = getClientAbortSignal(req, res);
  try {
    const { text } = req.body as { text?: string };
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    const tts = await synthesizeVoiceSpeechAI(text, signal);
    if (signal.aborted) return;
    res.json({ audioBase64: tts?.audioBase64 ?? null, mimeType: tts?.mimeType ?? null });
  } catch {
    if (!signal.aborted) res.json({ audioBase64: null, mimeType: null });
  }
});

app.post('/api/ai/voice-transcribe', requireAuth, async (req: AuthRequest, res: Response) => {
  const signal = getClientAbortSignal(req, res);
  try {
    const { audioBase64, mimeType } = req.body as { audioBase64?: string; mimeType?: string };
    if (!audioBase64) {
      res.status(400).json({ error: 'Audio payload is required.' });
      return;
    }
    const text = await transcribeVoiceAudioAI(audioBase64, mimeType || 'audio/webm', signal);
    if (signal.aborted) return;
    res.json({ text });
  } catch (error: unknown) {
    if (signal.aborted) return;
    const msg = error instanceof Error ? error.message : 'Audio transcription failed.';
    res.status(502).json({ error: msg });
  }
});

// ==========================================
// MODULE 8: FACULTY QUIZZES, BULK ATTENDANCE & REPORTS
// ==========================================
app.get('/api/attendance/course/:courseId', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const courseId = Number(req.params.courseId);
    const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    if (!Number.isInteger(courseId)) {
      res.status(400).json({ error: 'Invalid courseId.' });
      return;
    }

    const [course] = await db
      .select()
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.universityId, getUniversityId(req.dbUser!))))
      .limit(1);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (req.dbUser!.role === 'faculty' && course.facultyUserId !== req.dbUser!.id) {
      res.status(403).json({ error: 'You are not assigned to this course.' });
      return;
    }

    const enrolledStudents = await db
      .select({
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        studentCode: studentProfiles.studentCode,
        semester: studentProfiles.semester,
      })
      .from(enrollments)
      .innerJoin(users, eq(enrollments.studentUserId, users.id))
      .innerJoin(studentProfiles, eq(users.id, studentProfiles.userId))
      .where(and(eq(enrollments.courseId, courseId), eq(users.universityId, getUniversityId(req.dbUser!))));

    const rawAttendance = await db
      .select()
      .from(attendance)
      .where(eq(attendance.courseId, courseId))
      .orderBy(desc(attendance.date));
    const rosterIds = new Set(enrolledStudents.map((student) => student.userId));
    const courseAttendance = rawAttendance.filter((record) => rosterIds.has(record.studentUserId));

    const roster = enrolledStudents.map((st) => {
      const stAtt = courseAttendance.filter((a) => a.studentUserId === st.userId);
      const presentCount = stAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendancePct = stAtt.length > 0 ? Math.round((presentCount / stAtt.length) * 100) : 100;
      const onDate = dateFilter ? stAtt.find((a) => a.date === dateFilter) : undefined;
      return {
        ...st,
        attendancePct,
        totalClasses: stAtt.length,
        presentClasses: presentCount,
        statusOnDate: onDate?.status ?? null,
      };
    });

    res.json({ course, roster, recentRecords: courseAttendance.slice(0, 60) });
  } catch (error) {
    console.error('Course attendance error:', error);
    res.status(500).json({ error: 'Failed to load course attendance sheet.' });
  }
});

app.post('/api/attendance/bulk', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const { courseId, date, entries } = req.body as {
      courseId?: number;
      date?: string;
      entries?: Array<{ studentUserId?: number; status?: string }>;
    };

    if (!courseId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date.trim()) || !Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ error: 'Valid courseId, date (YYYY-MM-DD), and at least one attendance entry are required.' });
      return;
    }

    const numericCourseId = Number(courseId);
    const [course] = await db
      .select()
      .from(courses)
      .where(and(eq(courses.id, numericCourseId), eq(courses.universityId, getUniversityId(actor))))
      .limit(1);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (actor.role === 'faculty' && course.facultyUserId !== actor.id) {
      res.status(403).json({ error: 'You are not assigned to this course.' });
      return;
    }

    const validStatuses = new Set(['present', 'absent', 'late']);
    const cleanDate = date.trim();
    const savedRecords = [];

    for (const entry of entries) {
      const stId = Number(entry.studentUserId);
      const stStatus = String(entry.status || '').toLowerCase();
      if (!Number.isInteger(stId) || !validStatuses.has(stStatus)) continue;
      if (!(await canAccessStudent(actor, stId))) continue;

      const existing = await db
        .select()
        .from(attendance)
        .where(and(eq(attendance.studentUserId, stId), eq(attendance.courseId, numericCourseId), eq(attendance.date, cleanDate)))
        .limit(1);

      if (existing.length > 0) {
        const [updated] = await db
          .update(attendance)
          .set({ status: stStatus, recordedBy: actor.id })
          .where(eq(attendance.id, existing[0].id))
          .returning();
        savedRecords.push(updated);
      } else {
        const [inserted] = await db
          .insert(attendance)
          .values({
            studentUserId: stId,
            courseId: numericCourseId,
            date: cleanDate,
            status: stStatus,
            recordedBy: actor.id,
          })
          .returning();
        savedRecords.push(inserted);
      }
    }

    res.status(201).json({ savedCount: savedRecords.length, records: savedRecords });
  } catch (error) {
    console.error('Bulk attendance error:', error);
    res.status(500).json({ error: 'Failed to save bulk class attendance.' });
  }
});

app.get('/api/quizzes', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const actor = req.dbUser!;

    const allQuizzes = await db
      .select({
        id: quizzes.id,
        title: quizzes.title,
        description: quizzes.description,
        courseId: quizzes.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        createdBy: quizzes.createdBy,
        creatorName: users.fullName,
        timeLimitMinutes: quizzes.timeLimitMinutes,
        status: quizzes.status,
        questions: quizzes.questions,
        startedAt: quizzes.startedAt,
        stoppedAt: quizzes.stoppedAt,
        createdAt: quizzes.createdAt,
        updatedAt: quizzes.updatedAt,
      })
      .from(quizzes)
      .innerJoin(courses, eq(quizzes.courseId, courses.id))
      .innerJoin(users, eq(quizzes.createdBy, users.id))
      .where(and(eq(courses.universityId, getUniversityId(actor)), eq(users.universityId, getUniversityId(actor))))
      .orderBy(desc(quizzes.createdAt));

    if (actor.role === 'faculty' || actor.role === 'admin') {
      const visible = actor.role === 'admin' ? allQuizzes : allQuizzes.filter((q) => q.createdBy === actor.id);
      const quizIds = visible.map((q) => q.id);
      const attempts =
        quizIds.length > 0
          ? await db
              .select({
                id: quizAttempts.id,
                quizId: quizAttempts.quizId,
                studentUserId: quizAttempts.studentUserId,
                percentage: quizAttempts.percentage,
              })
              .from(quizAttempts)
              .innerJoin(users, eq(quizAttempts.studentUserId, users.id))
              .where(and(inArray(quizAttempts.quizId, quizIds), eq(users.universityId, getUniversityId(actor))))
          : [];

      const enriched = visible.map((q) => {
        const qAttempts = attempts.filter((a) => a.quizId === q.id);
        const avgPercentage = qAttempts.length
          ? Math.round(qAttempts.reduce((s, a) => s + a.percentage, 0) / qAttempts.length)
          : null;
        return {
          ...q,
          questionCount: q.questions.length,
          attemptCount: qAttempts.length,
          avgPercentage,
        };
      });
      res.json({ quizzes: enriched });
      return;
    }

    // Student role: return active quizzes + already attempted quizzes. Strip answer keys unless already submitted!
    const myAttempts = await db
      .select()
      .from(quizAttempts)
      .where(eq(quizAttempts.studentUserId, actor.id));
    const attemptByQuizId = new Map(myAttempts.map((a) => [a.quizId, a]));

    const studentQuizzes = allQuizzes
      .filter((q) => q.status === 'active' || attemptByQuizId.has(q.id))
      .map((q) => {
        const myAttempt = attemptByQuizId.get(q.id) ?? null;
        const safeQuestions = myAttempt
          ? q.questions
          : q.questions.map((item) => ({
              id: item.id,
              question: item.question,
              options: item.options,
              marks: item.marks ?? 1,
            }));
        return {
          ...q,
          questionCount: q.questions.length,
          questions: safeQuestions,
          myAttempt,
        };
      });

    res.json({ quizzes: studentQuizzes });
  } catch (error) {
    console.error('Get quizzes error:', error);
    res.status(500).json({ error: 'Failed to load quizzes.' });
  }
});

app.post('/api/ai/quizzes/draft', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const { courseId, topic, questionCount, difficulty } = req.body as {
      courseId?: number;
      topic?: string;
      questionCount?: number;
      difficulty?: string;
    };
    if (!topic || !topic.trim()) {
      res.status(400).json({ error: 'Please provide a quiz topic for AI drafting.' });
      return;
    }
    let courseTitle = 'University Course';
    if (courseId) {
      const [c] = await db
        .select()
        .from(courses)
        .where(and(eq(courses.id, Number(courseId)), eq(courses.universityId, getUniversityId(req.dbUser!))))
        .limit(1);
      if (!c) {
        res.status(404).json({ error: 'Course not found in your university.' });
        return;
      }
      courseTitle = `${c.code} - ${c.title}`;
    }
    const questions = await runFacultyQuizDraftAI({
      courseTitle,
      topic: topic.trim(),
      questionCount: Number(questionCount) || 5,
      difficulty,
    });
    res.json({ questions });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to draft quiz questions.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/quizzes', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const { title, description, courseId, timeLimitMinutes, status, questions } = req.body as {
      title?: string;
      description?: string;
      courseId?: number;
      timeLimitMinutes?: number;
      status?: 'draft' | 'active';
      questions?: Array<{
        id?: string;
        question?: string;
        options?: string[];
        correctIndex?: number;
        explanation?: string;
        marks?: number;
      }>;
    };

    if (!title || !title.trim() || !courseId || !Array.isArray(questions) || questions.length === 0) {
      res.status(400).json({ error: 'Quiz title, courseId, and at least 1 question are required.' });
      return;
    }

    const numericCourseId = Number(courseId);
    const [course] = await db
      .select()
      .from(courses)
      .where(and(eq(courses.id, numericCourseId), eq(courses.universityId, getUniversityId(actor))))
      .limit(1);
    if (!course) {
      res.status(404).json({ error: 'Selected course not found.' });
      return;
    }
    if (actor.role === 'faculty' && course.facultyUserId !== actor.id) {
      res.status(403).json({ error: 'You can only create quizzes for your assigned courses.' });
      return;
    }

    const cleanQuestions = questions
      .filter((q) => q && typeof q.question === 'string' && q.question.trim() && Array.isArray(q.options) && q.options.length >= 2)
      .map((q, idx) => {
        const opts = (q.options || []).map((o) => String(o).trim()).filter(Boolean);
        const safeCorrect =
          Number.isInteger(q.correctIndex) && (q.correctIndex as number) >= 0 && (q.correctIndex as number) < opts.length
            ? (q.correctIndex as number)
            : 0;
        return {
          id: q.id || `q-${Date.now()}-${idx + 1}`,
          question: String(q.question).trim(),
          options: opts,
          correctIndex: safeCorrect,
          explanation: q.explanation ? String(q.explanation).trim() : '',
          marks: Math.max(1, Number(q.marks) || 1),
        };
      });

    if (cleanQuestions.length === 0) {
      res.status(400).json({ error: 'Each question must have prompt text and at least 2 answer options.' });
      return;
    }

    const initialStatus = status === 'active' ? 'active' : 'draft';
    const [created] = await db
      .insert(quizzes)
      .values({
        title: title.trim(),
        description: (description || '').trim(),
        courseId: numericCourseId,
        createdBy: actor.id,
        timeLimitMinutes: Math.min(180, Math.max(1, Number(timeLimitMinutes) || 15)),
        status: initialStatus,
        questions: cleanQuestions,
        startedAt: initialStatus === 'active' ? new Date() : null,
      })
      .returning();

    if (initialStatus === 'active') {
      const enrolled = await db
        .select({ studentUserId: enrollments.studentUserId })
        .from(enrollments)
        .innerJoin(users, eq(enrollments.studentUserId, users.id))
        .where(and(eq(enrollments.courseId, numericCourseId), eq(users.universityId, getUniversityId(actor))));
      for (const row of enrolled) {
        await db.insert(notifications).values({
          userId: row.studentUserId,
          title: `Live Quiz Started: ${created.title}`,
          body: `${course.code} quiz (${cleanQuestions.length} questions, ${created.timeLimitMinutes} min) is now open.`,
          category: 'quiz',
        });
      }
    }

    res.status(201).json({ quiz: created });
  } catch (error) {
    console.error('Create quiz error:', error);
    res.status(500).json({ error: 'Failed to create quiz.' });
  }
});

app.put('/api/quizzes/:id/status', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const quizId = Number(req.params.id);
    const { status } = req.body as { status?: string };

    if (!Number.isInteger(quizId) || !['draft', 'active', 'stopped'].includes(String(status))) {
      res.status(400).json({ error: 'Valid quiz ID and status (draft, active, stopped) are required.' });
      return;
    }

    const [existing] = await db.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    const [existingCourse] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, existing.courseId), eq(courses.universityId, getUniversityId(actor))))
      .limit(1);
    if (!existingCourse) {
      res.status(404).json({ error: 'Quiz not found in your university.' });
      return;
    }
    if (actor.role === 'faculty' && existing.createdBy !== actor.id) {
      res.status(403).json({ error: 'You can only start or stop quizzes you created.' });
      return;
    }

    const nextStatus = status as 'draft' | 'active' | 'stopped';
    const [updated] = await db
      .update(quizzes)
      .set({
        status: nextStatus,
        ...(nextStatus === 'active' ? { startedAt: new Date(), stoppedAt: null } : {}),
        ...(nextStatus === 'stopped' ? { stoppedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(quizzes.id, quizId))
      .returning();

    if (nextStatus === 'active' && existing.status !== 'active') {
      const [course] = await db.select().from(courses).where(eq(courses.id, existing.courseId)).limit(1);
      const enrolled = await db
        .select({ studentUserId: enrollments.studentUserId })
        .from(enrollments)
        .innerJoin(users, eq(enrollments.studentUserId, users.id))
        .where(and(eq(enrollments.courseId, existing.courseId), eq(users.universityId, getUniversityId(actor))));
      for (const row of enrolled) {
        await db.insert(notifications).values({
          userId: row.studentUserId,
          title: `Quiz Live Now: ${existing.title}`,
          body: `${course?.code || 'Course'} quiz is open for submission (${existing.timeLimitMinutes} min).`,
          category: 'quiz',
        });
      }
    }

    res.json({ quiz: updated });
  } catch (error) {
    console.error('Update quiz status error:', error);
    res.status(500).json({ error: 'Failed to update quiz status.' });
  }
});

app.post('/api/quizzes/:id/submit', requireAuth, requireUniversity, async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const quizId = Number(req.params.id);
    const { answers } = req.body as { answers?: number[] };

    if (!Number.isInteger(quizId) || !Array.isArray(answers)) {
      res.status(400).json({ error: 'Valid quizId and answers array are required.' });
      return;
    }

    if (actor.role !== 'student') {
      res.status(403).json({ error: 'Only students can submit quiz attempts.' });
      return;
    }
    const [quiz] = await db
      .select({ id: quizzes.id, title: quizzes.title, courseId: quizzes.courseId, createdBy: quizzes.createdBy, status: quizzes.status, timeLimitMinutes: quizzes.timeLimitMinutes, questions: quizzes.questions })
      .from(quizzes)
      .innerJoin(courses, eq(quizzes.courseId, courses.id))
      .where(and(eq(quizzes.id, quizId), eq(courses.universityId, getUniversityId(actor))))
      .limit(1);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    if (quiz.status !== 'active') {
      res.status(403).json({ error: 'This quiz is not currently active and cannot accept submissions.' });
      return;
    }

    const prior = await db
      .select()
      .from(quizAttempts)
      .where(and(eq(quizAttempts.quizId, quizId), eq(quizAttempts.studentUserId, actor.id)))
      .limit(1);
    if (prior.length > 0) {
      res.status(409).json({ error: 'You have already submitted an attempt for this quiz.' });
      return;
    }

    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    const normalizedAnswers: number[] = [];

    quiz.questions.forEach((q, idx) => {
      const qMarks = Math.max(1, Number(q.marks) || 1);
      maxScore += qMarks;
      const chosen = Number.isInteger(answers[idx]) ? Number(answers[idx]) : -1;
      normalizedAnswers.push(chosen);
      if (chosen === q.correctIndex) {
        score += qMarks;
        correctCount += 1;
      }
    });

    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

    const [attempt] = await db
      .insert(quizAttempts)
      .values({
        quizId,
        studentUserId: actor.id,
        answers: normalizedAnswers,
        score,
        maxScore,
        percentage,
        correctCount,
        totalQuestions: quiz.questions.length,
      })
      .returning();

    if (actor.role === 'student') {
      const gradeLetter =
        percentage >= 92
          ? 'A+'
          : percentage >= 85
            ? 'A'
            : percentage >= 80
              ? 'A-'
              : percentage >= 75
                ? 'B+'
                : percentage >= 70
                  ? 'B'
                  : percentage >= 60
                    ? 'C'
                    : 'D';

      await db.insert(academicRecords).values({
        studentUserId: actor.id,
        courseId: quiz.courseId,
        term: 'Sem 6',
        assessmentType: 'quiz',
        title: quiz.title,
        score,
        maxScore,
        gradeLetter,
        facultyRemark: `Live class quiz auto-graded (${correctCount}/${quiz.questions.length} correct)`,
        recordedBy: quiz.createdBy,
      });
    }

    res.status(201).json({
      attempt,
      gradedQuestions: quiz.questions,
    });
  } catch (error) {
    console.error('Submit quiz error:', error);
    res.status(500).json({ error: 'Failed to submit quiz.' });
  }
});

app.get('/api/quizzes/:id/results', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const quizId = Number(req.params.id);
    if (!Number.isInteger(quizId)) {
      res.status(400).json({ error: 'Invalid quiz ID.' });
      return;
    }

    const [quiz] = await db
      .select({
        id: quizzes.id,
        title: quizzes.title,
        description: quizzes.description,
        courseId: quizzes.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        createdBy: quizzes.createdBy,
        status: quizzes.status,
        timeLimitMinutes: quizzes.timeLimitMinutes,
        questions: quizzes.questions,
        startedAt: quizzes.startedAt,
        stoppedAt: quizzes.stoppedAt,
        createdAt: quizzes.createdAt,
      })
      .from(quizzes)
      .innerJoin(courses, eq(quizzes.courseId, courses.id))
      .where(and(eq(quizzes.id, quizId), eq(courses.universityId, getUniversityId(actor))))
      .limit(1);

    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    if (actor.role === 'faculty' && quiz.createdBy !== actor.id) {
      res.status(403).json({ error: 'Access denied for this quiz report.' });
      return;
    }

    const attempts = await db
      .select({
        id: quizAttempts.id,
        studentUserId: quizAttempts.studentUserId,
        studentName: users.fullName,
        studentEmail: users.email,
        studentCode: studentProfiles.studentCode,
        answers: quizAttempts.answers,
        score: quizAttempts.score,
        maxScore: quizAttempts.maxScore,
        percentage: quizAttempts.percentage,
        correctCount: quizAttempts.correctCount,
        totalQuestions: quizAttempts.totalQuestions,
        submittedAt: quizAttempts.submittedAt,
      })
      .from(quizAttempts)
      .innerJoin(users, eq(quizAttempts.studentUserId, users.id))
      .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
      .where(and(eq(quizAttempts.quizId, quizId), eq(users.universityId, getUniversityId(actor))))
      .orderBy(desc(quizAttempts.submittedAt));

    const pcts = attempts.map((a) => a.percentage);
    const avgPercentage = pcts.length ? Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length) : 0;
    const highestPercentage = pcts.length ? Math.round(Math.max(...pcts)) : 0;
    const lowestPercentage = pcts.length ? Math.round(Math.min(...pcts)) : 0;
    const passRate = pcts.length ? Math.round((pcts.filter((p) => p >= 50).length / pcts.length) * 100) : 0;

    const questionBreakdown = quiz.questions.map((q, idx) => {
      const correctHits = attempts.filter((a) => a.answers[idx] === q.correctIndex).length;
      const accuracyPct = attempts.length ? Math.round((correctHits / attempts.length) * 100) : 0;
      return {
        index: idx + 1,
        question: q.question,
        correctHits,
        totalAttempts: attempts.length,
        accuracyPct,
      };
    });

    res.json({
      quiz,
      attempts,
      summary: {
        attemptCount: attempts.length,
        avgPercentage,
        highestPercentage,
        lowestPercentage,
        passRate,
      },
      questionBreakdown,
    });
  } catch (error) {
    console.error('Quiz results error:', error);
    res.status(500).json({ error: 'Failed to load quiz results.' });
  }
});

app.get('/api/faculty/reports', requireAuth, requireUniversity, requireRole('faculty', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const actor = req.dbUser!;

    const baseStudents = db
      .select({
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        studentCode: studentProfiles.studentCode,
        department: studentProfiles.department,
        semester: studentProfiles.semester,
        cgpa: studentProfiles.cgpa,
        assignedFacultyId: studentProfiles.assignedFacultyId,
      })
      .from(studentProfiles)
      .innerJoin(users, eq(studentProfiles.userId, users.id));

    const students =
      actor.role === 'faculty'
        ? await baseStudents.where(and(eq(users.universityId, getUniversityId(actor)), eq(studentProfiles.assignedFacultyId, actor.id)))
        : await baseStudents.where(eq(users.universityId, getUniversityId(actor)));
    const studentIds = students.map((student) => student.userId);
    const allAtt = studentIds.length
      ? await db.select().from(attendance).where(inArray(attendance.studentUserId, studentIds))
      : [];
    const allRecords = studentIds.length
      ? await db.select().from(academicRecords).where(inArray(academicRecords.studentUserId, studentIds))
      : [];
    const quizQuery = db
      .select({
        id: quizzes.id,
        title: quizzes.title,
        status: quizzes.status,
        questions: quizzes.questions,
      })
      .from(quizzes)
      .innerJoin(courses, eq(quizzes.courseId, courses.id));
    const allQuizzes =
      actor.role === 'faculty'
        ? await quizQuery
            .where(and(eq(courses.universityId, getUniversityId(actor)), eq(quizzes.createdBy, actor.id)))
            .orderBy(desc(quizzes.createdAt))
        : await quizQuery.where(eq(courses.universityId, getUniversityId(actor))).orderBy(desc(quizzes.createdAt));
    const quizIds = allQuizzes.map((quiz) => quiz.id);
    const allAttempts = studentIds.length && quizIds.length
      ? await db
          .select()
          .from(quizAttempts)
          .where(and(inArray(quizAttempts.studentUserId, studentIds), inArray(quizAttempts.quizId, quizIds)))
      : [];

    const studentReports = students.map((st) => {
      const stAtt = allAtt.filter((a) => a.studentUserId === st.userId);
      const presentDays = stAtt.filter((a) => a.status === 'present').length;
      const lateDays = stAtt.filter((a) => a.status === 'late').length;
      const absentDays = stAtt.filter((a) => a.status === 'absent').length;
      const attendancePct = stAtt.length ? Math.round(((presentDays + lateDays) / stAtt.length) * 100) : 100;

      const stRec = allRecords.filter((r) => r.studentUserId === st.userId);
      const avgAssessmentPct = stRec.length
        ? Math.round(stRec.reduce((s, r) => s + (r.score / r.maxScore) * 100, 0) / stRec.length)
        : 0;

      const stAttempts = allAttempts.filter((a) => a.studentUserId === st.userId);
      const avgQuizPct = stAttempts.length
        ? Math.round(stAttempts.reduce((s, a) => s + a.percentage, 0) / stAttempts.length)
        : null;

      return {
        ...st,
        attendancePct,
        presentDays,
        lateDays,
        absentDays,
        totalAttendanceRecords: stAtt.length,
        avgAssessmentPct,
        quizAttemptsCount: stAttempts.length,
        avgQuizPct,
      };
    });

    const quizSummaries = allQuizzes.map((q) => {
      const qAttempts = allAttempts.filter((a) => a.quizId === q.id);
      const avgPct = qAttempts.length
        ? Math.round(qAttempts.reduce((s, a) => s + a.percentage, 0) / qAttempts.length)
        : 0;
      return {
        id: q.id,
        title: q.title,
        status: q.status,
        questionCount: q.questions.length,
        attemptCount: qAttempts.length,
        avgPercentage: avgPct,
      };
    });

    res.json({ studentReports, quizSummaries });
  } catch (error) {
    console.error('Faculty reports error:', error);
    res.status(500).json({ error: 'Failed to generate cohort reports.' });
  }
});

// ==========================================
// MODULE 9: STUDENT AI PRACTICE TESTS (5-20 QUESTIONS)
// ==========================================
app.get('/api/practice-tests', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(practiceTests)
      .where(eq(practiceTests.userId, req.dbUser!.id))
      .orderBy(desc(practiceTests.createdAt))
      .limit(20);

    const safeRows = rows.map((t) => {
      if (t.status === 'completed') return t;
      return {
        ...t,
        questions: t.questions.map((q) => ({
          id: q.id,
          question: q.question,
          options: q.options,
          topicTag: q.topicTag,
        })),
      };
    });

    res.json({ tests: safeRows });
  } catch (error) {
    console.error('Get practice tests error:', error);
    res.status(500).json({ error: 'Failed to load practice test history.' });
  }
});

app.delete('/api/practice-tests/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const testId = Number(req.params.id);
    if (!Number.isInteger(testId) || testId < 1) {
      res.status(400).json({ error: 'Invalid practice test ID.' });
      return;
    }

    const [deleted] = await db
      .delete(practiceTests)
      .where(and(eq(practiceTests.id, testId), eq(practiceTests.userId, req.dbUser!.id)))
      .returning({ id: practiceTests.id });

    if (!deleted) {
      res.status(404).json({ error: 'Practice test not found.' });
      return;
    }

    res.json({ message: 'Practice test deleted.' });
  } catch (error) {
    console.error('Delete practice test error:', error);
    res.status(500).json({ error: 'Failed to delete practice test.' });
  }
});

app.post('/api/ai/practice-tests/generate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { subject, questionCount, difficulty } = req.body as {
      subject?: string;
      questionCount?: number;
      difficulty?: string;
    };

    if (!subject || !subject.trim()) {
      res.status(400).json({ error: 'Please enter a subject or topic for your practice test.' });
      return;
    }

    const parsedCount = Number(questionCount);
    if (!Number.isInteger(parsedCount) || parsedCount < 5 || parsedCount > 20) {
      res.status(400).json({ error: 'Number of questions must be between 5 and 20.' });
      return;
    }

    const safeDifficulty = ['Easy', 'Intermediate', 'Hard', 'Mixed'].includes(String(difficulty))
      ? String(difficulty)
      : 'Mixed';

    const generatedQuestions = await runPracticeQuizGeneratorAI({
      subject: subject.trim(),
      questionCount: parsedCount,
      difficulty: safeDifficulty,
    });

    const [created] = await db
      .insert(practiceTests)
      .values({
        userId: req.dbUser!.id,
        subject: subject.trim(),
        difficulty: safeDifficulty,
        questionCount: generatedQuestions.length,
        questions: generatedQuestions,
        status: 'in_progress',
      })
      .returning();

    const safeTest = {
      ...created,
      questions: created.questions.map((q) => ({
        id: q.id,
        question: q.question,
        options: q.options,
        topicTag: q.topicTag,
      })),
    };

    res.status(201).json({ test: safeTest });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to generate AI practice test.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/ai/practice-tests/:id/submit', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const testId = Number(req.params.id);
    const { selectedAnswers } = req.body as { selectedAnswers?: number[] };

    if (!Number.isInteger(testId) || !Array.isArray(selectedAnswers)) {
      res.status(400).json({ error: 'Valid test ID and selectedAnswers array are required.' });
      return;
    }

    const [test] = await db.select().from(practiceTests).where(eq(practiceTests.id, testId)).limit(1);
    if (!test) {
      res.status(404).json({ error: 'Practice test not found.' });
      return;
    }
    if (test.userId !== req.dbUser!.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (test.status === 'completed') {
      res.status(409).json({ error: 'This practice test has already been submitted.', test });
      return;
    }

    let score = 0;
    const normalizedAnswers: number[] = [];
    const topicStats = new Map<string, { topic: string; correct: number; total: number }>();

    test.questions.forEach((q, idx) => {
      const chosen = Number.isInteger(selectedAnswers[idx]) ? Number(selectedAnswers[idx]) : -1;
      normalizedAnswers.push(chosen);
      const isRight = chosen === q.correctIndex;
      if (isRight) score += 1;

      const tag = q.topicTag || test.subject;
      const cur = topicStats.get(tag) || { topic: tag, correct: 0, total: 0 };
      cur.total += 1;
      if (isRight) cur.correct += 1;
      topicStats.set(tag, cur);
    });

    const percentage = test.questions.length > 0 ? Math.round((score / test.questions.length) * 100) : 0;

    const [updated] = await db
      .update(practiceTests)
      .set({
        selectedAnswers: normalizedAnswers,
        score,
        percentage,
        status: 'completed',
        completedAt: new Date(),
      })
      .where(eq(practiceTests.id, testId))
      .returning();

    res.json({
      test: updated,
      topicBreakdown: Array.from(topicStats.values()),
    });
  } catch (error) {
    console.error('Submit practice test error:', error);
    res.status(500).json({ error: 'Failed to grade practice test.' });
  }
});

// Guided AI Platform Walkthrough
app.post('/api/ai/walkthrough', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const actor = req.dbUser!;
    const steps = await runWalkthroughGuideAI({
      userName: actor.fullName,
      userRole: actor.role,
      department: actor.department,
    });
    res.json({ steps });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to load AI walkthrough.';
    res.status(502).json({ error: msg });
  }
});

// Notifications mark read
app.put('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Notification read error:', error);
    res.status(500).json({ error: 'Failed to mark notification read.' });
  }
});

// Error handling middleware for Multer & JSON errors
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(400).json({ error: message });
});

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    app.use('/api', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'API endpoint not found. Restart the latest Scholaris server.' });
    });
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use('/api', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'API endpoint not found. Deploy the latest Scholaris server.' });
    });
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Scholaris server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
