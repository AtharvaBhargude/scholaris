import { authFetch } from './firebase.ts';
import type { VoiceAction, VoiceActionResult, VoiceActionValue } from '../types/voice.ts';

function getString(fields: Record<string, VoiceActionValue>, key: string, required = false): string | undefined {
  const value = fields[key];
  if (typeof value !== 'string') {
    if (required) throw new Error(`Please provide ${key}.`);
    return undefined;
  }
  const trimmed = value.trim();
  if (required && !trimmed) throw new Error(`Please provide ${key}.`);
  return trimmed || undefined;
}

function getNumber(fields: Record<string, VoiceActionValue>, key: string): number | undefined {
  const value = fields[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value;
}

function getStringList(fields: Record<string, VoiceActionValue>, key: string): string[] | undefined {
  const value = fields[key];
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return value.map((item) => item.trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return undefined;
}

async function postJson(path: string, body: Record<string, unknown>, method = 'POST') {
  const response = await authFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('The server returned an unexpected response while processing the voice action.');
  }
  const data = await response.json() as { error?: string; [key: string]: unknown };
  if (!response.ok) throw new Error(data.error || 'The voice action could not be completed.');
  return data;
}

async function getJson(path: string) {
  const response = await authFetch(path);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('The server returned an unexpected response while resolving the requested records.');
  }
  const data = await response.json() as { error?: string; [key: string]: unknown };
  if (!response.ok) throw new Error(data.error || 'Could not load records for the voice action.');
  return data;
}

async function getCurrentUser(): Promise<{ id: number; fullName: string }> {
  const data = await getJson('/api/auth/me');
  const user = data.user;
  if (
    typeof user !== 'object' ||
    user === null ||
    !('id' in user) ||
    typeof user.id !== 'number'
  ) {
    throw new Error('Could not identify your signed-in account.');
  }
  return {
    id: user.id,
    fullName: 'fullName' in user && typeof user.fullName === 'string' ? user.fullName : 'your profile',
  };
}

async function resolveStudent(
  fields: Record<string, VoiceActionValue>,
  selfIfOmitted = false,
): Promise<{ id: number; name: string }> {
  const explicitId = getNumber(fields, 'studentId');
  if (explicitId && Number.isInteger(explicitId)) {
    return { id: explicitId, name: getString(fields, 'studentName') || `student ${explicitId}` };
  }

  const suppliedName = getString(fields, 'studentName');
  if (!suppliedName && selfIfOmitted) {
    const user = await getCurrentUser();
    return { id: user.id, name: user.fullName };
  }
  const requestedName = suppliedName?.toLocaleLowerCase();
  if (!requestedName) throw new Error('Specify a student name, student code, or ID.');
  const data = await getJson('/api/students');
  const students = Array.isArray(data.students)
    ? data.students.flatMap((item: unknown) => {
        if (
          typeof item !== 'object' ||
          item === null ||
          !('id' in item) ||
          typeof item.id !== 'number' ||
          !('fullName' in item) ||
          typeof item.fullName !== 'string'
        ) {
          return [];
        }
        return [{
          id: item.id,
          fullName: item.fullName,
          studentCode: 'studentCode' in item && typeof item.studentCode === 'string'
            ? item.studentCode
            : undefined,
        }];
      })
    : [];
  const matches = students.filter((student) =>
    student.fullName.toLocaleLowerCase() === requestedName ||
    student.studentCode?.toLocaleLowerCase() === requestedName,
  );
  if (matches.length !== 1) {
    throw new Error(matches.length
      ? 'That student name matches more than one record. Specify the student code or ID.'
      : 'I could not find that student in your accessible university records. Check the name or student code.');
  }
  return { id: matches[0].id, name: matches[0].fullName };
}

async function resolveCourse(fields: Record<string, VoiceActionValue>): Promise<{ id: number; name: string }> {
  const explicitId = getNumber(fields, 'courseId');
  if (explicitId && Number.isInteger(explicitId)) {
    return { id: explicitId, name: getString(fields, 'courseName') || `course ${explicitId}` };
  }

  const requestedName = getString(fields, 'courseName', true)!.toLocaleLowerCase();
  const data = await getJson('/api/courses');
  const courses = Array.isArray(data.courses)
    ? data.courses.filter((item): item is { id: number; code: string; title: string } =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        typeof item.id === 'number' &&
        'code' in item &&
        typeof item.code === 'string' &&
        'title' in item &&
        typeof item.title === 'string',
      )
    : [];
  const matches = courses.filter((course) =>
    course.code.toLocaleLowerCase() === requestedName ||
    course.title.toLocaleLowerCase() === requestedName ||
    `${course.code} ${course.title}`.toLocaleLowerCase() === requestedName,
  );
  if (matches.length !== 1) {
    throw new Error(matches.length
      ? 'That course name matches more than one record. Specify the course code.'
      : 'I could not find that course in your university. Check the course code or title.');
  }
  return { id: matches[0].id, name: `${matches[0].code} ${matches[0].title}` };
}

