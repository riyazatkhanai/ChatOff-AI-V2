import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Home,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getSubjectById } from '../data/subjects';
import {
  getProjectAccentHex,
  type Conversation,
  type Project,
  type ProjectInput,
} from '../types/chat';
import { ChatoffLogo } from './BrandMark';
import {
  ConversationThreeDotMenu,
  DeleteConversationDialog,
  MoveConversationToProjectDialog,
  ProjectEditorDialog,
  ProjectIcon,
  RenameConversationDialog,
  hexToRgba,
} from './ProjectDialogs';

interface SidebarDrawerProps {
  open: boolean;
  showPersistentDesktop?: boolean;
  conversations: Conversation[];
  totalConversationCount: number;
  projects: Project[];
  searchQuery: string;
  isHomeSelected: boolean;
  isHistorySelected: boolean;
  isSettingsSelected?: boolean;
  activeConversationId: string | null;
  activeProjectId: string | null;
  onSearchChange: (q: string) => void;
  onClose: () => void;
  onStartNewChat: () => void;
  onNavigateHome: () => void;
  onNavigateHistory: () => void;
  onNavigateSettings?: () => void;
  onSelectConversation: (id: string) => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (input: ProjectInput, openAfterCreate?: boolean) => void;
  onMoveConversationToProject: (conversationId: string, projectId: string | null) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
}

