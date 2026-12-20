import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Presentation,
} from 'lucide-react';
import type { TeacherToolkitIconKey } from '../data/teacherToolkit';

interface TeacherToolkitIconProps {
  iconKey: TeacherToolkitIconKey | 'toolkit';
  className?: string;
}

export function TeacherToolkitIcon({
  iconKey,
  className = 'w-6 h-6',
}: TeacherToolkitIconProps) {
  switch (iconKey) {
    case 'toolkit':
      return <GraduationCap className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'book_open':
      return <BookOpen className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'file_text':
      return <FileText className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'clipboard_list':
      return <ClipboardList className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'presentation':
      return <Presentation className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'clipboard_check':
      return <ClipboardCheck className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'calendar_days':
      return <CalendarDays className={className} strokeWidth={1.9} aria-hidden="true" />;
  }
}
