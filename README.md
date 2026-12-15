# Scholaris — AI-Powered Education & Career Intelligence Platform

Scholaris is a full-stack academic and career intelligence platform connecting normalized PostgreSQL academic data, supervised machine learning performance prediction, and structured Groq AI modules into a unified workspace for Students, Faculty, and Administrators.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Motion, Lucide React
- **Backend**: Node.js + Express (`server.ts`), Drizzle ORM, Multer, Mammoth
- **Database**: PostgreSQL (Supabase or compatible) with 24 normalized tables (`src/db/schema.ts`)
- **Authentication & RBAC**: Firebase Authentication (Google Sign-In) + server-side `scrypt`/JWT session verification (`src/middleware/auth.ts`) enforcing strict Student, Faculty, and Administrator boundaries
- **ML & AI Layer**:
  - Supervised Random Forest Regressor (`src/server/ml-predictor.ts`) with 80/20 train/test evaluation (`R²`, `MAE`, `Accuracy`) and explainable feature attribution
  - Centralized Groq API service (`src/server/ai-service.ts`) using Groq's OpenAI-compatible chat, speech-to-text, and text-to-speech endpoints

## Core Modules

1. **AI Admission Assistant**: Grounded against verified institutional records in PostgreSQL; explicitly tags `[Verified Database Fact]` vs `[AI Guidance]`.
2. **Smart Student Management**: Attendance tracking, assessment records, faculty remarks, course management, and admin role permissions.
3. **Student Performance Prediction**: Random Forest score range projection, risk indicator, subject-level diagnostics, and personalized study guidance.
4. **AI Resume Analyzer**: PDF, DOCX, and text analysis with ATS compatibility, job match scoring, missing skills, grammar checks, and portfolio project suggestions.
5. **AI Career Recommendation Engine**: Multi-role fit scoring, skill-gap mapping, and side-by-side career comparison.
6. **Personalized Learning Path Generator**: Stage-by-stage curricula with estimated hours, resources, assignments, progress updates, and interactive practice quizzes.
7. **AI Interview Preparation Assistant**: Role/difficulty mock sessions with optional browser speech-to-text, 6-criteria rubric evaluation, answer rewrites, and radar reports.

## Environment Variables

Configure these in `.env` locally and in your hosting provider's secret manager when deployed:

- `GROQ_API_KEY`: Groq API key (server-side only)
- `GROQ_MODEL`: Optional chat model override (defaults to `openai/gpt-oss-120b`)
- `APP_URL`: Hosted application URL
- `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: PostgreSQL connection credentials
- `SQL_SSL`: Set to `true` to enable TLS for PostgreSQL.
- `SQL_SSL_MODE`: `require` encrypts the connection without verifying the server certificate; `verify-full` enables certificate verification and can use `SQL_SSL_CA_PATH` for a trusted CA file.

## Local & Docker Commands

```bash
npm install
npx drizzle-kit push --config=src/db/drizzle.config.ts
npm run dev
```

## Render Deployment

Create a Render **Web Service** connected to this repository:

- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Set `NODE_ENV=production`; Render supplies `PORT`.
- Add the environment variables from `.env.example` in Render's Environment settings. Use Supabase's **Session Pooler** connection values and set `SQL_SSL=true`.
- Apply the database schema once before the service starts using the same Supabase connection values: `npx drizzle-kit push --config=src/db/drizzle.config.ts`.
- Add the Render hostname (for example, `your-service.onrender.com`) to Firebase Authentication's authorized domains and enable Google as a sign-in provider.

The Firebase web configuration in `firebase-applet-config.json` must belong to the same Firebase project where Google sign-in and the Render authorized domain are configured.