export function SidebarDrawer({
  open,
  showPersistentDesktop = false,
  conversations,
  totalConversationCount,
  projects,
  searchQuery,
  isHomeSelected,
  isHistorySelected,
  isSettingsSelected = false,
  activeConversationId,
  activeProjectId,
  onSearchChange,
  onClose,
  onStartNewChat,
  onNavigateHome,
  onNavigateHistory,
  onNavigateSettings,
  onSelectConversation,
  onSelectProject,
  onCreateProject,
  onMoveConversationToProject,
  onRenameConversation,
  onDeleteConversation,
}: SidebarDrawerProps) {
  const [projectsExpanded, setProjectsExpanded] = useState(true);
  const [showCreateProjectDialog, setShowCreateProjectDialog] = useState(false);
  const [pendingMoveConvId, setPendingMoveConvId] = useState<string | null>(null);
  const [movingTarget, setMovingTarget] = useState<Conversation | null>(null);
  const [renamingTarget, setRenamingTarget] = useState<Conversation | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<Conversation | null>(null);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      map.set(p.id, p.name);
    }
    return map;
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        open &&
        !showCreateProjectDialog &&
        !movingTarget &&
        !renamingTarget &&
        !deletingTarget
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, showCreateProjectDialog, movingTarget, renamingTarget, deletingTarget]);

  const renderSidebarContent = (isPersistent: boolean) => {
    const maybeClose = () => {
      if (!isPersistent) onClose();
    };

    return (
      <>
        {/* Fixed Top Header + Actions matching Android ChatSidebarDrawer */}
        <div className="shrink-0 px-4 pt-3.5 pb-2.5">
          <div className="flex items-center justify-between gap-2">
            {isPersistent ? (
              <button
                type="button"
                onClick={onNavigateHome}
                className="min-h-[44px] flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer rounded-xl pr-2"
              >
                <ChatoffLogo className="w-8 h-8" />
                <span className="font-display text-lg font-extrabold tracking-tight text-[var(--color-text-primary)]">
                  CHATOFF AI
                </span>
              </button>
            ) : (
              <span className="font-display text-lg font-bold tracking-tight text-[var(--color-text-primary)]">
                CHATOFF AI
              </span>
            )}

            {isPersistent && onNavigateSettings ? (
              <button
                type="button"
                onClick={onNavigateSettings}
                aria-label="Open settings"
                aria-current={isSettingsSelected ? 'page' : undefined}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
                  isSettingsSelected
                    ? 'bg-[var(--color-primary-container)] text-[var(--color-primary)]'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)]'
                }`}
              >
                <Settings className="w-5 h-5" />
              </button>
            ) : !isPersistent ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sidebar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            ) : null}
          </div>

          {/* 1. Start New Chat primary action */}
          <button
            type="button"
            onClick={() => {
              maybeClose();
              onStartNewChat();
            }}
            className="mt-2.5 w-full min-h-[44px] flex items-center justify-center gap-2 rounded-[14px] bg-[var(--color-primary)] hover:opacity-95 text-[var(--color-on-primary)] font-semibold text-sm transition-opacity cursor-pointer"
          >
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} />
            <span>Start New Chat</span>
          </button>

          {/* 2. Search Chats & Projects */}
          <div className="mt-2.5 relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search chats & projects"
              aria-label="Search chats and projects"
              className="w-full min-h-[44px] pl-10 pr-3 rounded-[14px] bg-[var(--color-canvas)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/80 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/40"
            />
          </div>

          {/* 3. Primary Navigation Items: Home & History */}
          <div className="mt-2.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                maybeClose();
                onNavigateHome();
              }}
              aria-current={isHomeSelected ? 'page' : undefined}
              className={`w-full min-h-[44px] rounded-xl px-3 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                isHomeSelected
                  ? 'bg-[var(--color-primary-container)] text-[var(--color-primary)] font-semibold'
                  : 'text-[var(--color-text-primary)] hover:bg-[var(--color-canvas)] dark:hover:bg-[var(--color-surface-variant)] font-medium'
              }`}
            >
              <Home
                className={`w-5 h-5 shrink-0 ${
                  isHomeSelected
                    ? 'text-[var(--color-primary)]'
                    : 'text-[var(--color-text-secondary)]'
                }`}
                strokeWidth={isHomeSelected ? 2.2 : 1.9}
              />
              <span className="flex-1 text-sm">Home</span>
            </button>

            <button
              type="button"
              onClick={() => {
                maybeClose();
                onNavigateHistory();
              }}
              aria-current={isHistorySelected ? 'page' : undefined}
              className={`w-full min-h-[44px] rounded-xl px-3 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                isHistorySelected
                  ? 'bg-[var(--color-primary-container)] text-[var(--color-primary)] font-semibold'
                  : 'text-[var(--color-text-primary)] hover:bg-[var(--color-canvas)] dark:hover:bg-[var(--color-surface-variant)] font-medium'
              }`}
            >
              <Clock
                className={`w-5 h-5 shrink-0 ${
                  isHistorySelected
                    ? 'text-[var(--color-primary)]'
                    : 'text-[var(--color-text-secondary)]'
                }`}
                strokeWidth={isHistorySelected ? 2.2 : 1.9}
              />
              <span className="flex-1 text-sm">History</span>
              {totalConversationCount > 0 && (
                <span className="text-xs tabular-nums text-[var(--color-text-secondary)]">
                  {totalConversationCount}
                </span>
              )}
            </button>
          </div>

          <div className="mt-2.5 border-t border-[var(--color-border)]" />
        </div>

        {/* Scrollable Projects + Recent History Body */}
        <div className="flex-1 overflow-y-auto px-4 pb-6 pb-safe space-y-1.5">
          {/* 4. Expandable / Collapsible Projects Section */}
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setProjectsExpanded((prev) => !prev)}
              aria-expanded={projectsExpanded}
              className="flex-1 min-h-[44px] flex items-center gap-1.5 text-left py-2 text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer rounded-lg"
            >
              {projectsExpanded ? (
                <ChevronDown className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronUp className="w-4 h-4 shrink-0" />
              )}
              <span>Projects ({projects.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPendingMoveConvId(null);
                setShowCreateProjectDialog(true);
              }}
              aria-label="Create Project"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-[18px] h-[18px]" />
            </button>
          </div>

          {projectsExpanded && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setPendingMoveConvId(null);
                  setShowCreateProjectDialog(true);
                }}
                className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] px-3 py-2 flex items-center gap-2 text-left transition-colors cursor-pointer"
              >
                <Plus className="w-[18px] h-[18px] text-[var(--color-primary)] shrink-0" />
                <span className="text-sm font-medium text-[var(--color-primary)]">
                  Create Project
                </span>
              </button>

              {filteredProjects.map((project) => {
                const isSelected = project.id === activeProjectId;
                const accent = getProjectAccentHex(project.colorKey);
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => {
                      maybeClose();
                      onSelectProject(project.id);
                    }}
                    style={{
                      backgroundColor: isSelected ? hexToRgba(accent, 0.14) : undefined,
                    }}
                    className={`w-full min-h-[44px] rounded-xl px-2.5 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? ''
                        : 'hover:bg-[var(--color-canvas)] dark:hover:bg-[var(--color-surface-variant)]'
                    }`}
                  >
                    <div
                      style={{
                        backgroundColor: hexToRgba(accent, 0.16),
                        color: accent,
                      }}
                      className="w-[30px] h-[30px] rounded-lg flex items-center justify-center shrink-0"
                    >
                      <ProjectIcon iconKey={project.iconKey} className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                        {project.name}
                      </div>
                      <div className="text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                        {project.conversationCount === 1
                          ? '1 chat'
                          : `${project.conversationCount} chats`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* 5. Recent History Conversations */}
          <div className="pt-2">
            <div className="border-t border-[var(--color-border)]" />
            <div className="pt-2.5 pb-1 text-xs font-semibold text-[var(--color-text-secondary)]">
              Recent History
            </div>
          </div>

          {conversations.length === 0 ? (
            <p className="py-3 reading-body-sm text-[var(--color-text-secondary)]">
              {searchQuery.trim()
                ? 'No matching conversations.'
                : 'No saved conversations yet.'}
            </p>
          ) : (
            <div className="space-y-1">
              {conversations.map((conversation) => {
                const isSelected = conversation.id === activeConversationId;
                const subject = getSubjectById(conversation.subjectId);
                const projectName = conversation.projectId
                  ? projectNameById.get(conversation.projectId) ?? null
                  : null;

                return (
                  <div
                    key={conversation.id}
                    className={`rounded-xl pl-2.5 pr-0.5 py-1 flex items-center gap-1 transition-colors ${
                      isSelected
                        ? 'bg-[var(--color-primary-container)]'
                        : 'hover:bg-[var(--color-canvas)] dark:hover:bg-[var(--color-surface-variant)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        maybeClose();
                        onSelectConversation(conversation.id);
                      }}
                      className="flex-1 min-w-0 min-h-[44px] flex flex-col justify-center text-left py-1 cursor-pointer"
                    >
                      <div className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                        {conversation.title}
                      </div>
                      <div className="text-[11px] text-[var(--color-text-secondary)] truncate mt-0.5">
                        {projectName ? `${subject.name} · ${projectName}` : subject.name}
                      </div>
                    </button>

                    <ConversationThreeDotMenu
                      conversation={conversation}
                      onMoveToProject={() => setMovingTarget(conversation)}
                      onRemoveFromProject={() =>
                        onMoveConversationToProject(conversation.id, null)
                      }
                      onRename={() => setRenamingTarget(conversation)}
                      onDelete={() => setDeletingTarget(conversation)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </>
    );
  };

  return (
    <>
      {/* Persistent Desktop Sidebar (>= 1280px / xl) — single navigation source of truth */}
      {showPersistentDesktop && (
        <aside
          aria-label="CHATOFF AI navigation sidebar"
          data-testid="desktop-persistent-sidebar"
          data-sidebar-mode="persistent"
          className="hidden xl:flex xl:w-[300px] 2xl:w-[316px] shrink-0 h-[100dvh] sticky top-0 flex-col bg-[var(--color-surface)] border-r border-[var(--color-border)]"
        >
          {renderSidebarContent(true)}
        </aside>
      )}

      {/* Mobile & Tablet Slide-Out Overlay Drawer (< 1280px) */}
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50 flex xl:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="CHATOFF AI navigation sidebar"
            data-testid="mobile-sidebar-drawer"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={onClose}
              className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]"
            />

            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex h-full w-[316px] max-w-[86vw] flex-col bg-[var(--color-surface)] border-r border-[var(--color-border)] shadow-2xl"
            >
              {renderSidebarContent(false)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Shared Sidebar Dialogs (single portal mount for both persistent and drawer modes) */}
      {showCreateProjectDialog && (
        <ProjectEditorDialog
          existingProject={null}
          onDismiss={() => {
            setShowCreateProjectDialog(false);
            setPendingMoveConvId(null);
          }}
          onSave={(input) => {
            const shouldOpen = pendingMoveConvId === null;
            onCreateProject(input, shouldOpen);
            if (shouldOpen) {
              onClose();
            }
            setShowCreateProjectDialog(false);
            setPendingMoveConvId(null);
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
          onRequestCreateProject={() => {
            setPendingMoveConvId(movingTarget.id);
            setShowCreateProjectDialog(true);
          }}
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
    </>
  );
}
