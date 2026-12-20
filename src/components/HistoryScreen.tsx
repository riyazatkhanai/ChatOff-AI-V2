import { useMemo, useState } from 'react';
import { Folder, Search } from 'lucide-react';
import { getSubjectById } from '../data/subjects';
import {
  getProjectAccentHex,
  type Conversation,
  type Project,
  type ProjectInput,
} from '../types/chat';
import { SubjectIcon } from './BrandMark';
import {
  ConversationThreeDotMenu,
  DeleteConversationDialog,
  MoveConversationToProjectDialog,
  ProjectEditorDialog,
  RenameConversationDialog,
} from './ProjectDialogs';

type HistoryScopeFilter = 'all' | 'general';

interface HistoryScreenProps {
  conversations: Conversation[];
  projects: Project[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenConversation: (id: string) => void;
  onGoToHome: () => void;
  onMoveConversationToProject: (conversationId: string, projectId: string | null) => void;
  onCreateProject: (input: ProjectInput) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
}

/**
 * Single consolidated History screen matching Android ChatsAndHistoryScreens.kt:
 * - Full-text search across conversation titles, subjects, previews, and message text
 * - "All Chats" vs "General History" filter chips when projects or project chats exist
 * - Linked project folder badge in project accent color
 * - Mandatory three-dot menu (Move to Project, Remove from Project, Rename Chat, Delete Chat)
 */
export function HistoryScreen({
  conversations,
  projects,
  searchQuery,
  onSearchChange,
  onOpenConversation,
  onGoToHome,
  onMoveConversationToProject,
  onCreateProject,
  onRenameConversation,
  onDeleteConversation,
}: HistoryScreenProps) {
  const [scopeFilter, setScopeFilter] = useState<HistoryScopeFilter>('all');
  const [movingTarget, setMovingTarget] = useState<Conversation | null>(null);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [renamingTarget, setRenamingTarget] = useState<Conversation | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<Conversation | null>(null);

  const projectById = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of projects) {
      map.set(p.id, p);
    }
    return map;
  }, [projects]);

  const showFilterChips =
    projects.length > 0 || conversations.some((conv) => conv.projectId !== null);

  const filteredConversations = useMemo(() => {
    if (scopeFilter === 'general') {
      return conversations.filter((conv) => conv.projectId === null);
    }
    return conversations;
  }, [conversations, scopeFilter]);

  const formatTimestamp = (ts: number) =>
    new Date(ts).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-3 pb-safe-bottom-nav xl:pb-10">
      {/* Search Field */}
      <div className="relative">
        <Search className="w-[18px] h-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search saved conversations & messages"
          aria-label="Search saved conversations and messages"
          className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/80 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/40"
        />
      </div>

      {/* All Chats / General History Filter Chips */}
      {showFilterChips && (
        <div className="mt-2.5 flex items-center gap-2" role="group" aria-label="History scope filter">
          {(
            [
              { id: 'all', label: 'All Chats' },
              { id: 'general', label: 'General History' },
            ] as const
          ).map((chip) => {
            const selected = scopeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setScopeFilter(chip.id)}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)]/60 text-[var(--color-on-primary-container)]'
                    : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Conversation List or Empty State */}
      {filteredConversations.length === 0 ? (
        <div className="mt-12 px-4 py-10 flex flex-col items-center justify-center text-center">
          <p className="reading-body text-[var(--color-text-secondary)] max-w-sm">
            {searchQuery.trim()
              ? `No results for "${searchQuery}".`
              : scopeFilter === 'general' && conversations.length > 0
                ? 'All your conversations are currently organized inside Projects.'
                : 'No conversations saved on this device yet.'}
          </p>

          {conversations.length === 0 && !searchQuery.trim() && (
            <button
              type="button"
              onClick={onGoToHome}
              className="mt-4 min-h-[44px] px-5 rounded-[14px] bg-[var(--color-primary)] hover:opacity-95 text-[var(--color-on-primary)] text-sm font-semibold transition-opacity cursor-pointer"
            >
              Go to Home
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3.5 space-y-2.5">
          {filteredConversations.map((conv) => {
            const subject = getSubjectById(conv.subjectId);
            const linkedProject = conv.projectId ? projectById.get(conv.projectId) ?? null : null;
            const projectAccent = linkedProject
              ? getProjectAccentHex(linkedProject.colorKey)
              : null;

            return (
              <div
                key={conv.id}
                className="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] hover:border-[var(--color-primary)]/50 pl-3.5 pr-1.5 py-3 flex items-center gap-2 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenConversation(conv.id)}
                  className="flex-1 min-w-0 min-h-[44px] flex items-center gap-3 text-left cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-xl bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
                    <SubjectIcon subjectId={conv.subjectId} className="w-5 h-5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="font-display reading-title font-semibold text-[var(--color-text-primary)] truncate">
                      {conv.title}
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-[var(--color-primary)] truncate tabular-nums">
                      {subject.name} · {formatTimestamp(conv.updatedAt)}
                    </div>

                    {linkedProject && projectAccent && (
                      <div
                        style={{ color: projectAccent }}
                        className="mt-1 inline-flex items-center gap-1 max-w-full text-[11px] font-medium"
                      >
                        <Folder className="w-[13px] h-[13px] shrink-0" />
                        <span className="truncate">{linkedProject.name}</span>
                      </div>
                    )}

                    {conv.lastMessagePreview && (
                      <p className="mt-1 reading-body-sm text-[var(--color-text-secondary)] line-clamp-2">
                        {conv.lastMessagePreview}
                      </p>
                    )}
                  </div>
                </button>

                <ConversationThreeDotMenu
                  conversation={conv}
                  onMoveToProject={() => setMovingTarget(conv)}
                  onRemoveFromProject={() => onMoveConversationToProject(conv.id, null)}
                  onRename={() => setRenamingTarget(conv)}
                  onDelete={() => setDeletingTarget(conv)}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Dialogs */}
      {showCreateProject && (
        <ProjectEditorDialog
          existingProject={null}
          onDismiss={() => setShowCreateProject(false)}
          onSave={(input) => {
            onCreateProject(input);
            setShowCreateProject(false);
          }}
        />
      )}

      {movingTarget && (
        <MoveConversationToProjectDialog
          conversation={movingTarget}
          projects={projects}
          onDismiss={() => setMovingTarget(null)}
          onSelectProject={(projectId) =>
            onMoveConversationToProject(movingTarget.id, projectId)
          }
          onRequestCreateProject={() => setShowCreateProject(true)}
        />
      )}

      {renamingTarget && (
        <RenameConversationDialog
          conversation={renamingTarget}
          onDismiss={() => setRenamingTarget(null)}
          onSave={(newTitle) => onRenameConversation(renamingTarget.id, newTitle)}
        />
      )}

      {deletingTarget && (
        <DeleteConversationDialog
          conversation={deletingTarget}
          onDismiss={() => setDeletingTarget(null)}
          onConfirmDelete={() => onDeleteConversation(deletingTarget.id)}
        />
      )}
    </div>
  );
}
