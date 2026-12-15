export type UserRole = 'student' | 'faculty' | 'admin' | 'developer';

export type NavSection =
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
  | 'settings'
  | 'developer-dashboard'
  | 'developer-reports';

export interface PlatformUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  avatarUrl: string | null;
  department: string | null;
  universityId: number | null;
  isActive?: boolean;
}

export interface StudentProfile {
  id: number;
  userId: number;
  studentCode: string;
  department: string;
  collegeName: string;
  semester: number;
  cgpa: number;
  targetCareer: string | null;
  targetDegree: string | null;
  preferredLocation: string | null;
  budgetUsd: number | null;
  entranceScores: Record<string, string | number> | null;
  skills: string[] | null;
  interests: string[] | null;
  strengths: string[] | null;
  workEnvironment: string | null;
  bio: string | null;
  assignedFacultyId: number | null;
}

export interface FacultyProfile {
  id: number;
  userId: number;
  employeeCode: string;
  department: string;
  designation: string;
  specialization: string | null;
  officeHours: string | null;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface VerifiedInstitution {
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
  isVerified: boolean;
}

export interface PublicOverview {
  stats: {
    activeStudents: number;
    activeCourses: number;
    verifiedInstitutions: number;
    academicEvaluations: number;
  };
  mlModelMetrics: {
    modelName: string;
    r2: number;
    mae: number;
    accuracy: number;
    trainingSamples: number;
  };
  sampleInstitutions: VerifiedInstitution[];
}
