export type SubjectId =
  | 'start_new_chat'
  | 'mathematics'
  | 'science'
  | 'english'
  | 'general_knowledge'
  | 'article_blog_writing'
  | 'computer_basics';

export type MessageRole = 'user' | 'assistant';

export type MessageStatus = 'complete' | 'streaming' | 'interrupted' | 'error';

export type ThemeMode = 'system' | 'light' | 'dark';

export type TextScale = 'small' | 'standard' | 'large';

export type MainTab = 'home' | 'history';

export type AttachmentType = 'image' | 'pdf' | 'docx';

export type AttachmentProcessingStatus = 'pending' | 'processing' | 'ready' | 'failed';

export type ProjectIconKey =
  | 'folder'
  | 'book'
  | 'math'
  | 'science'
  | 'language'
  | 'computer'
  | 'idea'
  | 'star';

export type ProjectColorKey =
  | 'emerald'
  | 'ocean'
  | 'indigo'
  | 'amber'
  | 'rose'
  | 'slate';

export interface ProjectIconOption {
  key: ProjectIconKey;
  label: string;
}

export interface ProjectColorOption {
  key: ProjectColorKey;
  label: string;
  hex: string;
}

export const PROJECT_ICON_OPTIONS: readonly ProjectIconOption[] = [
  { key: 'folder', label: 'Folder' },
  { key: 'book', label: 'Book' },
  { key: 'math', label: 'Math' },
  { key: 'science', label: 'Science' },
  { key: 'language', label: 'Language' },
  { key: 'computer', label: 'Tech' },
  { key: 'idea', label: 'Ideas' },
  { key: 'star', label: 'Star' },
] as const;

export const PROJECT_COLOR_OPTIONS: readonly ProjectColorOption[] = [
  { key: 'emerald', label: 'Emerald', hex: '#059669' },
  { key: 'ocean', label: 'Ocean', hex: '#0284C7' },
  { key: 'indigo', label: 'Indigo', hex: '#4F46E5' },
  { key: 'amber', label: 'Amber', hex: '#D97706' },
  { key: 'rose', label: 'Rose', hex: '#E11D48' },
  { key: 'slate', label: 'Slate', hex: '#475569' },
] as const;

export function normalizeProjectIconKey(key?: string | null): ProjectIconKey {
  const lower = key?.trim().toLowerCase();
  const found = PROJECT_ICON_OPTIONS.find((opt) => opt.key === lower);
  return found ? found.key : 'folder';
}

export function normalizeProjectColorKey(key?: string | null): ProjectColorKey {
  const lower = key?.trim().toLowerCase();
  const found = PROJECT_COLOR_OPTIONS.find((opt) => opt.key === lower);
  return found ? found.key : 'emerald';
}

export function getProjectAccentHex(colorKey?: string | null): string {
  const normalized = normalizeProjectColorKey(colorKey);
  return PROJECT_COLOR_OPTIONS.find((opt) => opt.key === normalized)?.hex ?? '#059669';
}

export interface Project {
  id: string;
  name: string;
  description: string;
  instructions: string;
  iconKey: ProjectIconKey;
  colorKey: ProjectColorKey;
  createdAt: number;
  updatedAt: number;
  conversationCount: number;
  fileCount: number;
}

export interface ProjectInput {
  name: string;
  description: string;
  instructions: string;
  iconKey: ProjectIconKey;
  colorKey: ProjectColorKey;
}

export interface RenderedAttachmentPage {
  pageNumber: number;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  blob: Blob;
  width?: number;
  height?: number;
  label?: string;
}

export interface ChatAttachment {
  id: string;
  conversationId: string | null;
  messageId: string | null;
  projectId: string | null;
  fileName: string;
  mimeType: string;
  type: AttachmentType;
  fileSizeBytes: number;
  extractedText: string;
  pageCount: number;
  isScannedOrVisual: boolean;
  processingStatus: AttachmentProcessingStatus;
  errorMessage?: string | null;
  createdAt: number;
  blob?: Blob | null;
  width?: number;
  height?: number;
  scannedPageNumbers?: number[];
  failedPageNumbers?: number[];
  unrenderedScannedPageNumbers?: number[];
  extractionSummaryNote?: string | null;
  renderedPageImages?: RenderedAttachmentPage[];
  tablesCount?: number;
}

export interface DocumentChunk {
  id: string;
  attachmentId: string;
  projectId: string | null;
  pageNumber: number;
  sectionTitle: string;
  content: string;
  tokenEstimate: number;
}

