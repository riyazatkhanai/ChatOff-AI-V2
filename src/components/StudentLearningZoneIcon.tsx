import {
  BookOpen,
  ClipboardCheck,
  FileText,
  History,
  Lightbulb,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { StudentAccentTone } from '../data/studentLearningZone';
import type { StudentLearningZoneModuleId } from '../types/chat';

export type StudentZoneIconKey = 'workspace' | StudentLearningZoneModuleId;

interface StudentLearningZoneIconProps {
  iconKey: StudentZoneIconKey;
  className?: string;
}

export function StudentLearningZoneIcon({
  iconKey,
  className = 'w-6 h-6',
}: StudentLearningZoneIconProps) {
  switch (iconKey) {
    case 'workspace':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'study_notes':
      return <FileText className={className} aria-hidden="true" />;
    case 'quiz_and_test':
      return <ClipboardCheck className={className} aria-hidden="true" />;
    case 'practice_zone':
      return <Target className={className} aria-hidden="true" />;
    case 'my_progress':
      return <TrendingUp className={className} aria-hidden="true" />;
    case 'ai_study_companion':
      return <Lightbulb className={className} aria-hidden="true" />;
    case 'my_learning_history':
      return <History className={className} aria-hidden="true" />;
  }
}

export interface StudentAccentClassSet {
  iconBox: string;
  text: string;
  border: string;
  hoverBorder: string;
  button: string;
  chipSelected: string;
  banner: string;
}

const CANONICAL_EMERALD_ACCENT: StudentAccentClassSet = {
  iconBox:
    'bg-[var(--color-primary-container)] text-[var(--color-primary)] border border-[var(--color-primary)]/20',
  text: 'text-[var(--color-primary)]',
  border: 'border-[var(--color-primary)]/35',
  hoverBorder: 'hover:border-[var(--color-primary)]',
  button:
    'bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)]',
  chipSelected:
    'bg-[var(--color-primary-container)] text-[var(--color-primary)] border-[var(--color-primary)]',
  banner:
    'bg-[var(--color-primary-container)]/70 border-[var(--color-primary)]/30',
};

/**
 * Restored canonical CHATOFF AI mint-green / emerald educational theme tokens
 * matching HomeScreen and Teacher Toolkit across Light and Dark modes.
 */
export const STUDENT_ACCENT_CLASSES: Record<StudentAccentTone, StudentAccentClassSet> = {
  blue: CANONICAL_EMERALD_ACCENT,
  emerald: CANONICAL_EMERALD_ACCENT,
  purple: CANONICAL_EMERALD_ACCENT,
  orange: CANONICAL_EMERALD_ACCENT,
};
