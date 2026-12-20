import { isTeacherToolkitModuleId } from '../data/teacherToolkit.ts';
import type {
  AcademicPlanScope,
  AcademicPlannerInputs,
  AssessmentEvaluationInputs,
  LessonPlanInputs,
  QuestionPaperInputs,
  QuestionPaperTypeOption,
  TeacherToolkitAnyInputs,
  TeacherToolkitInputsMap,
  TeacherToolkitModuleId,
  TeachingAssistantInputs,
  TeachingSupportFocus,
  WorksheetDifficulty,
  WorksheetInputs,
} from '../types/chat.ts';
import { BRAND_IDENTITY_AND_INTRODUCTION_RULES } from './chatoffBranding.ts';

export const WORKSHEET_DIFFICULTIES: readonly WorksheetDifficulty[] = [
  'Easy',
  'Medium',
  'Hard',
  'Mixed',
];

export const QUESTION_PAPER_TYPE_OPTIONS: readonly QuestionPaperTypeOption[] = [
  'MCQs',
  'Fill in the Blanks',
  'Short Answer',
  'Long Answer',
  'Case / Application',
];

export const TEACHING_SUPPORT_FOCUSES: readonly TeachingSupportFocus[] = [
  'Complete Teaching Guide',
  'Concept Explanation',
  'Teaching Strategies',
  'Examples & Analogies',
  'Classroom Activities',
];

export const ACADEMIC_PLAN_SCOPES: readonly AcademicPlanScope[] = [
  'Full Academic Year',
  'Term 1',
  'Term 2',
  'Monthly Breakdown',
];

const MAX_SHORT_FIELD = 160;
const MAX_MEDIUM_FIELD = 1200;
const MAX_LONG_FIELD = 6000;

export function createDefaultInputs<T extends TeacherToolkitModuleId>(
  moduleId: T
): TeacherToolkitInputsMap[T] {
  switch (moduleId) {
    case 'lesson_plan_creator':
      return {
        classGrade: '',
        subject: '',
        topic: '',
        duration: '45 minutes',
        learningObjectives: '',
        additionalNotes: '',
      } as TeacherToolkitInputsMap[T];
    case 'worksheet_generator':
      return {
        classGrade: '',
        subject: '',
        topic: '',
        difficulty: 'Medium',
        questionCount: 10,
        includeAnswerKey: true,
        additionalNotes: '',
      } as TeacherToolkitInputsMap[T];
    case 'question_paper_generator':
      return {
        classGrade: '',
        subject: '',
        chapters: '',
        totalMarks: 50,
        duration: '2 hours',
        questionTypes: ['MCQs', 'Short Answer', 'Long Answer'],
        includeMarkingScheme: true,
      } as TeacherToolkitInputsMap[T];
    case 'teaching_assistant':
      return {
        topicOrProblem: '',
        classGrade: '',
        subject: '',
        supportFocus: 'Complete Teaching Guide',
      } as TeacherToolkitInputsMap[T];
    case 'assessment_evaluation':
      return {
        subjectAndTopic: '',
        studentName: '',
        maxMarks: 10,
        answerKeyOrCriteria: '',
        studentAnswer: '',
      } as TeacherToolkitInputsMap[T];
    case 'academic_planner':
      return {
        academicYear: '2026-2027',
        classGrade: '',
        subjects: '',
        syllabusTopics: '',
        availableTeachingDays: 120,
        planScope: 'Full Academic Year',
      } as TeacherToolkitInputsMap[T];
  }
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseBoundedInt(value: unknown, min: number, max: number): number | null {
  const num = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) return null;
  return rounded;
}

export interface ValidatedToolkitPromptPayload<
  T extends TeacherToolkitModuleId = TeacherToolkitModuleId,
> {
  moduleId: T;
  inputs: TeacherToolkitInputsMap[T];
  systemInstruction: string;
  userPrompt: string;
  suggestedTitle: string;
  suggestedSubtitle: string;
}