export async function executeVoiceAction(action: VoiceAction): Promise<VoiceActionResult> {
  const fields = action.fields;
  let message: string;

  if (action.targetTab === 'practice' && action.operation === 'generate') {
    const subject = getString(fields, 'subject', true)!;
    const questionCount = getNumber(fields, 'questionCount');
    if (!questionCount || questionCount < 5 || questionCount > 20 || !Number.isInteger(questionCount)) {
      throw new Error('Choose a whole number of practice questions from 5 to 20.');
    }
    const difficulty = getString(fields, 'difficulty') || 'Mixed';
    await postJson('/api/ai/practice-tests/generate', { subject, questionCount, difficulty });
    message = `I created a ${questionCount}-question ${difficulty.toLowerCase()} practice test about ${subject}.`;
  } else if (action.targetTab === 'learning' && action.operation === 'generate') {
    const targetGoal = getString(fields, 'targetGoal', true)!;
    const weeklyHours = getNumber(fields, 'weeklyHours');
    if (weeklyHours !== undefined && (weeklyHours < 2 || weeklyHours > 50)) {
      throw new Error('Weekly study time must be between 2 and 50 hours.');
    }
    await postJson('/api/ai/learning/generate', {
      targetGoal,
      currentSkills: getStringList(fields, 'currentSkills') || [],
      weeklyHours,
      experienceLevel: getString(fields, 'experienceLevel'),
    });
    message = `I created a learning path for ${targetGoal}.`;
  } else if (action.targetTab === 'career' && action.operation === 'generate') {
    const academicBackground = getString(fields, 'academicBackground', true)!;
    await postJson('/api/ai/career/recommend', {
      academicBackground,
      skills: getStringList(fields, 'skillsText') || [],
      interests: getStringList(fields, 'interestsText') || [],
      preferredIndustries: getStringList(fields, 'industriesText') || [],
      careerGoals: getString(fields, 'careerGoals'),
      strengths: getStringList(fields, 'strengthsText') || [],
      workEnvironment: getString(fields, 'workEnvironment'),
    });
    message = 'I generated career recommendations using the details you confirmed.';
  } else if (action.targetTab === 'interview' && action.operation === 'start') {
    const targetRole = getString(fields, 'targetRole', true)!;
    const mode = getString(fields, 'interviewMode') || 'offline';
    const interviewType = getString(fields, 'interviewType') || 'Mixed Technical & Behavioral';
    const formattedType = mode.toLowerCase() === 'live' || mode.toLowerCase().includes('voice')
      ? `Live Voice · ${interviewType}`
      : interviewType;
    await postJson('/api/ai/interview/start', {
      targetRole,
      difficulty: getString(fields, 'difficulty') || 'Intermediate',
      interviewType: formattedType,
    });
    message = `I started a ${mode.toLowerCase()} mock interview for ${targetRole}.`;
  } else if (action.targetTab === 'performance' && action.operation === 'predict') {
    const studentUserId = getNumber(fields, 'studentId');
    const studentName = getString(fields, 'studentName');
    const student = studentUserId || studentName
      ? await resolveStudent(fields)
      : null;
    await postJson('/api/ai/performance/predict', student ? { studentUserId: student.id } : {});
    message = student
      ? `I generated the performance prediction for ${student.name}.`
      : 'I generated your performance prediction.';
  } else if (action.targetTab === 'resume' && action.operation === 'analyze') {
    const targetRole = getString(fields, 'targetRole', true)!;
    const resumeText = getString(fields, 'resumeText', true)!;
    if (resumeText.length < 40) throw new Error('Please provide at least 40 characters of resume text.');
    await postJson('/api/ai/resume/analyze', {
      targetRole,
      resumeText,
      jobDescription: getString(fields, 'jobDescription') || '',
    });
    message = `I analyzed your resume for the ${targetRole} role.`;
  } else if (action.targetTab === 'admission' && action.operation === 'chat') {
    const query = getString(fields, 'query', true)!;
    const data = await postJson('/api/ai/admission/chat', { message: query });
    const reply = data.reply;
    const answer = typeof reply === 'object' && reply !== null && 'message' in reply && typeof reply.message === 'string'
      ? reply.message.trim()
      : '';
    message = answer
      ? `I added that to your AI Advisor Chat. ${answer.slice(0, 900)}`
      : 'I added the admission question to your AI Advisor Chat.';
  } else if (action.targetTab === 'admission' && action.operation === 'lookup') {
    const query = getString(fields, 'query', true)!;
    const data = await postJson('/api/ai/admission/live-lookup', {
      query,
      programCategory: getString(fields, 'programCategory'),
      examScores: getString(fields, 'examScores'),
      location: getString(fields, 'preferredLocation'),
      budgetInr: getNumber(fields, 'budgetInr'),
    });
    const summary = typeof data.summary === 'string' ? data.summary.trim() : '';
    const answer = typeof data.answer === 'string' ? data.answer.trim() : '';
    message = `I searched for admission information about ${query}. ${(summary || answer).slice(0, 900)}`;
  } else if (action.targetTab === 'admission' && action.operation === 'match') {
    const preferredCourse = getString(fields, 'preferredCourse', true)!;
    const qualification = getString(fields, 'qualification', true)!;
    await postJson('/api/ai/admission/recommendations', {
      programCategory: getString(fields, 'programCategory'),
      qualification,
      cgpa: getNumber(fields, 'cgpa'),
      academicScoreLabel: getString(fields, 'academicScoreLabel'),
      preferredCourse,
      preferredLocation: getString(fields, 'preferredLocation'),
      budgetInr: getNumber(fields, 'budgetInr'),
      budgetUsd: getNumber(fields, 'budgetUsd'),
      examScores: getString(fields, 'examScores'),
      includeLiveWebSearch: fields['includeLiveWebSearch'] === true,
    });
    message = `I generated university recommendations for ${preferredCourse}.`;
  } else if (action.targetTab === 'students' && action.operation === 'create_course') {
    const courseCode = getString(fields, 'courseCode', true)!;
    const courseTitle = getString(fields, 'courseTitle', true)!;
    const department = getString(fields, 'department', true)!;
    await postJson('/api/courses', {
      code: courseCode,
      title: courseTitle,
      department,
    });
    message = `I created the ${courseCode} course, ${courseTitle}.`;
  } else if (action.targetTab === 'students' && action.operation === 'record_attendance') {
    const student = await resolveStudent(fields);
    const course = await resolveCourse(fields);
    const date = getString(fields, 'attendanceDate', true)!;
    const status = getString(fields, 'attendanceStatus', true)!;
    if (!['present', 'absent', 'late'].includes(status)) {
      throw new Error('Attendance status must be present, absent, or late.');
    }
    await postJson('/api/attendance', { studentUserId: student.id, courseId: course.id, date, status });
    message = `I recorded ${status} attendance for ${student.name} in ${course.name}.`;
  } else if (action.targetTab === 'students' && action.operation === 'record_marks') {
    const student = await resolveStudent(fields);
    const course = await resolveCourse(fields);
    const title = getString(fields, 'assessmentTitle', true)!;
    const score = getNumber(fields, 'score');
    if (score === undefined) throw new Error('Marks require a numeric score.');
    await postJson('/api/academic-records', {
      studentUserId: student.id,
      courseId: course.id,
      title,
      score,
      maxScore: getNumber(fields, 'maxScore') || 100,
      assessmentType: getString(fields, 'assessmentType'),
      facultyRemark: getString(fields, 'remark'),
    });
    message = `I recorded the ${title} mark for ${student.name} in ${course.name}.`;
  } else if (action.targetTab === 'students' && action.operation === 'update_student') {
    const student = await resolveStudent(fields, true);
    const changes: Record<string, unknown> = {};
    for (const key of ['cgpa', 'semester'] as const) {
      const value = getNumber(fields, key);
      if (value !== undefined) changes[key] = value;
    }
    for (const key of ['targetCareer', 'department'] as const) {
      const value = getString(fields, key);
      if (value) changes[key] = value;
    }
    if (Object.keys(changes).length === 0) {
      throw new Error('Provide at least one supported student-profile change.');
    }
    await postJson(`/api/students/${student.id}`, changes, 'PUT');
    message = `I updated the student profile for ${student.name}.`;
  } else if (action.targetTab === 'quizzes' && action.operation === 'create') {
    const title = getString(fields, 'title', true)!;
    const topic = getString(fields, 'topic', true)!;
    const course = await resolveCourse(fields);
    const questionCount = getNumber(fields, 'questionCount');
    if (!questionCount || questionCount < 1 || questionCount > 20) {
      throw new Error('Quiz creation needs a question count from 1 to 20.');
    }
    const draft = await postJson('/api/ai/quizzes/draft', {
      courseId: course.id,
      topic,
      questionCount,
      difficulty: getString(fields, 'difficulty') || 'Medium',
    });
    const questions = draft.questions;
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error('The AI did not return quiz questions, so nothing was saved.');
    }
    await postJson('/api/quizzes', {
      title,
      description: getString(fields, 'description') || `Voice-created quiz about ${topic}`,
      courseId: course.id,
      timeLimitMinutes: getNumber(fields, 'timeLimitMinutes') || 30,
      status: 'draft',
      questions,
    });
    message = `I created a ${questionCount}-question draft quiz about ${topic} for ${course.name}. It is not published.`;
  } else if (action.targetTab === 'learning' && action.operation === 'update_progress') {
    const moduleName = getString(fields, 'moduleName', true)!.toLocaleLowerCase();
    const user = await getCurrentUser();
    const learningData = await getJson(`/api/learning/${user.id}`);
    const paths: unknown[] = Array.isArray(learningData.paths) ? learningData.paths : [];
    const modules = paths.flatMap((path) => {
      if (typeof path !== 'object' || path === null || !('modules' in path)) {
        return [];
      }
      const pathModules: unknown = path.modules;
      if (!Array.isArray(pathModules)) return [];
      return pathModules.filter((mod: unknown): mod is { id: number; title: string } =>
        typeof mod === 'object' &&
        mod !== null &&
        'id' in mod &&
        typeof mod.id === 'number' &&
        'title' in mod &&
        typeof mod.title === 'string',
      );
    });
    const matches = modules.filter((mod) => mod.title.toLocaleLowerCase() === moduleName);
    if (matches.length !== 1) {
      throw new Error(matches.length
        ? 'More than one learning module has that title. Specify a more exact module name.'
        : 'I could not find that module in your learning paths.');
    }
    const status = getString(fields, 'status');
    const progressPercent = getNumber(fields, 'progressPercent');
    if (status && !['not_started', 'in_progress', 'completed'].includes(status)) {
      throw new Error('Progress status must be not started, in progress, or completed.');
    }
    if (progressPercent !== undefined && (progressPercent < 0 || progressPercent > 100)) {
      throw new Error('Progress must be between 0 and 100 percent.');
    }
    await postJson('/api/learning/progress', {
      moduleId: matches[0].id,
      ...(status ? { status } : {}),
      ...(progressPercent !== undefined ? { progressPercent } : {}),
    }, 'PUT');
    message = `I updated progress for ${matches[0].title}.`;
  } else if (action.targetTab === 'settings' && action.operation === 'update_profile') {
    const allowedFields = [
      'fullName',
      'department',
      'collegeName',
      'targetCareer',
      'targetDegree',
      'cgpa',
      'semester',
      'designation',
      'officeHours',
    ] as const;
    const profile: Record<string, unknown> = {};
    for (const key of allowedFields) {
      const value = fields[key];
      if (typeof value === 'string' || ((key === 'cgpa' || key === 'semester') && typeof value === 'number')) {
        profile[key] = value;
      }
    }
    for (const key of ['skillsText', 'interestsText', 'strengthsText'] as const) {
      const values = getStringList(fields, key);
      if (values) {
        const apiKey = key === 'skillsText' ? 'skills' : key === 'interestsText' ? 'interests' : 'strengths';
        profile[apiKey] = values;
      }
    }
    const workEnvironment = getString(fields, 'workEnvironment');
    if (workEnvironment) profile['workEnvironment'] = workEnvironment;
    if (Object.keys(profile).length === 0) throw new Error('No supported profile changes were provided.');
    await postJson('/api/auth/profile', profile, 'PUT');
    message = 'I updated your profile with the changes you confirmed.';
  } else {
    throw new Error('That create or edit action is not available in this tab.');
  }

  return { ok: true, message };
}
