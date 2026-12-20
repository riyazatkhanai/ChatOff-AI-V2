import type { TeacherToolkitModuleId } from '../types/chat.ts';

export type TeacherToolkitIconKey =
  | 'book_open'
  | 'file_text'
  | 'clipboard_list'
  | 'presentation'
  | 'clipboard_check'
  | 'calendar_days';

export interface TeacherToolkitWorkspaceArea {
  title: string;
  detail: string;
}

export interface TeacherToolkitModuleDefinition {
  id: TeacherToolkitModuleId;
  title: string;
  description: string;
  iconKey: TeacherToolkitIconKey;
  categoryLabel: string;
  workspaceTitle: string;
  emptyStateHeadline: string;
  emptyStateDetail: string;
  workspaceSectionHeading: string;
  workspaceAreas: readonly TeacherToolkitWorkspaceArea[];
}

export const TEACHER_TOOLKIT_META = {
  title: 'Teacher Toolkit',
  homeSubtitle: 'Your AI-Powered Teaching Workspace',
  homeSupportingText: 'Plan · Create · Teach · Evaluate',
  dashboardSubtitle: 'Everything you need to plan, create and teach better.',
} as const;

export const TEACHER_TOOLKIT_MODULES: readonly TeacherToolkitModuleDefinition[] = [
  {
    id: 'lesson_plan_creator',
    title: 'Lesson Plan Creator',
    description:
      'Create structured lesson plans with learning objectives, teaching activities and assessment.',
    iconKey: 'book_open',
    categoryLabel: 'Instructional Planning',
    workspaceTitle: 'Lesson Plan Workspace',
    emptyStateHeadline: 'Ready to create a lesson plan',
    emptyStateDetail:
      'Enter the class, subject, topic, duration, and learning objectives on the left to generate an editable, export-ready lesson plan.',
    workspaceSectionHeading: 'Lesson Plan Structure',
    workspaceAreas: [
      {
        title: 'Lesson Profile & Objectives',
        detail: 'Class level, subject alignment, and measurable learning outcomes.',
      },
      {
        title: 'Classroom Flow & Activities',
        detail: 'Timed instructional stages, guided examples, and student engagement tasks.',
      },
      {
        title: 'Checks for Understanding & Wrap-Up',
        detail: 'Formative exit questions, recap points, and homework assignments.',
      },
    ],
  },
  {
    id: 'worksheet_generator',
    title: 'Worksheet Generator',
    description:
      'Create classroom worksheets, homework, exercises and practice activities.',
    iconKey: 'file_text',
    categoryLabel: 'Practice & Homework Design',
    workspaceTitle: 'Worksheet Builder Workspace',
    emptyStateHeadline: 'Ready to generate a worksheet',
    emptyStateDetail:
      'Choose the class, subject, topic, difficulty, and question count to generate a printable worksheet with optional answer key.',
    workspaceSectionHeading: 'Worksheet Components',
    workspaceAreas: [
      {
        title: 'Topic & Difficulty Scope',
        detail: 'Chapter focus, grade-appropriate phrasing, and tiered difficulty levels.',
      },
      {
        title: 'Exercise & Practice Sets',
        detail: 'Fill-in-the-blanks, worked exercises, and skill-building classroom prompts.',
      },
      {
        title: 'Answer Key & Print Layout',
        detail: 'Teacher reference solutions formatted cleanly for classroom distribution.',
      },
    ],
  },
  {
    id: 'question_paper_generator',
    title: 'Question Paper Generator',
    description:
      'Prepare structured question papers with different question types and marking schemes.',
    iconKey: 'clipboard_list',
    categoryLabel: 'Examination Design',
    workspaceTitle: 'Question Paper Workspace',
    emptyStateHeadline: 'Ready to prepare a question paper',
    emptyStateDetail:
      'Specify class, subject, chapters, marks, duration, and question types to generate a balanced exam paper and marking scheme.',
    workspaceSectionHeading: 'Question Paper Structure',
    workspaceAreas: [
      {
        title: 'Exam Blueprint & Weightage',
        detail: 'Total marks, time duration, chapter coverage, and difficulty balance.',
      },
      {
        title: 'Section-Wise Question Mix',
        detail: 'Objective MCQs, short-answer items, and structured long-form questions.',
      },
      {
        title: 'Marking Scheme & Model Answers',
        detail: 'Step-wise mark allocation and expected key points for fair evaluation.',
      },
    ],
  },
  {
    id: 'teaching_assistant',
    title: 'Teaching Assistant',
    description:
      'Explain difficult concepts with simple examples, diagrams and classroom activities.',
    iconKey: 'presentation',
    categoryLabel: 'Classroom Explanation Support',
    workspaceTitle: 'Classroom Teaching Workspace',
    emptyStateHeadline: 'Ready to support your lesson',
    emptyStateDetail:
      'Enter a difficult concept or classroom challenge to receive clear explanations, teaching strategies, analogies, and activities.',
    workspaceSectionHeading: 'Teaching Support Areas',
    workspaceAreas: [
      {
        title: 'Step-by-Step Concept Breakdowns',
        detail: 'Clear progressions that unpack challenging ideas for mixed-ability classes.',
      },
      {
        title: 'Examples & Visual Analogies',
        detail: 'Relatable everyday scenarios and board-ready diagram ideas.',
      },
      {
        title: 'Classroom Discussion Prompts',
        detail: 'Quick questions and hands-on mini-activities to keep students engaged.',
      },
    ],
  },
  {
    id: 'assessment_evaluation',
    title: 'Assessment & Evaluation',
    description:
      'Evaluate answers, prepare marking schemes and generate constructive feedback.',
    iconKey: 'clipboard_check',
    categoryLabel: 'Grading & Feedback Workspace',
    workspaceTitle: 'Assessment & Evaluation Workspace',
    emptyStateHeadline: 'Ready to evaluate a student answer',
    emptyStateDetail:
      'Enter your answer key or rubric alongside the student response to get transparent marks, corrections, and constructive feedback.',
    workspaceSectionHeading: 'Evaluation Workflow',
    workspaceAreas: [
      {
        title: 'Grading Rubrics & Criteria',
        detail: 'Clear scoring bands and skill indicators for objective assessment.',
      },
      {
        title: 'Answer Evaluation Guidance',
        detail: 'Consistent partial-credit benchmarks and common misconception checks.',
      },
      {
        title: 'Constructive Student Feedback',
        detail: 'Actionable strengths and targeted improvement notes for learners.',
      },
    ],
  },
  {
    id: 'academic_planner',
    title: 'Academic Planner',
    description:
      'Organize teaching schedules, academic calendars and syllabus progress.',
    iconKey: 'calendar_days',
    categoryLabel: 'Curriculum & Schedule Organization',
    workspaceTitle: 'Academic Planning Workspace',
    emptyStateHeadline: 'Ready to build an academic schedule',
    emptyStateDetail:
      'Provide the academic year, subjects, syllabus topics, and available teaching days to create an editable pacing schedule.',
    workspaceSectionHeading: 'Planning Scope',
    workspaceAreas: [
      {
        title: 'Weekly & Term Teaching Schedule',
        detail: 'Period-by-period pacing across subjects, labs, and classroom sessions.',
      },
      {
        title: 'Syllabus Pacing Milestones',
        detail: 'Unit completion targets and chapter progress checkpoints across the term.',
      },
      {
        title: 'Revision & Assessment Calendar',
        detail: 'Planned review windows, quizzes, and exam preparation schedules.',
      },
    ],
  },
] as const;

export const TEACHER_TOOLKIT_MODULE_IDS: readonly TeacherToolkitModuleId[] =
  TEACHER_TOOLKIT_MODULES.map((m) => m.id);

export function isTeacherToolkitModuleId(value: string): value is TeacherToolkitModuleId {
  return (TEACHER_TOOLKIT_MODULE_IDS as readonly string[]).includes(value);
}

export function getTeacherToolkitModuleById(
  id: TeacherToolkitModuleId
): TeacherToolkitModuleDefinition {
  return (
    TEACHER_TOOLKIT_MODULES.find((moduleItem) => moduleItem.id === id) ??
    TEACHER_TOOLKIT_MODULES[0]
  );
}
