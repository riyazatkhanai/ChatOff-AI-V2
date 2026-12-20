import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Atom,
  BookOpen,
  BookOpenCheck,
  Calculator,
  Check,
  Cpu,
  Folder,
  MoreVertical,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROJECT_COLOR_OPTIONS,
  PROJECT_ICON_OPTIONS,
  getProjectAccentHex,
  normalizeProjectColorKey,
  normalizeProjectIconKey,
  type Conversation,
  type Project,
  type ProjectColorKey,
  type ProjectIconKey,
  type ProjectInput,
} from '../types/chat';

export function ProjectIcon({
  iconKey,
  className = 'w-4 h-4',
}: {
  iconKey?: string | null;
  className?: string;
}) {
  switch (normalizeProjectIconKey(iconKey)) {
    case 'folder':
      return <Folder className={className} strokeWidth={1.9} />;
    case 'book':
      return <BookOpen className={className} strokeWidth={1.9} />;
    case 'math':
      return <Calculator className={className} strokeWidth={1.9} />;
    case 'science':
      return <Atom className={className} strokeWidth={1.9} />;
    case 'language':
      return <BookOpenCheck className={className} strokeWidth={1.9} />;
    case 'computer':
      return <Cpu className={className} strokeWidth={1.9} />;
    case 'idea':
      return <Sparkles className={className} strokeWidth={1.9} />;
    case 'star':
      return <Star className={className} strokeWidth={1.9} />;
  }
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(5, 150, 105, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// -----------------------------------------------------------------------------
// Mandatory Three-Dot Menu for every conversation (Sidebar, History, Project Workspace)
// -----------------------------------------------------------------------------

interface ConversationThreeDotMenuProps {
  conversation: Conversation;
  onMoveToProject: () => void;
  onRemoveFromProject: () => void;
  onRename: () => void;
  onDelete: () => void;
}

export function ConversationThreeDotMenu({
  conversation,
  onMoveToProject,
  onRemoveFromProject,
  onRename,
  onDelete,
}: ConversationThreeDotMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const toggleMenu = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 212;
      const estimatedHeight = conversation.projectId ? 204 : 162;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < estimatedHeight && rect.top > estimatedHeight
          ? Math.max(8, rect.top - estimatedHeight - 4)
          : Math.min(window.innerHeight - estimatedHeight - 8, rect.bottom + 4);
      const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
      setCoords({ top, left });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScrollOrResize = () => setOpen(false);

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleMenu();
        }}
        aria-label={`Conversation options for ${conversation.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
      >
        <MoreVertical className="w-[18px] h-[18px]" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[80] w-[212px] rounded-2xl bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] shadow-[0_12px_32px_rgba(15,23,42,0.16)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] py-1.5 overflow-hidden"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onMoveToProject();
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[#0F172A] dark:text-[#EDF4F0] hover:bg-[#F4FAF7] dark:hover:bg-[#192A30] flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <Folder className="w-4 h-4 text-[#475569] dark:text-[#94A8A0]" />
              <span>Move to Project</span>
            </button>

            {conversation.projectId && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onRemoveFromProject();
                }}
                className="w-full px-3.5 py-2.5 text-left text-sm text-[#0F172A] dark:text-[#EDF4F0] hover:bg-[#F4FAF7] dark:hover:bg-[#192A30] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4 text-[#475569] dark:text-[#94A8A0]" />
                <span>Remove from Project</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onRename();
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[#0F172A] dark:text-[#EDF4F0] hover:bg-[#F4FAF7] dark:hover:bg-[#192A30] flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-[#475569] dark:text-[#94A8A0]" />
              <span>Rename Chat</span>
            </button>

            <div className="my-1 border-t border-[#D5E6DD] dark:border-[#22363D]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[#DC2626] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1417] flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Chat</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
}

// -----------------------------------------------------------------------------
// Create / Edit Project Dialog (matches Android ProjectEditorDialog)
// -----------------------------------------------------------------------------

interface ProjectEditorDialogProps {
  existingProject?: Project | null;
  onDismiss: () => void;
  onSave: (input: ProjectInput) => void;
}

export function ProjectEditorDialog({
  existingProject = null,
  onDismiss,
  onSave,
}: ProjectEditorDialogProps) {
  const [name, setName] = useState(existingProject?.name ?? '');
  const [description, setDescription] = useState(existingProject?.description ?? '');
  const [instructions, setInstructions] = useState(existingProject?.instructions ?? '');
  const [iconKey, setIconKey] = useState<ProjectIconKey>(
    normalizeProjectIconKey(existingProject?.iconKey)
  );
  const [colorKey, setColorKey] = useState<ProjectColorKey>(
    normalizeProjectColorKey(existingProject?.colorKey)
  );

  const accentHex = getProjectAccentHex(colorKey);
  const canSave = name.trim().length > 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    onSave({
      name: name.trim(),
      description: description.trim(),
      instructions: instructions.trim(),
      iconKey,
      colorKey,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={existingProject ? 'Edit Project' : 'Create Project'}
      onClick={onDismiss}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] max-h-[90dvh] flex flex-col rounded-[24px] bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] shadow-2xl overflow-hidden"
      >
        <div className="px-5 pt-5 pb-3">
          <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-[#EDF4F0]">
            {existingProject ? 'Edit Project' : 'Create Project'}
          </h3>
        </div>

        <div className="px-5 pb-4 overflow-y-auto space-y-3.5">
          <div>
            <label
              htmlFor="project-name-input"
              className="block text-xs font-medium text-[#475569] dark:text-[#94A8A0] mb-1.5"
            >
              Project name
            </label>
            <input
              id="project-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Grade 10 Physics Exam Prep"
              autoFocus
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/80 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/40"
            />
          </div>

          <div>
            <label
              htmlFor="project-desc-input"
              className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1.5"
            >
              Description (optional)
            </label>
            <textarea
              id="project-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short goal or syllabus focus"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/80 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/40 resize-none"
            />
          </div>

          <div>
            <label
              htmlFor="project-instructions-input"
              className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1.5"
            >
              Project Instructions (optional)
            </label>
            <textarea
              id="project-instructions-input"
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g., Always explain in simple English with solved numericals and exam tips."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/80 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/40 resize-y"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#475569] dark:text-[#94A8A0] mb-2">
              Icon
            </span>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {PROJECT_ICON_OPTIONS.map((opt) => {
                const selected = opt.key === iconKey;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setIconKey(opt.key)}
                    title={opt.label}
                    aria-label={opt.label}
                    aria-pressed={selected}
                    style={{
                      backgroundColor: selected ? hexToRgba(accentHex, 0.16) : undefined,
                      borderColor: selected ? accentHex : undefined,
                      color: selected ? accentHex : undefined,
                    }}
                    className={`w-10 h-10 shrink-0 rounded-[10px] flex items-center justify-center transition-colors cursor-pointer ${
                      selected
                        ? 'border-2'
                        : 'border border-[#D5E6DD] dark:border-[#22363D] bg-white dark:bg-[#121E23] text-[#475569] dark:text-[#94A8A0] hover:bg-[#F4FAF7] dark:hover:bg-[#192A30]'
                    }`}
                  >
                    <ProjectIcon iconKey={opt.key} className="w-[18px] h-[18px]" />
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#475569] dark:text-[#94A8A0] mb-2">
              Accent Color
            </span>
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
              {PROJECT_COLOR_OPTIONS.map((opt) => {
                const selected = opt.key === colorKey;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setColorKey(opt.key)}
                    title={opt.label}
                    aria-label={opt.label}
                    aria-pressed={selected}
                    style={{ backgroundColor: opt.hex }}
                    className="w-[30px] h-[30px] shrink-0 rounded-full flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                  >
                    {selected && <Check className="w-4 h-4 text-white" strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--color-border)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--color-primary)] hover:opacity-95 text-[var(--color-on-primary)] text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
          >
            {existingProject ? 'Save' : 'Create'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// -----------------------------------------------------------------------------
// Move Conversation to Project Dialog (matches Android MoveConversationToProjectDialog)
// -----------------------------------------------------------------------------

interface MoveConversationToProjectDialogProps {
  conversation: Conversation;
  projects: Project[];
  onDismiss: () => void;
  onSelectProject: (projectId: string | null) => void;
  onRequestCreateProject: () => void;
}

export function MoveConversationToProjectDialog({
  conversation,
  projects,
  onDismiss,
  onSelectProject,
  onRequestCreateProject,
}: MoveConversationToProjectDialogProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Move to Project"
      onClick={onDismiss}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] max-h-[88dvh] flex flex-col rounded-[24px] bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] shadow-2xl overflow-hidden"
      >
        <div className="px-5 pt-5 pb-3">
          <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-[#EDF4F0]">
            Move to Project
          </h3>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A8A0] leading-snug">
            Choose a workspace for &ldquo;{conversation.title}&rdquo;:
          </p>
        </div>

        <div className="px-5 pb-3 overflow-y-auto space-y-2 max-h-[300px]">
          {projects.length === 0 ? (
            <p className="py-3 text-sm text-[#475569] dark:text-[#94A8A0] leading-relaxed">
              No projects yet. Create your first project workspace to organize related chats and study files.
            </p>
          ) : (
            <>
              {conversation.projectId && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectProject(null);
                    onDismiss();
                  }}
                  className="w-full rounded-xl bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] hover:border-[#059669]/50 dark:hover:border-[#10B981]/50 px-3 py-3 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                >
                  <X className="w-[18px] h-[18px] text-[#475569] dark:text-[#94A8A0] shrink-0" />
                  <span className="text-sm font-medium text-[#0F172A] dark:text-[#EDF4F0]">
                    Remove from Project (General Chats)
                  </span>
                </button>
              )}

              {projects.map((project) => {
                const isCurrent = conversation.projectId === project.id;
                const accent = getProjectAccentHex(project.colorKey);
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => {
                      onSelectProject(project.id);
                      onDismiss();
                    }}
                    style={{
                      backgroundColor: isCurrent ? hexToRgba(accent, 0.14) : undefined,
                      borderColor: isCurrent ? accent : undefined,
                    }}
                    className={`w-full rounded-xl px-3 py-2.5 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                      isCurrent
                        ? 'border-[1.5px]'
                        : 'border border-[#D5E6DD] dark:border-[#22363D] bg-white dark:bg-[#121E23] hover:bg-[#F4FAF7] dark:hover:bg-[#192A30]'
                    }`}
                  >
                    <div
                      style={{
                        backgroundColor: hexToRgba(accent, 0.16),
                        color: accent,
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    >
                      <ProjectIcon iconKey={project.iconKey} className="w-[18px] h-[18px]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A] dark:text-[#EDF4F0] truncate">
                        {project.name}
                      </div>
                      <div className="text-xs text-[#475569] dark:text-[#94A8A0] tabular-nums">
                        {project.conversationCount} {project.conversationCount === 1 ? 'chat' : 'chats'} · {project.fileCount} {project.fileCount === 1 ? 'file' : 'files'}
                      </div>
                    </div>
                    {isCurrent && (
                      <Check style={{ color: accent }} className="w-[18px] h-[18px] shrink-0" />
                    )}
                  </button>
                );
              })}
            </>
          )}
        </div>

        <div className="px-5 pt-2 pb-4 space-y-2 border-t border-[var(--color-border)]">
          <button
            type="button"
            onClick={() => {
              onDismiss();
              onRequestCreateProject();
            }}
            className="w-full min-h-[44px] rounded-xl border border-[var(--color-border)] hover:bg-[var(--color-surface-variant)] text-sm font-medium text-[var(--color-primary)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create New Project
          </button>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// -----------------------------------------------------------------------------
// Delete Project Dialog (matches Android DeleteProjectDialog)
// -----------------------------------------------------------------------------

interface DeleteProjectDialogProps {
  project: Project;
  onDismiss: () => void;
  onConfirmDelete: (deleteConversations: boolean) => void;
}

export function DeleteProjectDialog({
  project,
  onDismiss,
  onConfirmDelete,
}: DeleteProjectDialogProps) {
  const [alsoDeleteChats, setAlsoDeleteChats] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Delete Project"
      onClick={onDismiss}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] rounded-[24px] bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] p-5 shadow-2xl"
      >
        <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-[#EDF4F0]">
          Delete Project?
        </h3>
        <p className="mt-2.5 text-sm text-[#475569] dark:text-[#94A8A0] leading-relaxed">
          Delete &ldquo;{project.name}&rdquo; and its uploaded project reference files? By default, all conversations inside this project are safely preserved in your general chat history.
        </p>

        <label className="mt-4 flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FEF2F2]/70 dark:bg-[#2A1417]/60 border border-[#FCA5A5]/60 dark:border-[#7F1D1D]/60 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={alsoDeleteChats}
            onChange={(e) => setAlsoDeleteChats(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[#DC2626] shrink-0 cursor-pointer"
          />
          <span className="text-sm text-[#DC2626] dark:text-[#F87171] leading-snug">
            Also permanently delete conversations inside this project
          </span>
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirmDelete(alsoDeleteChats);
              onDismiss();
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Delete Project
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// -----------------------------------------------------------------------------
// Reusable Rename & Delete Conversation Dialogs
// -----------------------------------------------------------------------------

interface RenameConversationDialogProps {
  conversation: Conversation;
  onDismiss: () => void;
  onSave: (newTitle: string) => void;
}

export function RenameConversationDialog({
  conversation,
  onDismiss,
  onSave,
}: RenameConversationDialogProps) {
  const [draft, setDraft] = useState(conversation.title);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Rename Conversation"
      onClick={onDismiss}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) {
            onSave(draft.trim());
            onDismiss();
          }
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] rounded-[24px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 shadow-2xl"
      >
        <h3 className="font-display text-base font-bold text-[var(--color-text-primary)]">
          Rename Conversation
        </h3>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Conversation title"
          autoFocus
          className="mt-3 w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/40"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!draft.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--color-primary)] hover:opacity-95 text-[var(--color-on-primary)] text-sm font-semibold disabled:opacity-40 transition-opacity cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

interface DeleteConversationDialogProps {
  conversation: Conversation;
  onDismiss: () => void;
  onConfirmDelete: () => void;
}

export function DeleteConversationDialog({
  conversation,
  onDismiss,
  onConfirmDelete,
}: DeleteConversationDialogProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Delete Conversation"
      onClick={onDismiss}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] rounded-[24px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 shadow-2xl"
      >
        <h3 className="font-display text-base font-bold text-[var(--color-text-primary)]">
          Delete Conversation?
        </h3>
        <p className="mt-2 reading-body-sm text-[var(--color-text-secondary)]">
          &ldquo;{conversation.title}&rdquo; will be permanently erased from local device storage. Deleted chats cannot be recovered.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirmDelete();
              onDismiss();
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Delete
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
