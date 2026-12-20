import { ChevronRight, WifiOff } from 'lucide-react';
import { motion } from 'motion/react';
import { EDUCATIONAL_SUBJECTS, START_NEW_CHAT_OPTION } from '../data/subjects';
import { STUDENT_LEARNING_ZONE_META } from '../data/studentLearningZone';
import { TEACHER_TOOLKIT_META } from '../data/teacherToolkit';
import { CHATOFF_BRAND, CHATOFF_ERROR_MESSAGES } from '../services/chatoffBranding';
import type { GeminiServiceStatus, SubjectDefinition } from '../types/chat';
import { SubjectIcon } from './BrandMark';
import { StudentLearningZoneIcon } from './StudentLearningZoneIcon';
import { TeacherToolkitIcon } from './TeacherToolkitIcon';

interface HomeScreenProps {
  serviceStatus: GeminiServiceStatus;
  isOnline: boolean;
  onSelectSubject: (subject: SubjectDefinition) => void;
  onOpenTeacherToolkit: () => void;
  onOpenStudentLearningZone?: () => void;
}

/**
 * Approved CHATOFF AI Home Screen matching Android HomeScreen.kt:
 * - Official tagline + emerald developer credit ("Developed by Riyazat Khan Shaukat Khan")
 * - Offline banner when offline
 * - Position 1: Welcoming full-width "Start New Chat" card
 * - Position 2: Full-width "Teacher Toolkit" workspace entry card
 * - Positions 3-8: 2-column grid below 600px (390px Android mobile fidelity) and 3-column grid at >= 600px
 */
