import { ArrowLeft, ChevronRight, Settings } from 'lucide-react';
import {
  ADDITIONAL_STUDENT_MODULES,
  PRIMARY_STUDENT_MODULES,
  STUDENT_LEARNING_ZONE_META,
} from '../data/studentLearningZone';
import type { StudentLearningZoneModuleId } from '../types/chat';
import { STUDENT_ACCENT_CLASSES, StudentLearningZoneIcon } from './StudentLearningZoneIcon';

interface StudentLearningZoneDashboardProps {
  onBackToHome: () => void;
  onOpenSettings: () => void;
  onSelectModule: (moduleId: StudentLearningZoneModuleId) => void;
}

export function StudentLearningZoneDashboard({
  onBackToHome,
  onOpenSettings,
  onSelectModule,
}: StudentLearningZoneDashboardProps) {
  const primaryAccent = STUDENT_ACCENT_CLASSES.emerald;

  return (
    <div
      data-testid="student-learning-zone-dashboard"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToHome}
              data-testid="student-zone-back-to-home-btn"
              aria-label="Back to Home"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-[10px] ${primaryAccent.iconBox} flex items-center justify-center shrink-0`}
              >
                <StudentLearningZoneIcon iconKey="workspace" className="w-[18px] h-[18px]" />
              </div>
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--color-text-primary)] truncate">
                {STUDENT_LEARNING_ZONE_META.title}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe">
        {/* Welcome Header */}
        <section
          className={`rounded-[20px] bg-[var(--color-surface)] border ${primaryAccent.border} p-5 sm:p-6 shadow-[0_1px_4px_rgba(15,23,42,0.04)] dark:shadow-none`}
        >
          <p className={`text-xs font-semibold ${primaryAccent.text}`}>
            {STUDENT_LEARNING_ZONE_META.homeTagline}
          </p>
          <h1 className="mt-1.5 font-display text-[25px] sm:text-3xl font-bold tracking-tight text-[var(--color-text-primary)] text-balance leading-[1.2]">
            {STUDENT_LEARNING_ZONE_META.title}
          </h1>
          <p className="mt-2 max-w-2xl reading-body text-[var(--color-text-secondary)]">
            {STUDENT_LEARNING_ZONE_META.dashboardSubtitle}
          </p>
        </section>

        {/* Primary Learning Workspaces (01 Study Notes & 02 Quiz & Test) */}
        <section aria-label="Primary Learning Workspaces" className="mt-7">
          <div className="flex items-baseline justify-between gap-4 mb-3.5">
            <h2 className="font-display text-sm font-bold tracking-[0.01em] text-[var(--color-text-primary)]">
              {STUDENT_LEARNING_ZONE_META.primarySectionLabel}
            </h2>
            <span className={`text-xs font-semibold ${primaryAccent.text}`}>Core Priority</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PRIMARY_STUDENT_MODULES.map((mod) => {
              const accent = STUDENT_ACCENT_CLASSES[mod.accentTone];
              return (
                <button
                  key={mod.id}
                  type="button"
                  data-testid={`student-zone-module-card-${mod.id}`}
                  onClick={() => onSelectModule(mod.id)}
                  className={`group w-full h-full min-h-[184px] flex flex-col justify-between text-left rounded-[20px] bg-[var(--color-surface)] border ${accent.border} ${accent.hoverBorder} hover:-translate-y-0.5 active:scale-[0.99] p-5 shadow-[0_1px_4px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_16px_rgba(5,150,105,0.08)] dark:shadow-none transition-[border-color,box-shadow,transform] duration-150 cursor-pointer`}
                >
                  <div className="w-full">
                    <div className="w-full flex items-start justify-between gap-3">
                      <div
                        className={`w-12 h-12 rounded-[14px] ${accent.iconBox} flex items-center justify-center shrink-0`}
                      >
                        <StudentLearningZoneIcon iconKey={mod.id} className="w-6 h-6" />
                      </div>
                      <span className={`text-xs font-semibold tabular-nums ${accent.text} pt-1`}>
                        {mod.code} · Primary
                      </span>
                    </div>

                    <h3 className="mt-4 font-display text-lg font-bold text-[var(--color-text-primary)] leading-[1.25]">
                      {mod.title}
                    </h3>
                    <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)] leading-[1.5]">
                      {mod.subtitle}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[var(--color-border)]/70 w-full flex items-center justify-between gap-2">
                    <span className={`text-sm font-semibold ${accent.text}`}>Configure &amp; Open</span>
                    <ChevronRight
                      aria-hidden="true"
                      className={`w-5 h-5 ${accent.text} group-hover:translate-x-0.5 transition-transform duration-150 shrink-0`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Additional Student Modules (03..06) */}
        <section aria-label="More Student Tools" className="mt-8">
          <div className="flex items-baseline justify-between gap-4 mb-3.5">
            <h2 className="font-display text-sm font-semibold tracking-[0.01em] text-[var(--color-text-secondary)]">
              {STUDENT_LEARNING_ZONE_META.additionalSectionLabel}
            </h2>
            <span className="text-xs tabular-nums text-[var(--color-text-secondary)]">
              {ADDITIONAL_STUDENT_MODULES.length} tools
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {ADDITIONAL_STUDENT_MODULES.map((mod) => {
              const accent = STUDENT_ACCENT_CLASSES[mod.accentTone];
              return (
                <button
                  key={mod.id}
                  type="button"
                  data-testid={`student-zone-module-card-${mod.id}`}
                  onClick={() => onSelectModule(mod.id)}
                  className={`group w-full min-h-[116px] flex items-center gap-3.5 text-left rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] ${accent.hoverBorder} hover:-translate-y-0.5 active:scale-[0.99] p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)] dark:shadow-none transition-[border-color,box-shadow,transform] duration-150 cursor-pointer`}
                >
                  <div
                    className={`w-11 h-11 rounded-[13px] ${accent.iconBox} flex items-center justify-center shrink-0`}
                  >
                    <StudentLearningZoneIcon iconKey={mod.id} className="w-[22px] h-[22px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display reading-title font-semibold text-[var(--color-text-primary)] leading-[1.25] truncate">
                      {mod.code}. {mod.title}
                    </h3>
                    <p className="mt-1 reading-body-sm text-[var(--color-text-secondary)] leading-[1.42] line-clamp-2">
                      {mod.subtitle}
                    </p>
                  </div>
                  <ChevronRight
                    aria-hidden="true"
                    className="w-5 h-5 text-[var(--color-text-secondary)] group-hover:text-[var(--color-text-primary)] group-hover:translate-x-0.5 transition-all duration-150 shrink-0"
                  />
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
