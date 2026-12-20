import {
  Atom,
  BookOpenCheck,
  Calculator,
  Cpu,
  Globe2,
  MessageSquarePlus,
  PenLine,
} from 'lucide-react';
import { normalizeSubjectId } from '../data/subjects';

export function ChatoffLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="11" className="fill-[#059669] dark:fill-[#10B981]" />
      <path
        d="M11 13.5C11 11.567 12.567 10 14.5 10H21.5C23.433 10 25 11.567 25 13.5V19.5C25 21.433 23.433 23 21.5 23H16.5L12.5 26V23C11.672 22.5 11 21.1 11 19.5V13.5Z"
        className="fill-white dark:fill-[#042F21]"
      />
      <path
        d="M15 15.25H21M15 18.25H18.75"
        className="stroke-[#059669] dark:stroke-[#10B981]"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SubjectIcon({
  subjectId,
  className = 'w-6 h-6',
}: {
  subjectId: string;
  className?: string;
}) {
  switch (normalizeSubjectId(subjectId)) {
    case 'start_new_chat':
      return <MessageSquarePlus className={className} strokeWidth={1.9} />;
    case 'mathematics':
      return <Calculator className={className} strokeWidth={1.9} />;
    case 'science':
      return <Atom className={className} strokeWidth={1.9} />;
    case 'english':
      return <BookOpenCheck className={className} strokeWidth={1.9} />;
    case 'general_knowledge':
      return <Globe2 className={className} strokeWidth={1.9} />;
    case 'article_blog_writing':
      return <PenLine className={className} strokeWidth={1.9} />;
    case 'computer_basics':
      return <Cpu className={className} strokeWidth={1.9} />;
  }
}
