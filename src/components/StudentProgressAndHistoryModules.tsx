import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Search,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { deleteSavedStudyNote, listSavedStudyNotes } from '../services/studentNotesStorage';
import {
  buildUnifiedLearningHistory,
  computeStudentProgress,
  filterLearningHistory,
  type HistoryDateFilter,
  type HistoryItemKind,
  type LearningHistoryEntry,
} from '../services/studentZoneEngine';
import {
  deleteSavedCompanionSession,
  deleteSavedPracticeSession,
  deleteSavedTestAttempt,
  deleteSavedTestPaper,
  listSavedCompanionSessions,
  listSavedPracticeSessions,
  listSavedTestAttempts,
  listSavedTestPapers,
} from '../services/studentZoneStorage';
import type { StudentLearningZoneModuleId } from '../types/chat';
import { STUDENT_ACCENT_CLASSES, StudentLearningZoneIcon } from './StudentLearningZoneIcon';

// =============================================================================
// 04. MY PROGRESS MODULE (100% Real Analytics — Zero Fabricated Data)
// =============================================================================

export interface StudentProgressModuleProps {
  onBackToDashboard: () => void;
  onSelectModule: (moduleId: StudentLearningZoneModuleId) => void;
}

export function StudentProgressModule({
  onBackToDashboard,
  onSelectModule,
}: StudentProgressModuleProps) {
  const emerald = STUDENT_ACCENT_CLASSES.emerald;
  const attempts = useMemo(() => listSavedTestAttempts(), []);
  const practiceSessions = useMemo(() => listSavedPracticeSessions(), []);
  const summary = useMemo(
    () => computeStudentProgress(attempts, practiceSessions),
    [attempts, practiceSessions]
  );

  const hasData = summary.totalTestsCompleted > 0 || summary.totalPracticeSessions > 0;

  return (
    <div
      data-testid="student-module-screen-my_progress"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToDashboard}
            data-testid="back-to-student-zone-btn"
            aria-label="Back to Student Learning Zone"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[var(--color-surface-variant)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-[10px] ${emerald.iconBox} flex items-center justify-center shrink-0`}
            >
              <StudentLearningZoneIcon iconKey="my_progress" className="w-[18px] h-[18px]" />
            </div>
            <span className="font-display text-base sm:text-lg font-bold truncate">
              My Progress
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe space-y-5">
        <div>
          <p className={`text-xs font-semibold ${emerald.text}`}>04 · Real Performance Analytics</p>
          <h1 className="mt-1 font-display text-2xl sm:text-[28px] font-bold tracking-tight">
            My Progress
          </h1>
          <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)]">
            Every metric below is calculated strictly from your completed tests and checked practice
            drills on this device.
          </p>
        </div>

        {!hasData ? (
          <section
            data-testid="progress-empty-state"
            className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-primary)]/30 p-6 text-center space-y-3"
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center">
              <TrendingUp className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-bold">No Completed Attempts Yet</h2>
            <p className="text-sm text-[var(--color-text-secondary)] max-w-md mx-auto">
              Complete your first Quiz &amp; Test or check answers in Practice Zone to unlock real
              accuracy charts, subject breakdowns, and strong vs. weak topic tracking.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onSelectModule('quiz_and_test')}
                className={`min-h-[44px] px-5 rounded-xl text-sm font-bold cursor-pointer ${emerald.button}`}
              >
                Take a Quiz &amp; Test
              </button>
              <button
                type="button"
                onClick={() => onSelectModule('practice_zone')}
                className="min-h-[44px] px-5 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-sm font-semibold cursor-pointer"
              >
                Open Practice Zone
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* KPI Grid */}
            <section
              data-testid="progress-kpi-grid"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
            >
              <div className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4">
                <p className="text-xs text-[var(--color-text-secondary)]">Tests Completed</p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--color-primary)] tabular-nums">
                  {summary.totalTestsCompleted}
                </p>
              </div>
              <div className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4">
                <p className="text-xs text-[var(--color-text-secondary)]">Average Test Score</p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--color-primary)] tabular-nums">
                  {summary.averageTestPercentage}%
                </p>
              </div>
              <div className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4">
                <p className="text-xs text-[var(--color-text-secondary)]">Overall Accuracy</p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--color-text-primary)] tabular-nums">
                  {summary.overallAccuracyPercentage}%
                </p>
              </div>
              <div className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4">
                <p className="text-xs text-[var(--color-text-secondary)]">Questions Checked</p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--color-text-primary)] tabular-nums">
                  {summary.totalQuestionsCorrect}/{summary.totalQuestionsAttempted}
                </p>
              </div>
            </section>

            {/* Subject-Wise Breakdown */}
            <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 space-y-3.5">
              <h2 className="font-display reading-title font-bold">Subject-Wise Performance</h2>
              <div className="space-y-3">
                {summary.subjectStats.map((s) => (
                  <div key={s.subject} className="space-y-1">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-semibold">{s.subject}</span>
                      <span className="font-bold tabular-nums text-[var(--color-primary)]">
                        {s.averagePercentage}% ({s.attemptsCount}{' '}
                        {s.attemptsCount === 1 ? 'session' : 'sessions'})
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--color-canvas)] overflow-hidden border border-[var(--color-border)]">
                      <div
                        className="h-full rounded-full bg-[var(--color-primary)] transition-all"
                        style={{ width: `${Math.max(4, Math.min(100, s.averagePercentage))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Strong vs Weak Topics */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-[var(--color-primary)]">
                  Strong Topics (≥ 75%)
                </h2>
                {summary.strongTopics.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    Score 75% or higher on a topic to see it highlighted here.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {summary.strongTopics.map((t) => (
                      <div
                        key={`${t.subject}-${t.topic}`}
                        className="flex items-center justify-between gap-2 text-xs sm:text-sm py-1.5 border-b border-[var(--color-border)]/60 last:border-b-0"
                      >
                        <span className="truncate">
                          <strong>{t.topic}</strong> · {t.subject}
                        </span>
                        <span className="font-bold text-[var(--color-primary)] tabular-nums">
                          {t.averagePercentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-[var(--color-error)]">
                  Topics Needing Improvement (&lt; 75%)
                </h2>
                {summary.weakTopics.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    Great work — no topics are currently below 75%.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {summary.weakTopics.map((t) => (
                      <div
                        key={`${t.subject}-${t.topic}`}
                        className="flex items-center justify-between gap-2 text-xs sm:text-sm py-1.5 border-b border-[var(--color-border)]/60 last:border-b-0"
                      >
                        <span className="truncate">
                          <strong>{t.topic}</strong> · {t.subject}
                        </span>
                        <span className="font-bold text-[var(--color-error)] tabular-nums">
                          {t.averagePercentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Performance Over Time */}
            {summary.recentTrend.length > 0 && (
              <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 space-y-3">
                <h2 className="font-display reading-title font-bold">
                  Recent Score Trend (Last {summary.recentTrend.length} Sessions)
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {summary.recentTrend.map((pt) => (
                    <div
                      key={pt.id}
                      className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3 text-center"
                    >
                      <p className="text-base font-extrabold text-[var(--color-primary)] tabular-nums">
                        {pt.percentage}%
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold truncate">{pt.topic}</p>
                      <p className="text-[10px] text-[var(--color-text-secondary)] uppercase">
                        {pt.source}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        <div>
          <button
            type="button"
            onClick={onBackToDashboard}
            data-testid="back-to-student-zone-footer-btn"
            className="min-h-[46px] px-5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-semibold cursor-pointer"
          >
            Back to Student Learning Zone
          </button>
        </div>
      </main>
    </div>
  );
}

// =============================================================================
// 06. MY LEARNING HISTORY MODULE (Unified Real Archive Across All 5 Stores)
// =============================================================================

export interface StudentLearningHistoryModuleProps {
  onBackToDashboard: () => void;
  onReopenHistoryItem: (entry: LearningHistoryEntry) => void;
}

export function StudentLearningHistoryModule({
  onBackToDashboard,
  onReopenHistoryItem,
}: StudentLearningHistoryModuleProps) {
  const emerald = STUDENT_ACCENT_CLASSES.emerald;
  const [refreshTick, setRefreshTick] = useState(0);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<HistoryItemKind | 'all'>('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<HistoryDateFilter>('all');
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<LearningHistoryEntry | null>(null);

  const allEntries = useMemo(() => {
    void refreshTick;
    return buildUnifiedLearningHistory({
      studyNotes: listSavedStudyNotes(),
      testPapers: listSavedTestPapers(),
      testAttempts: listSavedTestAttempts(),
      practiceSessions: listSavedPracticeSessions(),
      companionSessions: listSavedCompanionSessions(),
    });
  }, [refreshTick]);

  const distinctSubjects = useMemo(
    () => Array.from(new Set(allEntries.map((e) => e.subject).filter(Boolean))).sort(),
    [allEntries]
  );

  const filteredEntries = useMemo(
    () =>
      filterLearningHistory(allEntries, {
        query,
        kind: kindFilter,
        subject: subjectFilter,
        dateRange: dateFilter,
      }),
    [allEntries, query, kindFilter, subjectFilter, dateFilter]
  );

  const handleConfirmDelete = () => {
    if (!confirmDeleteEntry) return;
    switch (confirmDeleteEntry.kind) {
      case 'study_notes':
        deleteSavedStudyNote(confirmDeleteEntry.id);
        break;
      case 'test_paper':
        deleteSavedTestPaper(confirmDeleteEntry.id);
        break;
      case 'test_result':
        deleteSavedTestAttempt(confirmDeleteEntry.id);
        break;
      case 'practice_session':
        deleteSavedPracticeSession(confirmDeleteEntry.id);
        break;
      case 'companion_chat':
        deleteSavedCompanionSession(confirmDeleteEntry.id);
        break;
    }
    setConfirmDeleteEntry(null);
    setRefreshTick((t) => t + 1);
  };

  return (
    <div
      data-testid="student-module-screen-my_learning_history"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToDashboard}
            data-testid="back-to-student-zone-btn"
            aria-label="Back to Student Learning Zone"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[var(--color-surface-variant)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-[10px] ${emerald.iconBox} flex items-center justify-center shrink-0`}
            >
              <StudentLearningZoneIcon
                iconKey="my_learning_history"
                className="w-[18px] h-[18px]"
              />
            </div>
            <span className="font-display text-base sm:text-lg font-bold truncate">
              My Learning History
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe space-y-5">
        <div>
          <p className={`text-xs font-semibold ${emerald.text}`}>06 · Unified Student Archive</p>
          <h1 className="mt-1 font-display text-2xl sm:text-[28px] font-bold tracking-tight">
            My Learning History
          </h1>
          <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)]">
            Search, filter, reopen, or delete your saved Study Notes, Test Papers, Test Results,
            Practice Drills, and AI Study Companion conversations.
          </p>
        </div>

        {/* Search & Filters */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--color-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              data-testid="history-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by topic, subject, class, or title..."
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'All Items' },
                { id: 'study_notes', label: 'Study Notes' },
                { id: 'test_paper', label: 'Test Papers' },
                { id: 'test_result', label: 'Test Results' },
                { id: 'practice_session', label: 'Practice Zone' },
                { id: 'companion_chat', label: 'AI Companion' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setKindFilter(f.id)}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                  kindFilter === f.id
                    ? emerald.chipSelected
                    : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="min-h-[38px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-xs font-medium"
            >
              <option value="all">All Subjects</option>
              {distinctSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as HistoryDateFilter)}
              className="min-h-[38px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-xs font-medium"
            >
              <option value="all">All Time</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>
        </section>

        {/* Entries List */}
        {filteredEntries.length === 0 ? (
          <section
            data-testid="history-empty-state"
            className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-6 text-center space-y-2"
          >
            <h2 className="font-display text-base font-bold">
              {allEntries.length === 0 ? 'Your Learning History Is Empty' : 'No Matching Items'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--color-text-secondary)]">
              {allEntries.length === 0
                ? 'Generate Study Notes, take a Quiz & Test, complete a Practice Drill, or chat with AI Study Companion — saved items will automatically appear here.'
                : 'Try clearing or adjusting your search and filters above.'}
            </p>
          </section>
        ) : (
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] divide-y divide-[var(--color-border)]/70">
            {filteredEntries.map((entry) => (
              <div
                key={`${entry.kind}-${entry.id}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--color-primary-container)] text-[var(--color-primary)] text-[11px] font-bold">
                      {entry.moduleLabel}
                    </span>
                    {entry.scoreBadge && (
                      <span className="text-xs font-bold tabular-nums text-[var(--color-primary)]">
                        {entry.scoreBadge}
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--color-text-secondary)]">
                      {new Date(entry.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold truncate">{entry.title}</p>
                  <p className="text-xs text-[var(--color-text-secondary)] truncate">
                    {entry.subtitle}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid={`history-reopen-${entry.id}`}
                    onClick={() => onReopenHistoryItem(entry)}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--color-primary-container)] text-[var(--color-primary)] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Open</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${entry.title}`}
                    onClick={() => setConfirmDeleteEntry(entry)}
                    className="min-h-[38px] min-w-[38px] rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-error)] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        <div>
          <button
            type="button"
            onClick={onBackToDashboard}
            data-testid="back-to-student-zone-footer-btn"
            className="min-h-[46px] px-5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-semibold cursor-pointer"
          >
            Back to Student Learning Zone
          </button>
        </div>
      </main>

      {/* Delete Confirmation Modal */}
      {confirmDeleteEntry && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 space-y-4">
            <h2 className="font-display text-base font-bold">Delete Saved Item?</h2>
            <p className="text-xs sm:text-sm text-[var(--color-text-secondary)]">
              Remove <strong>{confirmDeleteEntry.title}</strong> ({confirmDeleteEntry.moduleLabel})
              from this device? This cannot be undone.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteEntry(null)}
                className="flex-1 min-h-[42px] rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[42px] rounded-xl bg-[var(--color-error)] text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
