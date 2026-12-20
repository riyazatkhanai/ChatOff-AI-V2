import type { TeacherToolkitModuleId } from '../types/chat';
import {
  ACADEMIC_PLAN_SCOPES,
  QUESTION_PAPER_TYPE_OPTIONS,
  TEACHING_SUPPORT_FOCUSES,
  WORKSHEET_DIFFICULTIES,
} from '../services/teacherToolkitPrompts';
import {
  TeacherToolkitWorkspace,
  type ToolkitFormRenderProps,
} from './TeacherToolkitWorkspace';

export interface TeacherToolkitModuleEntryProps {
  onBackToToolkit: () => void;
  isOnline?: boolean;
}

const INPUT_BASE =
  'w-full h-11 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/75 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/35 disabled:opacity-60';

const TEXTAREA_BASE =
  'w-full rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/75 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/35 disabled:opacity-60 resize-y';

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs font-medium text-[var(--color-error)]">{message}</p>;
}

// ============================================================================
// 1. Lesson Plan Creator
// ============================================================================

function LessonPlanForm({
  inputs,
  onChange,
  fieldErrors,
  disabled,
}: ToolkitFormRenderProps<'lesson_plan_creator'>) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Class / Grade *
          </span>
          <input
            type="text"
            value={inputs.classGrade}
            onChange={(e) => onChange({ ...inputs, classGrade: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Grade 8"
            data-testid="lp-class-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.classGrade} />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Subject *
          </span>
          <input
            type="text"
            value={inputs.subject}
            onChange={(e) => onChange({ ...inputs, subject: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Science"
            data-testid="lp-subject-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.subject} />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Topic *
          </span>
          <input
            type="text"
            value={inputs.topic}
            onChange={(e) => onChange({ ...inputs, topic: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Photosynthesis & Leaf Structure"
            data-testid="lp-topic-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.topic} />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Duration *
          </span>
          <input
            type="text"
            value={inputs.duration}
            onChange={(e) => onChange({ ...inputs, duration: e.target.value })}
            disabled={disabled}
            placeholder="45 minutes"
            data-testid="lp-duration-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.duration} />
        </label>
      </div>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Learning Objectives *
        </span>
        <textarea
          rows={3}
          value={inputs.learningObjectives}
          onChange={(e) => onChange({ ...inputs, learningObjectives: e.target.value })}
          disabled={disabled}
          placeholder="What should students know or be able to do by the end of this lesson?"
          data-testid="lp-objectives-input"
          className={TEXTAREA_BASE}
        />
        <FieldError message={fieldErrors.learningObjectives} />
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Classroom Context / Special Notes (optional)
        </span>
        <textarea
          rows={2}
          value={inputs.additionalNotes}
          onChange={(e) => onChange({ ...inputs, additionalNotes: e.target.value })}
          disabled={disabled}
          placeholder="e.g., Include a quick group experiment using simple materials"
          className={TEXTAREA_BASE}
        />
      </label>
    </div>
  );
}

export function LessonPlanCreatorScreen({
  onBackToToolkit,
  isOnline = true,
}: TeacherToolkitModuleEntryProps) {
  return (
    <TeacherToolkitWorkspace
      moduleId="lesson_plan_creator"
      actionLabel="Generate Lesson Plan"
      savedItemLabel="Lesson Plan"
      isOnline={isOnline}
      onBackToToolkit={onBackToToolkit}
      renderForm={(props) => <LessonPlanForm {...props} />}
    />
  );
}

// ============================================================================
// 2. Worksheet Generator
// ============================================================================

function WorksheetForm({
  inputs,
  onChange,
  fieldErrors,
  disabled,
}: ToolkitFormRenderProps<'worksheet_generator'>) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Class / Grade *
          </span>
          <input
            type="text"
            value={inputs.classGrade}
            onChange={(e) => onChange({ ...inputs, classGrade: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Grade 6"
            data-testid="ws-class-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.classGrade} />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Subject *
          </span>
          <input
            type="text"
            value={inputs.subject}
            onChange={(e) => onChange({ ...inputs, subject: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Mathematics"
            data-testid="ws-subject-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.subject} />
        </label>
      </div>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Topic *
        </span>
        <input
          type="text"
          value={inputs.topic}
          onChange={(e) => onChange({ ...inputs, topic: e.target.value })}
          disabled={disabled}
          placeholder="e.g., Fractions & Mixed Numbers"
          data-testid="ws-topic-input"
          className={INPUT_BASE}
        />
        <FieldError message={fieldErrors.topic} />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Difficulty *
          </span>
          <select
            value={inputs.difficulty}
            onChange={(e) =>
              onChange({
                ...inputs,
                difficulty: e.target.value as typeof inputs.difficulty,
              })
            }
            disabled={disabled}
            data-testid="ws-difficulty-select"
            className={INPUT_BASE}
          >
            {WORKSHEET_DIFFICULTIES.map((diff) => (
              <option key={diff} value={diff}>
                {diff}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Question Count (1–40) *
          </span>
          <input
            type="number"
            min={1}
            max={40}
            value={inputs.questionCount}
            onChange={(e) =>
              onChange({ ...inputs, questionCount: Number(e.target.value) || 0 })
            }
            disabled={disabled}
            data-testid="ws-count-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.questionCount} />
        </label>
      </div>

      <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={inputs.includeAnswerKey}
          onChange={(e) => onChange({ ...inputs, includeAnswerKey: e.target.checked })}
          disabled={disabled}
          className="w-4 h-4 rounded accent-[var(--color-primary)]"
        />
        <span className="text-xs font-semibold text-[var(--color-text-primary)]">
          Include Teacher Answer Key at the end
        </span>
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Additional Instructions (optional)
        </span>
        <textarea
          rows={2}
          value={inputs.additionalNotes}
          onChange={(e) => onChange({ ...inputs, additionalNotes: e.target.value })}
          disabled={disabled}
          placeholder="e.g., Include 2 real-life word problems at the end"
          className={TEXTAREA_BASE}
        />
      </label>
    </div>
  );
}

export function WorksheetGeneratorScreen({
  onBackToToolkit,
  isOnline = true,
}: TeacherToolkitModuleEntryProps) {
  return (
    <TeacherToolkitWorkspace
      moduleId="worksheet_generator"
      actionLabel="Generate Worksheet"
      savedItemLabel="Worksheet"
      isOnline={isOnline}
      onBackToToolkit={onBackToToolkit}
      renderForm={(props) => <WorksheetForm {...props} />}
    />
  );
}

// ============================================================================
// 3. Question Paper Generator
// ============================================================================

function QuestionPaperForm({
  inputs,
  onChange,
  fieldErrors,
  disabled,
}: ToolkitFormRenderProps<'question_paper_generator'>) {
  const toggleQuestionType = (type: (typeof QUESTION_PAPER_TYPE_OPTIONS)[number]) => {
    const exists = inputs.questionTypes.includes(type);
    const nextTypes = exists
      ? inputs.questionTypes.filter((t) => t !== type)
      : [...inputs.questionTypes, type];
    onChange({ ...inputs, questionTypes: nextTypes });
  };

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Class / Grade *
          </span>
          <input
            type="text"
            value={inputs.classGrade}
            onChange={(e) => onChange({ ...inputs, classGrade: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Class 10"
            data-testid="qp-class-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.classGrade} />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Subject *
          </span>
          <input
            type="text"
            value={inputs.subject}
            onChange={(e) => onChange({ ...inputs, subject: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Physics"
            data-testid="qp-subject-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.subject} />
        </label>
      </div>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Chapters / Syllabus Units *
        </span>
        <textarea
          rows={2}
          value={inputs.chapters}
          onChange={(e) => onChange({ ...inputs, chapters: e.target.value })}
          disabled={disabled}
          placeholder="e.g., Chapter 1: Electricity, Chapter 2: Magnetic Effects of Current"
          data-testid="qp-chapters-input"
          className={TEXTAREA_BASE}
        />
        <FieldError message={fieldErrors.chapters} />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Total Marks (5–200) *
          </span>
          <input
            type="number"
            min={5}
            max={200}
            value={inputs.totalMarks}
            onChange={(e) =>
              onChange({ ...inputs, totalMarks: Number(e.target.value) || 0 })
            }
            disabled={disabled}
            data-testid="qp-marks-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.totalMarks} />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Exam Duration *
          </span>
          <input
            type="text"
            value={inputs.duration}
            onChange={(e) => onChange({ ...inputs, duration: e.target.value })}
            disabled={disabled}
            placeholder="e.g., 2 hours"
            data-testid="qp-duration-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.duration} />
        </label>
      </div>

      <div>
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-2">
          Question Types *
        </span>
        <div className="flex flex-wrap gap-2">
          {QUESTION_PAPER_TYPE_OPTIONS.map((qType) => {
            const selected = inputs.questionTypes.includes(qType);
            return (
              <button
                key={qType}
                type="button"
                onClick={() => toggleQuestionType(qType)}
                disabled={disabled}
                aria-pressed={selected}
                data-testid={`qp-type-${qType.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)] text-[var(--color-primary)]'
                    : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)]'
                }`}
              >
                {qType}
              </button>
            );
          })}
        </div>
        <FieldError message={fieldErrors.questionTypes} />
      </div>

      <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={inputs.includeMarkingScheme}
          onChange={(e) => onChange({ ...inputs, includeMarkingScheme: e.target.checked })}
          disabled={disabled}
          className="w-4 h-4 rounded accent-[var(--color-primary)]"
        />
        <span className="text-xs font-semibold text-[var(--color-text-primary)]">
          Include Marking Scheme &amp; Model Answers
        </span>
      </label>
    </div>
  );
}

export function QuestionPaperGeneratorScreen({
  onBackToToolkit,
  isOnline = true,
}: TeacherToolkitModuleEntryProps) {
  return (
    <TeacherToolkitWorkspace
      moduleId="question_paper_generator"
      actionLabel="Generate Question Paper"
      savedItemLabel="Question Paper"
      isOnline={isOnline}
      onBackToToolkit={onBackToToolkit}
      renderForm={(props) => <QuestionPaperForm {...props} />}
    />
  );
}

// ============================================================================
// 4. Teaching Assistant
// ============================================================================

function TeachingAssistantForm({
  inputs,
  onChange,
  fieldErrors,
  disabled,
}: ToolkitFormRenderProps<'teaching_assistant'>) {
  return (
    <div className="space-y-3.5">
      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Teaching Topic or Classroom Problem *
        </span>
        <textarea
          rows={4}
          value={inputs.topicOrProblem}
          onChange={(e) => onChange({ ...inputs, topicOrProblem: e.target.value })}
          disabled={disabled}
          placeholder="e.g., Grade 7 students keep confusing negative number subtraction with addition. How can I explain it visually and engage the class?"
          data-testid="ta-topic-input"
          className={TEXTAREA_BASE}
        />
        <FieldError message={fieldErrors.topicOrProblem} />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Class / Grade (optional)
          </span>
          <input
            type="text"
            value={inputs.classGrade}
            onChange={(e) => onChange({ ...inputs, classGrade: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Grade 7"
            data-testid="ta-class-input"
            className={INPUT_BASE}
          />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Subject (optional)
          </span>
          <input
            type="text"
            value={inputs.subject}
            onChange={(e) => onChange({ ...inputs, subject: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Mathematics"
            data-testid="ta-subject-input"
            className={INPUT_BASE}
          />
        </label>
      </div>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Support Focus
        </span>
        <select
          value={inputs.supportFocus}
          onChange={(e) =>
            onChange({
              ...inputs,
              supportFocus: e.target.value as typeof inputs.supportFocus,
            })
          }
          disabled={disabled}
          data-testid="ta-focus-select"
          className={INPUT_BASE}
        >
          {TEACHING_SUPPORT_FOCUSES.map((focus) => (
            <option key={focus} value={focus}>
              {focus}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function TeachingAssistantScreen({
  onBackToToolkit,
  isOnline = true,
}: TeacherToolkitModuleEntryProps) {
  return (
    <TeacherToolkitWorkspace
      moduleId="teaching_assistant"
      actionLabel="Get Teaching Support"
      savedItemLabel="Teaching Guide"
      isOnline={isOnline}
      onBackToToolkit={onBackToToolkit}
      renderForm={(props) => <TeachingAssistantForm {...props} />}
    />
  );
}

// ============================================================================
// 5. Assessment & Evaluation
// ============================================================================

function AssessmentEvaluationForm({
  inputs,
  onChange,
  fieldErrors,
  disabled,
}: ToolkitFormRenderProps<'assessment_evaluation'>) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Subject / Question Context
          </span>
          <input
            type="text"
            value={inputs.subjectAndTopic}
            onChange={(e) => onChange({ ...inputs, subjectAndTopic: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Biology - Osmosis"
            data-testid="ae-subject-input"
            className={INPUT_BASE}
          />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Maximum Marks (1–200) *
          </span>
          <input
            type="number"
            min={1}
            max={200}
            value={inputs.maxMarks}
            onChange={(e) =>
              onChange({ ...inputs, maxMarks: Number(e.target.value) || 0 })
            }
            disabled={disabled}
            data-testid="ae-marks-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.maxMarks} />
        </label>
      </div>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Student Name / ID (optional)
        </span>
        <input
          type="text"
          value={inputs.studentName}
          onChange={(e) => onChange({ ...inputs, studentName: e.target.value })}
          disabled={disabled}
          placeholder="e.g., Amina K. (Roll #14)"
          data-testid="ae-student-input"
          className={INPUT_BASE}
        />
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Answer Key or Marking Criteria *
        </span>
        <textarea
          rows={4}
          value={inputs.answerKeyOrCriteria}
          onChange={(e) => onChange({ ...inputs, answerKeyOrCriteria: e.target.value })}
          disabled={disabled}
          placeholder="Paste the expected answer, key points, or rubric mark breakdown..."
          data-testid="ae-criteria-input"
          className={TEXTAREA_BASE}
        />
        <FieldError message={fieldErrors.answerKeyOrCriteria} />
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Student Answer *
        </span>
        <textarea
          rows={4}
          value={inputs.studentAnswer}
          onChange={(e) => onChange({ ...inputs, studentAnswer: e.target.value })}
          disabled={disabled}
          placeholder="Paste or type the student's response to evaluate..."
          data-testid="ae-answer-input"
          className={TEXTAREA_BASE}
        />
        <FieldError message={fieldErrors.studentAnswer} />
      </label>
    </div>
  );
}

export function AssessmentEvaluationScreen({
  onBackToToolkit,
  isOnline = true,
}: TeacherToolkitModuleEntryProps) {
  return (
    <TeacherToolkitWorkspace
      moduleId="assessment_evaluation"
      actionLabel="Evaluate Student Answer"
      savedItemLabel="Evaluation"
      isOnline={isOnline}
      onBackToToolkit={onBackToToolkit}
      renderForm={(props) => <AssessmentEvaluationForm {...props} />}
    />
  );
}

// ============================================================================
// 6. Academic Planner
// ============================================================================

function AcademicPlannerForm({
  inputs,
  onChange,
  fieldErrors,
  disabled,
}: ToolkitFormRenderProps<'academic_planner'>) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Academic Year *
          </span>
          <input
            type="text"
            value={inputs.academicYear}
            onChange={(e) => onChange({ ...inputs, academicYear: e.target.value })}
            disabled={disabled}
            placeholder="e.g., 2026-2027"
            data-testid="ap-year-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.academicYear} />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Available Teaching Days *
          </span>
          <input
            type="number"
            min={5}
            max={365}
            value={inputs.availableTeachingDays}
            onChange={(e) =>
              onChange({ ...inputs, availableTeachingDays: Number(e.target.value) || 0 })
            }
            disabled={disabled}
            data-testid="ap-days-input"
            className={INPUT_BASE}
          />
          <FieldError message={fieldErrors.availableTeachingDays} />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Class / Grade (optional)
          </span>
          <input
            type="text"
            value={inputs.classGrade}
            onChange={(e) => onChange({ ...inputs, classGrade: e.target.value })}
            disabled={disabled}
            placeholder="e.g., Grade 9"
            data-testid="ap-class-input"
            className={INPUT_BASE}
          />
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
            Schedule Scope
          </span>
          <select
            value={inputs.planScope}
            onChange={(e) =>
              onChange({
                ...inputs,
                planScope: e.target.value as typeof inputs.planScope,
              })
            }
            disabled={disabled}
            data-testid="ap-scope-select"
            className={INPUT_BASE}
          >
            {ACADEMIC_PLAN_SCOPES.map((scope) => (
              <option key={scope} value={scope}>
                {scope}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Subjects *
        </span>
        <input
          type="text"
          value={inputs.subjects}
          onChange={(e) => onChange({ ...inputs, subjects: e.target.value })}
          disabled={disabled}
          placeholder="e.g., Mathematics, General Science"
          data-testid="ap-subjects-input"
          className={INPUT_BASE}
        />
        <FieldError message={fieldErrors.subjects} />
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
          Syllabus Topics / Chapters *
        </span>
        <textarea
          rows={4}
          value={inputs.syllabusTopics}
          onChange={(e) => onChange({ ...inputs, syllabusTopics: e.target.value })}
          disabled={disabled}
          placeholder="List units or chapters separated by commas or new lines (e.g., Linear Equations, Triangles, Force & Motion, Atomic Structure)"
          data-testid="ap-topics-input"
          className={TEXTAREA_BASE}
        />
        <FieldError message={fieldErrors.syllabusTopics} />
      </label>
    </div>
  );
}

export function AcademicPlannerScreen({
  onBackToToolkit,
  isOnline = true,
}: TeacherToolkitModuleEntryProps) {
  return (
    <TeacherToolkitWorkspace
      moduleId="academic_planner"
      actionLabel="Create Academic Schedule"
      savedItemLabel="Academic Plan"
      isOnline={isOnline}
      onBackToToolkit={onBackToToolkit}
      renderForm={(props) => <AcademicPlannerForm {...props} />}
    />
  );
}

// ============================================================================
// Route Switcher
// ============================================================================

interface TeacherToolkitModuleScreenProps {
  moduleId: TeacherToolkitModuleId;
  isOnline?: boolean;
  onBackToToolkit: () => void;
}

export function TeacherToolkitModuleScreen({
  moduleId,
  isOnline = true,
  onBackToToolkit,
}: TeacherToolkitModuleScreenProps) {
  switch (moduleId) {
    case 'lesson_plan_creator':
      return <LessonPlanCreatorScreen isOnline={isOnline} onBackToToolkit={onBackToToolkit} />;
    case 'worksheet_generator':
      return <WorksheetGeneratorScreen isOnline={isOnline} onBackToToolkit={onBackToToolkit} />;
    case 'question_paper_generator':
      return (
        <QuestionPaperGeneratorScreen isOnline={isOnline} onBackToToolkit={onBackToToolkit} />
      );
    case 'teaching_assistant':
      return <TeachingAssistantScreen isOnline={isOnline} onBackToToolkit={onBackToToolkit} />;
    case 'assessment_evaluation':
      return <AssessmentEvaluationScreen isOnline={isOnline} onBackToToolkit={onBackToToolkit} />;
    case 'academic_planner':
      return <AcademicPlannerScreen isOnline={isOnline} onBackToToolkit={onBackToToolkit} />;
  }
}