export function HomeScreen({
  serviceStatus,
  isOnline,
  onSelectSubject,
  onOpenTeacherToolkit,
  onOpenStudentLearningZone,
}: HomeScreenProps) {
  const isOffline = !isOnline || serviceStatus.kind === 'offline';

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-safe-bottom-nav xl:pb-10">
      {/* Warm Educational Branding Header */}
      <div className="max-w-2xl">
        <h1 className="font-display text-[26px] sm:text-3xl font-bold tracking-tight text-[var(--color-text-primary)] text-balance leading-[1.2]">
          {CHATOFF_BRAND.tagline}
        </h1>
        <p className="mt-1.5 reading-body font-medium text-[var(--color-primary)]">
          {CHATOFF_BRAND.developerCredit}
        </p>
      </div>

      {/* Offline warning banner */}
      {isOffline && (
        <div className="mt-3.5 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/50 px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#FEF2F2] dark:bg-[#2A1417] text-[var(--color-error)] flex items-center justify-center shrink-0">
            <WifiOff className="w-4 h-4" />
          </div>
          <p className="reading-body-sm text-[var(--color-error)]">
            {CHATOFF_ERROR_MESSAGES.network_unavailable}
          </p>
        </div>
      )}

      {/* Position 1: Start New Chat card (top) + Six dedicated learning subject cards */}
      <section aria-label="Home Chat Options" className="mt-5 space-y-5">
        <motion.button
          type="button"
          onClick={() => onSelectSubject(START_NEW_CHAT_OPTION)}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.99 }}
          className="group w-full flex items-center justify-between gap-3.5 text-left rounded-[20px] bg-[var(--color-primary-container)]/85 border-[1.5px] border-[var(--color-primary)]/55 hover:border-[var(--color-primary)] px-4 py-[18px] shadow-[0_1px_4px_rgba(15,23,42,0.04)] dark:shadow-none transition-all duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-[14px] bg-[var(--color-primary)] text-[var(--color-on-primary)] flex items-center justify-center shrink-0">
              <SubjectIcon subjectId="start_new_chat" className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display reading-title font-bold text-[var(--color-text-primary)]">
                {START_NEW_CHAT_OPTION.name}
              </h2>
              <p className="mt-0.5 reading-body-sm text-[var(--color-text-secondary)] line-clamp-2">
                {START_NEW_CHAT_OPTION.shortSubtitle}
              </p>
            </div>
          </div>
          <ChevronRight className="w-[22px] h-[22px] text-[var(--color-primary)] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
        </motion.button>

        {/* Student Learning Zone Entry Card (immediately below Start New Chat and above Learning Subjects) */}
        <button
          type="button"
          data-testid="home-student-learning-zone-card"
          onClick={() => onOpenStudentLearningZone?.()}
          className="group w-full flex items-center justify-between gap-3.5 text-left rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 hover:border-[var(--color-primary)] hover:-translate-y-0.5 active:scale-[0.99] px-4 py-[18px] shadow-[0_1px_4px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_16px_rgba(5,150,105,0.08)] dark:shadow-none transition-[border-color,box-shadow,background-color,transform] duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-[14px] bg-[var(--color-primary-container)] text-[var(--color-primary)] border border-[var(--color-primary)]/20 flex items-center justify-center shrink-0 group-hover:bg-[var(--color-primary)] group-hover:text-[var(--color-on-primary)] transition-colors duration-150">
              <StudentLearningZoneIcon iconKey="workspace" className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display reading-title font-bold text-[var(--color-text-primary)]">
                {STUDENT_LEARNING_ZONE_META.title}
              </h2>
              <p className="mt-0.5 reading-body-sm text-[var(--color-text-secondary)]">
                {STUDENT_LEARNING_ZONE_META.homeSubtitle}
              </p>
              <p className="mt-1 text-xs font-medium text-[var(--color-primary)]">
                {STUDENT_LEARNING_ZONE_META.homeTagline}
              </p>
            </div>
          </div>
          <ChevronRight className="w-[22px] h-[22px] text-[var(--color-primary)] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
        </button>

        {/* Teacher Toolkit Entry Card (preserved above Learning Subjects) */}
        <button
          type="button"
          data-testid="home-teacher-toolkit-card"
          onClick={onOpenTeacherToolkit}
          className="group w-full flex items-center justify-between gap-3.5 text-left rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 hover:border-[var(--color-primary)] hover:-translate-y-0.5 active:scale-[0.99] px-4 py-[18px] shadow-[0_1px_4px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_16px_rgba(5,150,105,0.08)] dark:shadow-none transition-[border-color,box-shadow,background-color,transform] duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-[14px] bg-[var(--color-primary-container)] text-[var(--color-primary)] border border-[var(--color-primary)]/20 flex items-center justify-center shrink-0 group-hover:bg-[var(--color-primary)] group-hover:text-[var(--color-on-primary)] transition-colors duration-150">
              <TeacherToolkitIcon iconKey="toolkit" className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display reading-title font-bold text-[var(--color-text-primary)]">
                {TEACHER_TOOLKIT_META.title}
              </h2>
              <p className="mt-0.5 reading-body-sm text-[var(--color-text-secondary)]">
                {TEACHER_TOOLKIT_META.homeSubtitle}
              </p>
              <p className="mt-1 text-xs font-medium text-[var(--color-primary)]">
                {TEACHER_TOOLKIT_META.homeSupportingText}
              </p>
            </div>
          </div>
          <ChevronRight className="w-[22px] h-[22px] text-[var(--color-primary)] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
        </button>

        {/* Six Learning Subject Cards */}
        <div className="space-y-3">
          <h2 className="font-display text-sm font-semibold tracking-[0.01em] text-[var(--color-text-secondary)]">
            Learning Subjects
          </h2>

          <div className="grid grid-cols-2 min-[600px]:grid-cols-3 gap-3 min-[600px]:gap-3.5">
            {EDUCATIONAL_SUBJECTS.map((subject, idx) => (
              <motion.button
                key={subject.id}
                type="button"
                onClick={() => onSelectSubject(subject)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, delay: (idx + 1) * 0.025, ease: [0.16, 1, 0.3, 1] }}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex flex-col items-start text-left rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] hover:border-[var(--color-primary)]/60 p-4 min-h-[148px] shadow-[0_1px_4px_rgba(15,23,42,0.03)] hover:shadow-[0_6px_16px_rgba(5,150,105,0.08)] dark:shadow-none transition-all duration-150 cursor-pointer"
              >
                <div className="w-[46px] h-[46px] rounded-[14px] bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center group-hover:bg-[var(--color-primary)] group-hover:text-[var(--color-on-primary)] transition-colors duration-150">
                  <SubjectIcon subjectId={subject.id} className="w-6 h-6" />
                </div>

                <h3 className="mt-3.5 font-display reading-title font-semibold text-[var(--color-text-primary)] leading-[1.25] line-clamp-2">
                  {subject.name}
                </h3>
                <p className="mt-1 reading-body-sm text-[var(--color-text-secondary)] leading-[1.36] line-clamp-2">
                  {subject.shortSubtitle}
                </p>
              </motion.button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
