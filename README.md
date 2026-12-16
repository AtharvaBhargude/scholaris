# Scholaris — AI-Powered Education & Career Intelligence Platform

Scholaris is a full-stack academic and career intelligence platform connecting normalized PostgreSQL academic data, supervised machine learning performance prediction, and structured Groq AI modules into a unified workspace for Students, Faculty, and Administrators.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Motion, Lucide React
- **Backend**: Node.js + Express (`server.ts`), Drizzle ORM, Multer, Mammoth
- **Database**: PostgreSQL (Supabase or compatible), managed with Drizzle ORM (`src/db/schema.ts`)
- **Authentication & RBAC**: Firebase Authentication (Google Sign-In) + server-side `scrypt`/JWT session verification, with university-scoped student, faculty, and administrator access plus a private developer role
- **ML & AI Layer**:
  - Supervised Random Forest Regressor (`src/server/ml-predictor.ts`) with 80/20 train/test evaluation (`R²`, `MAE`, `Accuracy`) and explainable feature attribution
  - Centralized Groq API service (`src/server/ai-service.ts`) using Groq's OpenAI-compatible chat, speech-to-text, and text-to-speech endpoints
  - The voice assistant can clarify missing details, then create or update supported records across user tabs only after explicit spoken or button confirmation. It does not expose delete, account-role, ban, credential, or quiz-publishing actions; resume text must be supplied by the user.

## Core Modules

1. **AI Admission Assistant**: Grounded against verified institutional records in PostgreSQL; explicitly tags `[Verified Database Fact]` vs `[AI Guidance]`.
2. **Smart Student Management**: Attendance tracking, assessment records, faculty remarks, course management, and admin role permissions.
3. **Student Performance Prediction**: Random Forest score range projection, risk indicator, subject-level diagnostics, and personalized study guidance.
4. **AI Resume Analyzer**: PDF, DOCX, and text analysis with ATS compatibility, job match scoring, missing skills, grammar checks, and portfolio project suggestions.
5. **AI Career Recommendation Engine**: Multi-role fit scoring, skill-gap mapping, and side-by-side career comparison.
6. **Personalized Learning Path Generator**: Stage-by-stage curricula with estimated hours, resources, assignments, progress updates, and interactive practice quizzes.
7. **AI Interview Preparation Assistant**: Offline text practice and a voice-only live interviewer with animated speech/listening states, spoken 6-criteria feedback, answer rewrites, and deletable session history.

## Environment Variables

Configure these in `.env` locally and in your hosting provider's secret manager when deployed:

- `GROQ_API_KEY`: Groq API key (server-side only)
- `GROQ_MODEL`: Optional chat model override (defaults to `openai/gpt-oss-120b`)
- `APP_URL`: Hosted application URL
- `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: PostgreSQL connection credentials
- `SQL_SSL`: Set to `true` to enable TLS for PostgreSQL.
- `SQL_SSL_MODE`: `require` encrypts the connection without verifying the server certificate; `verify-full` enables certificate verification and can use `SQL_SSL_CA_PATH` for a trusted CA file.
- `DEVELOPER_EMAIL`, `DEVELOPER_PASSWORD`: Private developer-console credentials; set only in local `.env` or the hosting secret manager. The developer account is created on its first successful environment-backed sign-in and cannot be registered through the public form.
- `DEVELOPER_NAME`: Optional display name for the private developer account.

## University workspaces

- A university administrator registers with the institution name. Scholaris creates a unique join code that is shown on the administrator dashboard.
- Students and faculty may register with that code or join an existing unassigned account. Unassigned users can use independent tools immediately; the code is requested only for university-linked dashboard, student, quiz/attendance, and performance features. University data remains server-side scoped.
- Seeded mock/demo accounts are assigned to a separate demo university. Demo identities are accepted only by the explicit sandbox login; the developer can turn that login on or off from Platform Metrics. Sandbox API hits are included in API totals and counted separately, while demo accounts remain excluded from user counts.
- Existing non-demo accounts remain unassigned until they enter a university join code. They can sign in and use independent tools; university-specific features prompt them to join when opened.
- Login, registration, demo login, and developer login are limited to five failed attempts per IP/account within 15 minutes. The limiter is in-process; multi-instance deployments should use a shared rate-limit store for cluster-wide enforcement.
- User-submitted reports are visible only to the developer account. The developer console also reports app rating averages/counts, application API/AI request counts, recent active users, database size, and provides user ban controls.

## Local & Docker Commands

```bash
npm install
npx drizzle-kit push --config=src/db/drizzle.config.ts
npm run dev
```

Run the Drizzle push command again after pulling schema changes so the university tenancy, demo isolation, reports, app ratings, platform settings, and API-usage tables/columns are added to the database. Existing demo users are moved into the dedicated demo university on the next server start; existing non-demo accounts remain unassigned.
New accounts keep academic details unset until the user enters them in Profile & Settings; demo accounts retain their sample data.

## Render Deployment

Create a Render **Web Service** connected to this repository:

- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Set `NODE_ENV=production`; Render supplies `PORT`.
- Add the environment variables from `.env.example` in Render's Environment settings. Use Supabase's **Session Pooler** connection values and set `SQL_SSL=true`.
- Apply the database schema once before the service starts using the same Supabase connection values: `npx drizzle-kit push --config=src/db/drizzle.config.ts`.
- Add the Render hostname (for example, `your-service.onrender.com`) to Firebase Authentication's authorized domains and enable Google as a sign-in provider.

The Firebase web configuration in `firebase-applet-config.json` must belong to the same Firebase project where Google sign-in and the Render authorized domain are configured.