export type ToolkitValidationResult =
  | { ok: true; value: ValidatedToolkitPromptPayload }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const TEACHER_TOOLKIT_BASE_INSTRUCTION = `You are CHATOFF AI Teacher Toolkit, an expert curriculum designer, classroom pedagogy specialist, and academic assessment assistant for school and college teachers.
${BRAND_IDENTITY_AND_INTRODUCTION_RULES}

GENERAL FORMATTING & QUALITY STANDARDS:
- Produce clean, well-structured, classroom-ready Markdown with clear headings (##, ###), concise bullet points, numbered items, and Markdown tables where helpful.
- Use clear mathematical notation ($...$ for inline math, $$...$$ for display equations) whenever mathematics or science formulas appear.
- Write directly as ready-to-use teaching material. Do NOT include conversational filler like "Sure, here is..." or meta-commentary before or after the deliverable.
- Never fabricate student quotes, curriculum standards not mentioned by the teacher, or placeholder "[Insert ... here]" blanks where real content should be generated.`;

function buildModuleSystemInstruction(moduleId: TeacherToolkitModuleId): string {
  switch (moduleId) {
    case 'lesson_plan_creator':
      return `${TEACHER_TOOLKIT_BASE_INSTRUCTION}

MODULE ROLE: LESSON PLAN CREATOR
Produce a complete, immediately teachable lesson plan containing:
1. Lesson Overview table (Class/Grade, Subject, Topic, Duration)
2. Measurable Learning Objectives
3. Required Teaching Materials & Preparation
4. Timed Instructional Sequence (Warm-Up / Hook, Direct Instruction, Guided Practice, Student Activity, Closure & Recap) with minute allocations summing strictly to the requested duration
5. Differentiation Strategies (Support for struggling learners & Extension for advanced learners)
6. Formative Assessment Check & Homework Assignment`;

    case 'worksheet_generator':
      return `${TEACHER_TOOLKIT_BASE_INSTRUCTION}

MODULE ROLE: WORKSHEET GENERATOR
Produce a clean, classroom-ready student worksheet containing:
1. Printable Student Header (Class, Subject, Topic, Difficulty, Name / Roll No. / Date lines)
2. Clear Student Instructions
3. Exact requested number of well-crafted, grade-appropriate exercises and questions organized logically (varied question formats appropriate for the topic and difficulty level, with clear workspace cues)
4. If requested, a clearly separated "## Teacher Answer Key" section at the end with concise, accurate answers and step-by-step solutions where needed.`;

    case 'question_paper_generator':
      return `${TEACHER_TOOLKIT_BASE_INSTRUCTION}

MODULE ROLE: QUESTION PAPER GENERATOR
Produce a formal, print-ready examination paper containing:
1. Formal Examination Header (Class, Subject, Chapters Covered, Maximum Marks, Time Allowed)
2. General Instructions for Candidates
3. Marks Distribution Blueprint Table (Section, Question Type, Number of Questions, Marks per Question, Section Total) — the sum of all section totals MUST equal the exact requested Total Marks
4. Properly divided Sections (Section A, Section B, ...) containing only the selected question types, with explicit marks shown next to every question (e.g., **[2 Marks]**)
5. If requested, a clearly separated "## Marking Scheme & Model Answers" section with mark breakdown points matching the paper.`;

    case 'teaching_assistant':
      return `${TEACHER_TOOLKIT_BASE_INSTRUCTION}

MODULE ROLE: TEACHING ASSISTANT
Act as a master educator supporting a fellow teacher. Provide practical, classroom-tested guidance containing:
1. Clear Concept Breakdown (student-friendly explanation tailored to the class level)
2. Practical Teaching Strategies & Step-by-Step Delivery Approach
3. Relatable Real-World Examples & Analogies
4. Common Student Misconceptions & How to Correct Them
5. Engaging Classroom Activities (with clear steps and estimated time)
6. Quick Check-for-Understanding Questions for the teacher to ask in class.`;

    case 'assessment_evaluation':
      return `${TEACHER_TOOLKIT_BASE_INSTRUCTION}

MODULE ROLE: ASSESSMENT & EVALUATION
Evaluate the student's actual submitted response fairly, transparently, and strictly against the provided Answer Key / Marking Criteria.
Your report MUST contain:
1. Evaluation Summary (Student Name if given, Subject/Topic, **Marks Awarded: X / Max Marks**, Performance Band)
2. **Evaluation Basis & Rubric Breakdown Table** mapping each criterion / key point from the teacher's answer key to: Max Marks, Marks Awarded, and Evidence from Student Answer
3. Specific Corrections & Missing Concepts (quoting or referencing what the student wrote vs. what was expected)
4. Student Strengths (what the student did well)
5. Constructive, Encouraging Student Feedback & Next Study Steps.
Never invent points the student did not write, and ensure awarded marks sum strictly to the total shown and never exceed Max Marks.`;

    case 'academic_planner':
      return `${TEACHER_TOOLKIT_BASE_INSTRUCTION}

MODULE ROLE: ACADEMIC PLANNER
Create a realistic, well-paced academic teaching schedule covering ALL provided subjects and syllabus topics within the exact available teaching days.
Your plan MUST contain:
1. Academic Plan Overview Table (Academic Year, Class/Grade, Scope, Subjects, Total Available Teaching Days)
2. Structured Pacing Schedule Table (Phase / Week, Days Allocated, Subject, Syllabus Topics Covered, Classroom Focus / Milestones) where total allocated days fit accurately within the available teaching days (including dedicated revision and assessment buffer days)
3. Key Academic Milestones & Assessment Checkpoints
4. Practical Syllabus Pacing & Buffer Recommendations for the teacher.`;
  }
}

