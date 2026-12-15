import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, studentProfiles, facultyProfiles } from '../db/schema.ts';
import { ensureSeeded } from '../server/seed.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  return process.env['JWT_SECRET'] || EPHEMERAL_SECRET;
}

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'student' | 'faculty' | 'admin' | 'developer';
  avatarUrl: string | null;
  department: string | null;
  universityId: number | null;
  isDemo: boolean;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  dbUser?: DbUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, key] = parts;
  const keyBuf = Buffer.from(key, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signSessionToken(payload: { uid: string; email: string; role: string }): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
}

export async function ensureUserInDb(
  uid: string,
  email: string,
  fullName: string,
  preferredRole?: 'student' | 'faculty' | 'admin',
  avatarUrl?: string | null,
): Promise<DbUser> {
  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing.length > 0) {
    const row = existing[0];
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      role: (row.role as DbUser['role']) || 'student',
      avatarUrl: row.avatarUrl,
      department: row.department,
      universityId: row.universityId,
      isDemo: row.isDemo,
      isActive: row.isActive,
    };
  }

  // Also check if email already exists (e.g., seeded account matched by email)
  const existingByEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existingByEmail.length > 0) {
    if (existingByEmail[0].isDemo) {
      throw new Error('Demo accounts cannot be linked to an external sign-in identity.');
    }
    const updated = await db
      .update(users)
      .set({
        uid,
        avatarUrl: avatarUrl ?? existingByEmail[0].avatarUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingByEmail[0].id))
      .returning();
    const row = updated[0];
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      role: (row.role as DbUser['role']) || 'student',
      avatarUrl: row.avatarUrl,
      department: row.department,
      universityId: row.universityId,
      isDemo: row.isDemo,
      isActive: row.isActive,
    };
  }

  const roleToUse = preferredRole || 'student';
  const inserted = await db
    .insert(users)
    .values({
      uid,
      email,
      fullName: fullName || email.split('@')[0],
      role: roleToUse,
      avatarUrl: avatarUrl || null,
      department: '',
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email, updatedAt: new Date() },
    })
    .returning();

  const created = inserted[0];
  if (roleToUse === 'student') {
    await db
      .insert(studentProfiles)
      .values({
        userId: created.id,
        studentCode: `SCH-${202600 + created.id}`,
        department: '',
        collegeName: '',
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
      })
      .onConflictDoNothing();
  } else if (roleToUse === 'faculty') {
    await db
      .insert(facultyProfiles)
      .values({
        userId: created.id,
        employeeCode: `FAC-${100 + created.id}`,
        department: '',
        designation: '',
        specialization: '',
        officeHours: '',
      })
      .onConflictDoNothing();
  }

  return {
    id: created.id,
    uid: created.uid,
    email: created.email,
    fullName: created.fullName,
    role: (created.role as DbUser['role']) || 'student',
    avatarUrl: created.avatarUrl,
    department: created.department,
    universityId: created.universityId,
    isDemo: created.isDemo,
    isActive: created.isActive,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await ensureSeeded();
  } catch (error) {
    console.error('Authentication setup failed:', error);
    res.status(500).json({ error: 'Authentication setup could not access the database.' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing Bearer token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  // 1. Try local HMAC JWT verification
  let decodedJwt: { uid: string; email: string; role: string } | null = null;
  try {
    decodedJwt = jwt.verify(token, getJwtSecret()) as {
      uid: string;
      email: string;
      role: string;
    };
  } catch {
    // This may be a Firebase ID token; try Firebase verification next.
  }

  if (decodedJwt) {
    let found;
    try {
      found = await db.select().from(users).where(eq(users.uid, decodedJwt.uid)).limit(1);
    } catch (error) {
      console.error('Local session database lookup failed:', error);
      res.status(500).json({ error: 'Authentication service could not access the user database.' });
      return;
    }

    if (found.length > 0) {
      const row = found[0];
      if (!row.isActive) {
        res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
        return;
      }
      req.dbUser = {
        id: row.id,
        uid: row.uid,
        email: row.email,
        fullName: row.fullName,
        role: (row.role as DbUser['role']) || 'student',
        avatarUrl: row.avatarUrl,
        department: row.department,
        universityId: row.universityId,
        isDemo: row.isDemo,
        isActive: row.isActive,
      };
      next();
      return;
    }

    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
    return;
  }

  // 2. Verify Firebase ID Token
  let decodedFirebase: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
  try {
    decodedFirebase = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Firebase token verification failed:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
    return;
  }

  const email = decodedFirebase.email || `${decodedFirebase.uid}@scholaris.local`;
  const name = decodedFirebase.name || email.split('@')[0];
  const picture = decodedFirebase.picture || null;
  try {
    const dbUser = await ensureUserInDb(decodedFirebase.uid, email, name, 'student', picture);
    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Firebase user database sync failed:', error);
    res.status(500).json({ error: 'Authentication service could not load your account from the database.' });
  }
};

export function requireUniversity(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (req.dbUser.universityId === null) {
    res.status(403).json({
      error: 'Join your university with its code to access this feature.',
      code: 'UNIVERSITY_REQUIRED',
    });
    return;
  }
  next();
}

export function requireRole(...roles: Array<DbUser['role']>) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!roles.includes(req.dbUser.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