export type TeacherToolkitModuleId =
  | 'lesson_plan_creator'
  | 'worksheet_generator'
  | 'question_paper_generator'
  | 'teaching_assistant'
  | 'assessment_evaluation'
  | 'academic_planner';

export interface LessonPlanInputs {
  classGrade: string;
  subject: string;
  topic: string;
  duration: string;
  learningObjectives: string;
  additionalNotes: string;
}

export type WorksheetDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Mixed';

export interface WorksheetInputs {
  classGrade: string;
  subject: string;
  topic: string;
  difficulty: WorksheetDifficulty;
  questionCount: number;
  includeAnswerKey: boolean;
  additionalNotes: string;
}

export type QuestionPaperTypeOption =
  | 'MCQs'
  | 'Fill in the Blanks'
  | 'Short Answer'
  | 'Long Answer'
  | 'Case / Application';

export interface QuestionPaperInputs {
  classGrade: string;
  subject: string;
  chapters: string;
  totalMarks: number;
  duration: string;
  questionTypes: QuestionPaperTypeOption[];
  includeMarkingScheme: boolean;
}

export type TeachingSupportFocus =
  | 'Complete Teaching Guide'
  | 'Concept Explanation'
  | 'Teaching Strategies'
  | 'Examples & Analogies'
  | 'Classroom Activities';

export interface TeachingAssistantInputs {
  topicOrProblem: string;
  classGrade: string;
  subject: string;
  supportFocus: TeachingSupportFocus;
}

export interface AssessmentEvaluationInputs {
  subjectAndTopic: string;
  studentName: string;
  maxMarks: number;
  answerKeyOrCriteria: string;
  studentAnswer: string;
}

export type AcademicPlanScope =
  | 'Full Academic Year'
  | 'Term 1'
  | 'Term 2'
  | 'Monthly Breakdown';

export interface AcademicPlannerInputs {
  academicYear: string;
  classGrade: string;
  subjects: string;
  syllabusTopics: string;
  availableTeachingDays: number;
  planScope: AcademicPlanScope;
}

export interface TeacherToolkitInputsMap {
  lesson_plan_creator: LessonPlanInputs;
  worksheet_generator: WorksheetInputs;
  question_paper_generator: QuestionPaperInputs;
  teaching_assistant: TeachingAssistantInputs;
  assessment_evaluation: AssessmentEvaluationInputs;
  academic_planner: AcademicPlannerInputs;
}

export type TeacherToolkitAnyInputs = TeacherToolkitInputsMap[TeacherToolkitModuleId];

export interface TeacherToolkitSavedItem<
  TModule extends TeacherToolkitModuleId = TeacherToolkitModuleId,
> {
  id: string;
  moduleId: TModule;
  title: string;
  subtitle: string;
  inputs: TeacherToolkitInputsMap[TModule];
  content: string;
  createdAt: number;
  updatedAt: number;
}

export type StudentLearningZoneModuleId =
  | 'study_notes'
  | 'quiz_and_test'
  | 'practice_zone'
  | 'my_progress'
  | 'ai_study_companion'
  | 'my_learning_history';

export type AppScreen =
  | { type: 'tab'; tab: MainTab }
  | { type: 'project'; projectId: string }
  | { type: 'chat'; conversationId: string }
  | { type: 'settings' }
  | { type: 'teacher_toolkit' }
  | { type: 'teacher_toolkit_module'; moduleId: TeacherToolkitModuleId }
  | { type: 'student_learning_zone' }
  | { type: 'student_learning_zone_module'; moduleId: StudentLearningZoneModuleId };

export interface SubjectDefinition {
  id: SubjectId;
  name: string;
  headerTitle: string;
  composerPlaceholder: string;
  shortSubtitle: string;
  welcomeMessage: string;
  exampleQuestion: string;
  systemPrompt: string;
  isGeneralAssistant?: boolean;
}

export interface Conversation {
  id: string;
  subjectId: SubjectId;
  title: string;
  createdAt: number;
  updatedAt: number;
  lastMessagePreview: string;
  projectId: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  timestamp: number;
  status: MessageStatus;
  attachments?: ChatAttachment[];
}

export type GeminiServiceStatus =
  | { kind: 'checking' }
  | { kind: 'online'; model: string; provider: string; rateLimitPerMinute: number }
  | { kind: 'offline' }
  | { kind: 'error'; message: string; model?: string };

export interface UserSettings {
  theme: ThemeMode;
  textScale: TextScale;
}