export function validateAndBuildToolkitPrompt(
  rawModuleId: unknown,
  rawInputs: unknown
): ToolkitValidationResult {
  if (typeof rawModuleId !== 'string' || !isTeacherToolkitModuleId(rawModuleId)) {
    return { ok: false, error: 'Invalid Teacher Toolkit module selected.' };
  }
  if (!rawInputs || typeof rawInputs !== 'object') {
    return { ok: false, error: 'Please fill in the required fields before generating.' };
  }

  const obj = rawInputs as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  switch (rawModuleId) {
    case 'lesson_plan_creator': {
      const inputs: LessonPlanInputs = {
        classGrade: cleanString(obj.classGrade, MAX_SHORT_FIELD),
        subject: cleanString(obj.subject, MAX_SHORT_FIELD),
        topic: cleanString(obj.topic, MAX_SHORT_FIELD),
        duration: cleanString(obj.duration, MAX_SHORT_FIELD),
        learningObjectives: cleanString(obj.learningObjectives, MAX_MEDIUM_FIELD),
        additionalNotes: cleanString(obj.additionalNotes, MAX_MEDIUM_FIELD),
      };
      if (!inputs.classGrade) fieldErrors.classGrade = 'Enter class or grade level.';
      if (!inputs.subject) fieldErrors.subject = 'Enter the subject.';
      if (!inputs.topic) fieldErrors.topic = 'Enter the lesson topic.';
      if (!inputs.duration) fieldErrors.duration = 'Enter lesson duration (e.g., 45 minutes).';
      if (!inputs.learningObjectives) {
        fieldErrors.learningObjectives = 'Enter at least one learning objective.';
      }
      if (Object.keys(fieldErrors).length > 0) {
        return { ok: false, error: 'Please complete all required lesson plan fields.', fieldErrors };
      }

      const userPrompt = [
        'Create a structured, classroom-ready lesson plan with these exact parameters:',
        `- Class / Grade: ${inputs.classGrade}`,
        `- Subject: ${inputs.subject}`,
        `- Lesson Topic: ${inputs.topic}`,
        `- Lesson Duration: ${inputs.duration}`,
        `- Learning Objectives:\n${inputs.learningObjectives}`,
        inputs.additionalNotes ? `- Additional Teacher Notes:\n${inputs.additionalNotes}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      return {
        ok: true,
        value: {
          moduleId: rawModuleId,
          inputs,
          systemInstruction: buildModuleSystemInstruction(rawModuleId),
          userPrompt,
          suggestedTitle: `Lesson Plan: ${inputs.topic}`,
          suggestedSubtitle: `${inputs.classGrade} · ${inputs.subject} · ${inputs.duration}`,
        },
      };
    }

    case 'worksheet_generator': {
      const difficultyCandidate = cleanString(obj.difficulty, 32) as WorksheetDifficulty;
      const difficulty: WorksheetDifficulty = WORKSHEET_DIFFICULTIES.includes(difficultyCandidate)
        ? difficultyCandidate
        : 'Medium';
      const questionCount = parseBoundedInt(obj.questionCount, 1, 40);

      const inputs: WorksheetInputs = {
        classGrade: cleanString(obj.classGrade, MAX_SHORT_FIELD),
        subject: cleanString(obj.subject, MAX_SHORT_FIELD),
        topic: cleanString(obj.topic, MAX_SHORT_FIELD),
        difficulty,
        questionCount: questionCount ?? 10,
        includeAnswerKey: obj.includeAnswerKey !== false,
        additionalNotes: cleanString(obj.additionalNotes, MAX_MEDIUM_FIELD),
      };

      if (!inputs.classGrade) fieldErrors.classGrade = 'Enter class or grade level.';
      if (!inputs.subject) fieldErrors.subject = 'Enter the subject.';
      if (!inputs.topic) fieldErrors.topic = 'Enter the worksheet topic.';
      if (questionCount === null) {
        fieldErrors.questionCount = 'Enter a question count between 1 and 40.';
      }
      if (Object.keys(fieldErrors).length > 0) {
        return { ok: false, error: 'Please complete all required worksheet fields.', fieldErrors };
      }

      const userPrompt = [
        'Generate a complete, classroom-ready worksheet with these exact specifications:',
        `- Class / Grade: ${inputs.classGrade}`,
        `- Subject: ${inputs.subject}`,
        `- Topic: ${inputs.topic}`,
        `- Difficulty Level: ${inputs.difficulty}`,
        `- Exact Number of Questions: ${inputs.questionCount}`,
        `- Include Teacher Answer Key at the end: ${inputs.includeAnswerKey ? 'Yes' : 'No'}`,
        inputs.additionalNotes ? `- Special Instructions:\n${inputs.additionalNotes}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      return {
        ok: true,
        value: {
          moduleId: rawModuleId,
          inputs,
          systemInstruction: buildModuleSystemInstruction(rawModuleId),
          userPrompt,
          suggestedTitle: `Worksheet: ${inputs.topic}`,
          suggestedSubtitle: `${inputs.classGrade} · ${inputs.subject} · ${inputs.difficulty} (${inputs.questionCount} Qs)`,
        },
      };
    }

    case 'question_paper_generator': {
      const totalMarks = parseBoundedInt(obj.totalMarks, 5, 200);
      const rawTypes = Array.isArray(obj.questionTypes) ? obj.questionTypes : [];
      const questionTypes = rawTypes
        .filter((item): item is QuestionPaperTypeOption =>
          typeof item === 'string' &&
          (QUESTION_PAPER_TYPE_OPTIONS as readonly string[]).includes(item)
        );

      const inputs: QuestionPaperInputs = {
        classGrade: cleanString(obj.classGrade, MAX_SHORT_FIELD),
        subject: cleanString(obj.subject, MAX_SHORT_FIELD),
        chapters: cleanString(obj.chapters, MAX_MEDIUM_FIELD),
        totalMarks: totalMarks ?? 50,
        duration: cleanString(obj.duration, MAX_SHORT_FIELD),
        questionTypes,
        includeMarkingScheme: obj.includeMarkingScheme !== false,
      };

      if (!inputs.classGrade) fieldErrors.classGrade = 'Enter class or grade level.';
      if (!inputs.subject) fieldErrors.subject = 'Enter the subject.';
      if (!inputs.chapters) fieldErrors.chapters = 'Enter chapters or syllabus topics.';
      if (totalMarks === null) fieldErrors.totalMarks = 'Enter total marks between 5 and 200.';
      if (!inputs.duration) fieldErrors.duration = 'Enter exam duration (e.g., 2 hours).';
      if (inputs.questionTypes.length === 0) {
        fieldErrors.questionTypes = 'Select at least one question type.';
      }
      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: 'Please complete all required question paper fields.',
          fieldErrors,
        };
      }

      const userPrompt = [
        'Prepare a formal, print-ready examination question paper with these exact requirements:',
        `- Class / Grade: ${inputs.classGrade}`,
        `- Subject: ${inputs.subject}`,
        `- Chapters / Units Covered: ${inputs.chapters}`,
        `- Total Maximum Marks: ${inputs.totalMarks}`,
        `- Exam Duration: ${inputs.duration}`,
        `- Selected Question Types: ${inputs.questionTypes.join(', ')}`,
        `- Include Marking Scheme & Model Answers: ${inputs.includeMarkingScheme ? 'Yes' : 'No'}`,
        `IMPORTANT: Ensure the marks across all sections add up strictly to ${inputs.totalMarks} marks.`,
      ].join('\n');

      return {
        ok: true,
        value: {
          moduleId: rawModuleId,
          inputs,
          systemInstruction: buildModuleSystemInstruction(rawModuleId),
          userPrompt,
          suggestedTitle: `${inputs.subject} Question Paper (${inputs.classGrade})`,
          suggestedSubtitle: `${inputs.totalMarks} Marks · ${inputs.duration} · ${inputs.chapters.slice(0, 60)}`,
        },
      };
    }

    case 'teaching_assistant': {
      const focusCandidate = cleanString(obj.supportFocus, 64) as TeachingSupportFocus;
      const supportFocus: TeachingSupportFocus = TEACHING_SUPPORT_FOCUSES.includes(focusCandidate)
        ? focusCandidate
        : 'Complete Teaching Guide';

      const inputs: TeachingAssistantInputs = {
        topicOrProblem: cleanString(obj.topicOrProblem, MAX_MEDIUM_FIELD),
        classGrade: cleanString(obj.classGrade, MAX_SHORT_FIELD),
        subject: cleanString(obj.subject, MAX_SHORT_FIELD),
        supportFocus,
      };

      if (!inputs.topicOrProblem) {
        fieldErrors.topicOrProblem = 'Describe the teaching topic or classroom challenge.';
      }
      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: 'Please enter a teaching topic or classroom problem.',
          fieldErrors,
        };
      }

      const userPrompt = [
        'Provide practical classroom teaching guidance for the following:',
        `- Topic or Classroom Problem:\n${inputs.topicOrProblem}`,
        inputs.classGrade ? `- Class / Grade Level: ${inputs.classGrade}` : '',
        inputs.subject ? `- Subject: ${inputs.subject}` : '',
        `- Primary Support Focus: ${inputs.supportFocus}`,
      ]
        .filter(Boolean)
        .join('\n');

      const shortTopic = inputs.topicOrProblem.replace(/\s+/g, ' ').slice(0, 52);
      return {
        ok: true,
        value: {
          moduleId: rawModuleId,
          inputs,
          systemInstruction: buildModuleSystemInstruction(rawModuleId),
          userPrompt,
          suggestedTitle: `Teaching Guide: ${shortTopic}`,
          suggestedSubtitle: [inputs.classGrade, inputs.subject, inputs.supportFocus]
            .filter(Boolean)
            .join(' · '),
        },
      };
    }

    case 'assessment_evaluation': {
      const maxMarks = parseBoundedInt(obj.maxMarks, 1, 200);
      const inputs: AssessmentEvaluationInputs = {
        subjectAndTopic: cleanString(obj.subjectAndTopic, MAX_SHORT_FIELD),
        studentName: cleanString(obj.studentName, MAX_SHORT_FIELD),
        maxMarks: maxMarks ?? 10,
        answerKeyOrCriteria: cleanString(obj.answerKeyOrCriteria, MAX_LONG_FIELD),
        studentAnswer: cleanString(obj.studentAnswer, MAX_LONG_FIELD),
      };

      if (maxMarks === null) fieldErrors.maxMarks = 'Enter maximum marks between 1 and 200.';
      if (!inputs.answerKeyOrCriteria) {
        fieldErrors.answerKeyOrCriteria = 'Provide an answer key or marking criteria.';
      }
      if (!inputs.studentAnswer) {
        fieldErrors.studentAnswer = 'Paste or type the student response to evaluate.';
      }
      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: 'Please enter the answer key/criteria and student answer.',
          fieldErrors,
        };
      }

      const userPrompt = [
        'Evaluate the following student submission strictly against the provided marking criteria:',
        inputs.subjectAndTopic ? `- Subject / Question Context: ${inputs.subjectAndTopic}` : '',
        inputs.studentName ? `- Student Name / ID: ${inputs.studentName}` : '',
        `- Maximum Marks: ${inputs.maxMarks}`,
        `\n### Teacher Answer Key / Marking Criteria:\n${inputs.answerKeyOrCriteria}`,
        `\n### Student Answer to Evaluate:\n${inputs.studentAnswer}`,
      ]
        .filter(Boolean)
        .join('\n');

      const titleTarget = inputs.studentName || inputs.subjectAndTopic || 'Student Response';
      return {
        ok: true,
        value: {
          moduleId: rawModuleId,
          inputs,
          systemInstruction: buildModuleSystemInstruction(rawModuleId),
          userPrompt,
          suggestedTitle: `Evaluation: ${titleTarget}`,
          suggestedSubtitle: [inputs.subjectAndTopic, `Out of ${inputs.maxMarks} Marks`]
            .filter(Boolean)
            .join(' · '),
        },
      };
    }

    case 'academic_planner': {
      const availableTeachingDays = parseBoundedInt(obj.availableTeachingDays, 5, 365);
      const scopeCandidate = cleanString(obj.planScope, 64) as AcademicPlanScope;
      const planScope: AcademicPlanScope = ACADEMIC_PLAN_SCOPES.includes(scopeCandidate)
        ? scopeCandidate
        : 'Full Academic Year';

      const inputs: AcademicPlannerInputs = {
        academicYear: cleanString(obj.academicYear, MAX_SHORT_FIELD),
        classGrade: cleanString(obj.classGrade, MAX_SHORT_FIELD),
        subjects: cleanString(obj.subjects, MAX_MEDIUM_FIELD),
        syllabusTopics: cleanString(obj.syllabusTopics, MAX_LONG_FIELD),
        availableTeachingDays: availableTeachingDays ?? 120,
        planScope,
      };

      if (!inputs.academicYear) fieldErrors.academicYear = 'Enter the academic year (e.g., 2026-2027).';
      if (!inputs.subjects) fieldErrors.subjects = 'Enter one or more subjects.';
      if (!inputs.syllabusTopics) fieldErrors.syllabusTopics = 'Enter syllabus units or topics to schedule.';
      if (availableTeachingDays === null) {
        fieldErrors.availableTeachingDays = 'Enter available teaching days between 5 and 365.';
      }
      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: 'Please complete all required academic planner fields.',
          fieldErrors,
        };
      }

      const userPrompt = [
        'Create an organized, realistic academic teaching schedule with these exact parameters:',
        `- Academic Year: ${inputs.academicYear}`,
        inputs.classGrade ? `- Class / Grade: ${inputs.classGrade}` : '',
        `- Planning Scope: ${inputs.planScope}`,
        `- Subjects: ${inputs.subjects}`,
        `- Available Teaching Days: ${inputs.availableTeachingDays} days`,
        `- Syllabus Topics / Chapters to Cover:\n${inputs.syllabusTopics}`,
        `IMPORTANT: Allocate all listed topics plus revision/assessment days accurately within ${inputs.availableTeachingDays} total teaching days.`,
      ]
        .filter(Boolean)
        .join('\n');

      return {
        ok: true,
        value: {
          moduleId: rawModuleId,
          inputs,
          systemInstruction: buildModuleSystemInstruction(rawModuleId),
          userPrompt,
          suggestedTitle: `Academic Plan ${inputs.academicYear}${inputs.classGrade ? ` (${inputs.classGrade})` : ''}`,
          suggestedSubtitle: `${inputs.subjects.slice(0, 50)} · ${inputs.availableTeachingDays} Teaching Days`,
        },
      };
    }
  }
}

export function buildToolkitSuggestedMetadata(
  moduleId: TeacherToolkitModuleId,
  inputs: TeacherToolkitAnyInputs
): { title: string; subtitle: string } {
  const result = validateAndBuildToolkitPrompt(moduleId, inputs);
  if (result.ok) {
    return {
      title: result.value.suggestedTitle,
      subtitle: result.value.suggestedSubtitle,
    };
  }
  return {
    title: 'CHATOFF AI Teacher Toolkit Document',
    subtitle: 'Teacher Toolkit',
  };
}
