import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Settings } from 'lucide-react';
import {
  TEACHER_TOOLKIT_META,
  TEACHER_TOOLKIT_MODULES,
} from '../data/teacherToolkit';
import { localDb } from '../services/localDb';
import type { TeacherToolkitModuleId } from '../types/chat';
import { TeacherToolkitIcon } from './TeacherToolkitIcon';

interface TeacherToolkitDashboardProps {
  onBackToHome: () => void;
  onOpenSettings: () => void;
  onSelectModule: (moduleId: TeacherToolkitModuleId) => void;
}

export function TeacherToolkitDashboard({
  onBackToHome,
  onOpenSettings,
  onSelectModule,
}: TeacherToolkitDashboardProps) {
  const [savedCounts, setSavedCounts] = useState<Partial<Record<TeacherToolkitModuleId, number>>>({});

  useEffect(() => {
    let active = true;
    if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;
    localDb
      .listTeacherToolkitItems()
      .then((items) => {
        if (!active) return;
        const counts: Partial<Record<TeacherToolkitModuleId, number>> = {};
        for (const item of items) {
          counts[item.moduleId] = (counts[item.moduleId] ?? 0) + 1;
        }
        setSavedCounts(counts);
      })
      .catch(() => {
        // IndexedDB unavailable in restricted preview contexts
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      data-testid="teacher-toolkit-dashboard"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      {/* Top Bar matching CHATOFF AI Settings & Project Workspace headers */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToHome}
              data-testid="toolkit-back-to-home-btn"
              aria-label="Back to Home"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[10px] bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
                <TeacherToolkitIcon iconKey="toolkit" className="w-[18px] h-[18px]" />
              </div>
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--color-text-primary)] truncate">
                {TEACHER_TOOLKIT_META.title}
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

      {/* Main Dashboard Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe">
        {/* Dashboard Header */}
        <section className="max-w-2xl">
          <p className="text-xs font-semibold text-[var(--color-primary)]">
            CHATOFF AI · {TEACHER_TOOLKIT_META.homeSupportingText}
          </p>
          <h1 className="mt-1.5 font-display text-[26px] sm:text-3xl font-bold tracking-tight text-[var(--color-text-primary)] text-balance leading-[1.2]">
            {TEACHER_TOOLKIT_META.title}
          </h1>
          <p className="mt-2 reading-body text-[var(--color-text-secondary)]">
            {TEACHER_TOOLKIT_META.dashboardSubtitle}
          </p>
        </section>

        {/* Six Teaching Module Cards: 1-col mobile, 2-col tablet, 3-col desktop */}
        <section aria-label="Teacher Toolkit Modules" className="mt-6">
          <div className="flex items-baseline justify-between gap-4 mb-3.5">
            <h2 className="font-display text-sm font-semibold tracking-[0.01em] text-[var(--color-text-secondary)]">
              Teaching Modules
            </h2>
            <span className="text-xs tabular-nums text-[var(--color-text-secondary)]">
              {TEACHER_TOOLKIT_MODULES.length} modules
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {TEACHER_TOOLKIT_MODULES.map((moduleItem) => {
              const savedCount = savedCounts[moduleItem.id] ?? 0;
              return (
                <button
                  key={moduleItem.id}
                  type="button"
                  data-testid={`toolkit-module-card-${moduleItem.id}`}
                  onClick={() => onSelectModule(moduleItem.id)}
                  className="group w-full h-full min-h-[168px] flex flex-col items-start justify-start text-left rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] hover:border-[var(--color-primary)]/60 hover:-translate-y-0.5 active:scale-[0.99] p-5 shadow-[0_1px_4px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_18px_rgba(5,150,105,0.08)] dark:shadow-none transition-[border-color,box-shadow,background-color,transform] duration-150 cursor-pointer"
                >
                  <div className="w-full flex items-start justify-between gap-3">
                    <div className="w-12 h-12 rounded-[14px] bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0 group-hover:bg-[var(--color-primary)] group-hover:text-[var(--color-on-primary)] transition-colors duration-150">
                      <TeacherToolkitIcon iconKey={moduleItem.iconKey} className="w-6 h-6" />
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="w-5 h-5 text-[var(--color-text-secondary)] group-hover:text-[var(--color-primary)] group-hover:translate-x-0.5 transition-all duration-150 shrink-0 mt-1"
                    />
                  </div>

                  <h3 className="mt-4 font-display reading-title font-semibold text-[var(--color-text-primary)] leading-[1.25]">
                    {moduleItem.title}
                  </h3>
                  <p className="mt-2 reading-body-sm text-[var(--color-text-secondary)] leading-[1.5]">
                    {moduleItem.description}
                  </p>
                  {savedCount > 0 && (
                    <span className="mt-3 text-xs font-medium text-[var(--color-primary)]">
                      {savedCount} saved
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
