import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { APPROVED_CHAT_OPTIONS, START_NEW_CHAT_OPTION, getSubjectById } from '../data/subjects';
import { ingestDocumentFile } from '../services/documentAttachmentService';
import { SUPPORTED_DOCUMENT_ACCEPT } from '../services/documentSecurityGuard';
import { formatFileSize } from '../services/imageAttachmentService';
import {
  getProjectAccentHex,
  type ChatAttachment,
  type Conversation,
  type DocumentChunk,
  type Project,
  type ProjectInput,
  type SubjectDefinition,
} from '../types/chat';
import { SubjectIcon } from './BrandMark';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { ImageLightbox, type LightboxImageItem } from './ImageLightbox';
import {
  ConversationThreeDotMenu,
  DeleteConversationDialog,
  DeleteProjectDialog,
  MoveConversationToProjectDialog,
  ProjectEditorDialog,
  ProjectIcon,
  RenameConversationDialog,
  hexToRgba,
} from './ProjectDialogs';

interface ProjectWorkspaceScreenProps {
  project: Project;
  allProjects: Project[];
  conversations: Conversation[];
  projectFiles: ChatAttachment[];
  onBack: () => void;
  onUpdateProject: (input: ProjectInput) => void;
  onDeleteProject: (deleteConversations: boolean) => void;
  onSaveProjectFile: (attachment: ChatAttachment, chunks: DocumentChunk[]) => Promise<void>;
  onDeleteProjectFile: (attachmentId: string) => Promise<void>;
  onStartNewChatInProject: (subject: SubjectDefinition) => void;
  onOpenConversation: (conversationId: string) => void;
  onMoveConversationToProject: (conversationId: string, projectId: string | null) => void;
  onRenameConversation: (conversationId: string, newTitle: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onCreateProject: (input: ProjectInput) => void;
}

interface PendingProjectUpload {
  localId: string;
  file: File;
  fileName: string;
  fileSizeBytes: number;
  status: 'processing' | 'failed';
  errorMessage?: string;
}

export function ProjectWorkspaceScreen({
  project,
  allProjects,
  conversations,
  projectFiles,
  onBack,
  onUpdateProject,
  onDeleteProject,
  onSaveProjectFile,
  onDeleteProjectFile,
  onStartNewChatInProject,
  onOpenConversation,
  onMoveConversationToProject,
  onRenameConversation,
  onDeleteConversation,
  onCreateProject,
}: ProjectWorkspaceScreenProps) {
  const accentHex = getProjectAccentHex(project.colorKey);

  const [showEditProjectDialog, setShowEditProjectDialog] = useState(false);
  const [showDeleteProjectDialog, setShowDeleteProjectDialog] = useState(false);
  const [showCreateOtherProjectDialog, setShowCreateOtherProjectDialog] = useState(false);
  const [showSubjectPickerDialog, setShowSubjectPickerDialog] = useState(false);
  const [movingTarget, setMovingTarget] = useState<Conversation | null>(null);
  const [renamingTarget, setRenamingTarget] = useState<Conversation | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<Conversation | null>(null);

  // Project Reference Files upload, preview, and delete confirmation state
  const [pendingUploads, setPendingUploads] = useState<PendingProjectUpload[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<ChatAttachment | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    items: LightboxImageItem[];
    objectUrl: string;
  } | null>(null);
  const [deletingFileTarget, setDeletingFileTarget] = useState<ChatAttachment | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeProjectIdRef = useRef(project.id);
  activeProjectIdRef.current = project.id;

  // Reset transient upload/preview state when switching projects
  useEffect(() => {
    setPendingUploads([]);
    setIsDraggingFiles(false);
    setPreviewDoc(null);
    setDeletingFileTarget(null);
    setLightboxImage((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  }, [project.id]);

  // Revoke lightbox object URL on unmount
  useEffect(() => {
    return () => {
      setLightboxImage((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return null;
      });
    };
  }, []);

  useEffect(() => {
    if (!showSubjectPickerDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSubjectPickerDialog(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSubjectPickerDialog]);

  useEffect(() => {
    if (!deletingFileTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDeletingFileTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deletingFileTarget]);

  const formatTimestamp = (ts: number) =>
    new Date(ts).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

  const processProjectFile = async (localId: string, file: File, targetProjectId: string) => {
    try {
      const { attachment, chunks } = await ingestDocumentFile(file, {
        conversationId: null,
        projectId: targetProjectId,
      });

      if (activeProjectIdRef.current !== targetProjectId) return;

      await onSaveProjectFile(attachment, chunks);

      setPendingUploads((prev) => prev.filter((item) => item.localId !== localId));
    } catch (err) {
      if (activeProjectIdRef.current !== targetProjectId) return;
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Unable to process this reference file. Please check the file format and size.';
      setPendingUploads((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                status: 'failed',
                errorMessage,
              }
            : item
        )
      );
    }
  };

  const enqueueProjectFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const targetProjectId = project.id;
    const queued: PendingProjectUpload[] = incoming.map((file, idx) => ({
      localId: `proj-upload-${Date.now()}-${idx}-${Math.random().toString(16).slice(2)}`,
      file,
      fileName: file.name || 'document',
      fileSizeBytes: file.size,
      status: 'processing',
    }));

    setPendingUploads((prev) => [...queued, ...prev]);

    for (const item of queued) {
      void processProjectFile(item.localId, item.file, targetProjectId);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueProjectFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleRetryUpload = (localId: string) => {
    const target = pendingUploads.find((u) => u.localId === localId);
    if (!target) return;
    setPendingUploads((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? { ...item, status: 'processing', errorMessage: undefined }
          : item
      )
    );
    void processProjectFile(localId, target.file, project.id);
  };

  const handleDismissUpload = (localId: string) => {
    setPendingUploads((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleOpenProjectFile = (file: ChatAttachment) => {
    if (file.type === 'image') {
      if (!file.blob) return;
      if (lightboxImage?.objectUrl) {
        URL.revokeObjectURL(lightboxImage.objectUrl);
      }
      const objectUrl = URL.createObjectURL(file.blob);
      setLightboxImage({
        objectUrl,
        items: [
          {
            id: file.id,
            src: objectUrl,
            fileName: file.fileName,
            fileSizeBytes: file.fileSizeBytes,
            width: file.width,
            height: file.height,
          },
        ],
      });
      return;
    }
    setPreviewDoc(file);
  };

  const handleCloseLightbox = () => {
    if (lightboxImage?.objectUrl) {
      URL.revokeObjectURL(lightboxImage.objectUrl);
    }
    setLightboxImage(null);
  };

  const handleSectionDragOver = (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setIsDraggingFiles(true);
  };

  const handleSectionDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDraggingFiles(false);
    }
  };

  const handleSectionDrop = (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueProjectFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]">
      {/* Project Workspace Top Bar matching Android ProjectWorkspaceTopBar */}
      <header className="sticky top-0 z-30 h-14 px-2 sm:px-4 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Home"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div
              style={{
                backgroundColor: hexToRgba(accentHex, 0.16),
                color: accentHex,
              }}
              className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
            >
              <ProjectIcon iconKey={project.iconKey} className="w-5 h-5" />
            </div>

            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-[var(--color-text-primary)] truncate">
                {project.name}
              </h1>
              <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] truncate tabular-nums">
                Project Workspace · {conversations.length}{' '}
                {conversations.length === 1 ? 'chat' : 'chats'} · {projectFiles.length}{' '}
                {projectFiles.length === 1 ? 'file' : 'files'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowEditProjectDialog(true)}
              aria-label="Edit project"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
            >
              <Pencil className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setShowDeleteProjectDialog(true)}
              aria-label="Delete project"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-error)] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1417] transition-colors cursor-pointer"
            >
              <Trash2 className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content: single-column on mobile/tablet, two-column workspace on desktop (>= 1280px) */}
      <main
        data-testid="project-workspace-layout"
        className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 pb-12 pb-safe grid grid-cols-1 xl:grid-cols-12 gap-4 xl:gap-6 items-start"
      >
        <div className="xl:col-span-5 space-y-3.5 min-w-0">
          {/* 1. Overview & Start Chat Card */}
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 space-y-3">
            {project.description && (
              <p className="reading-body text-[var(--color-text-primary)]">
                {project.description}
              </p>
            )}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onStartNewChatInProject(START_NEW_CHAT_OPTION)}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--color-primary)] hover:opacity-95 text-[var(--color-on-primary)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-[18px] h-[18px]" />
                <span>New Project Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSubjectPickerDialog(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--color-border)] hover:bg-[var(--color-surface-variant)] text-sm font-medium text-[var(--color-primary)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Pick Teacher
              </button>
            </div>
          </section>

          {/* 2. Project Instructions Card */}
          <section className="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 style={{ color: accentHex }} className="font-display text-sm font-semibold">
                Project Instructions
              </h2>
              <button
                type="button"
                onClick={() => setShowEditProjectDialog(true)}
                className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] transition-colors cursor-pointer"
              >
                {project.instructions ? 'Edit' : 'Add'}
              </button>
            </div>
            <p
              className={`mt-1 reading-body-sm whitespace-pre-wrap ${
                project.instructions
                  ? 'text-[var(--color-text-primary)]'
                  : 'text-[var(--color-text-secondary)]'
              }`}
            >
              {project.instructions ||
                'No custom project instructions yet. Add rules like "Explain at Grade 10 level with step-by-step solved numericals" to automatically guide every chat inside this project.'}
            </p>
          </section>

          {/* 3. Project Reference Files Card (full Phase 7 upload, indexing, preview, retry & delete) */}
          <section
            onDragOver={handleSectionDragOver}
            onDragLeave={handleSectionDragLeave}
            onDrop={handleSectionDrop}
            data-testid="project-reference-files-section"
            className={`rounded-2xl bg-[var(--color-surface)] border p-3.5 space-y-2.5 transition-colors ${
              isDraggingFiles
                ? 'border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]/25'
                : 'border-[var(--color-border)]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={SUPPORTED_DOCUMENT_ACCEPT}
              multiple
              onChange={handleFileInputChange}
              className="hidden"
              data-testid="project-file-input"
            />

            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                  Project Reference Files ({projectFiles.length})
                </h2>
                <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                  PDFs (20 MB), Word .docx (15 MB), and study images (10 MB) indexed exclusively for
                  this project
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                data-testid="upload-project-file-btn"
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--color-primary-container)] hover:opacity-90 text-xs font-semibold text-[var(--color-on-primary-container)] inline-flex items-center gap-1.5 transition-opacity cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Add File</span>
              </button>
            </div>

          {/* Pending / Failed Upload Queue */}
          {pendingUploads.length > 0 && (
            <div className="space-y-2" data-testid="project-pending-uploads">
              {pendingUploads.map((item) => {
                const isFailed = item.status === 'failed';
                return (
                  <div
                    key={item.localId}
                    data-testid="project-upload-row"
                    data-status={item.status}
                    className={`rounded-xl border px-3 py-2 flex items-center gap-2.5 ${
                      isFailed
                        ? 'bg-[#FEF2F2] dark:bg-[#2A1417] border-[#FCA5A5] dark:border-[#7F1D1D]'
                        : 'bg-[#F4FAF7] dark:bg-[#0B1215] border-[#D5E6DD] dark:border-[#22363D]'
                    }`}
                  >
                    <div
                      className={`shrink-0 ${
                        isFailed
                          ? 'text-[#DC2626] dark:text-[#F87171]'
                          : 'text-[#059669] dark:text-[#10B981]'
                      }`}
                    >
                      {isFailed ? (
                        <AlertCircle className="w-5 h-5" />
                      ) : (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-[#0F172A] dark:text-[#EDF4F0] truncate">
                        {item.fileName}
                      </div>
                      <div
                        className={`text-[11px] leading-snug ${
                          isFailed
                            ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                            : 'text-[#475569] dark:text-[#94A8A0]'
                        }`}
                      >
                        {isFailed
                          ? item.errorMessage || 'Failed to process file'
                          : `Validating & indexing · ${formatFileSize(item.fileSizeBytes)}`}
                      </div>
                    </div>
                    {isFailed && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRetryUpload(item.localId)}
                          aria-label={`Retry uploading ${item.fileName}`}
                          title="Retry"
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEE2E2] dark:hover:bg-[#451A1E] cursor-pointer"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDismissUpload(item.localId)}
                          aria-label={`Dismiss ${item.fileName}`}
                          title="Dismiss"
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#94A8A0] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {projectFiles.length === 0 && pendingUploads.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-[#B7D5C7] dark:border-[#2B434C] hover:border-[#059669] dark:hover:border-[#10B981] bg-[#F4FAF7]/60 dark:bg-[#0B1215]/60 px-4 py-4 text-center transition-colors cursor-pointer"
            >
              <p className="text-xs sm:text-sm font-medium text-[#0F172A] dark:text-[#EDF4F0]">
                No reference files uploaded yet
              </p>
              <p className="mt-0.5 text-[11px] sm:text-xs text-[#475569] dark:text-[#94A8A0]">
                Tap &ldquo;Add File&rdquo; or drop PDF, Word (.docx), or image files here to ground
                every chat in this project
              </p>
            </button>
          ) : (
            projectFiles.length > 0 && (
              <div className="space-y-2" data-testid="project-files-list">
                {projectFiles.map((file) => {
                  const pageNote =
                    file.pageCount > 0
                      ? ` · ${file.pageCount} ${file.pageCount === 1 ? 'page' : 'pages'}`
                      : '';
                  const typeLabel =
                    file.type === 'image'
                      ? 'Image'
                      : file.type === 'pdf'
                      ? 'PDF'
                      : 'Word (.docx)';
                  const statusLabel =
                    file.processingStatus === 'failed'
                      ? 'Error'
                      : file.type === 'pdf' && file.isScannedOrVisual
                      ? 'Scanned · Indexed'
                      : 'Indexed';
                  return (
                    <div
                      key={file.id}
                      data-testid="project-file-row"
                      className="rounded-xl bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] hover:border-[#059669]/45 dark:hover:border-[#10B981]/45 px-3 py-2 flex items-center gap-2 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenProjectFile(file)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                        aria-label={`Preview ${file.fileName}`}
                      >
                        <div style={{ color: accentHex }} className="shrink-0">
                          {file.type === 'image' ? (
                            <ImageIcon className="w-5 h-5" />
                          ) : (
                            <FileText className="w-5 h-5" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-[#0F172A] dark:text-[#EDF4F0] truncate">
                            {file.fileName}
                          </div>
                          <div className="text-[11px] text-[#475569] dark:text-[#94A8A0] tabular-nums truncate">
                            {typeLabel} · {formatFileSize(file.fileSizeBytes)}
                            {pageNote} · {statusLabel}
                          </div>
                          {file.extractionSummaryNote && (
                            <div className="text-[11px] text-[#B45309] dark:text-[#FBBF24] truncate mt-0.5">
                              {file.extractionSummaryNote}
                            </div>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenProjectFile(file)}
                          aria-label={`Open preview for ${file.fileName}`}
                          title="Preview"
                          className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingFileTarget(file)}
                          aria-label={`Delete ${file.fileName}`}
                          title="Delete reference file"
                          className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[var(--color-error)] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1417] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
          </section>
        </div>

        {/* 4. Project Chats Section (right column on desktop >= 1280px) */}
        <section className="xl:col-span-7 space-y-2.5 min-w-0">
          <h2 className="font-display reading-title font-semibold text-[var(--color-text-primary)]">
            Project Chats ({conversations.length})
          </h2>

          {conversations.length === 0 ? (
            <div className="rounded-[14px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4">
              <p className="reading-body-sm text-[var(--color-text-secondary)]">
                No chats in this project yet. Tap &ldquo;New Project Chat&rdquo; above or move any
                existing conversation into this project from its three-dot menu.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {conversations.map((conv) => {
                const subject = getSubjectById(conv.subjectId);
                return (
                  <div
                    key={conv.id}
                    className="rounded-[14px] bg-[var(--color-surface)] border border-[var(--color-border)] hover:border-[var(--color-primary)]/50 pl-3 pr-1.5 py-2.5 flex items-center gap-2 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenConversation(conv.id)}
                      className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <div
                        style={{
                          backgroundColor: hexToRgba(accentHex, 0.14),
                          color: accentHex,
                        }}
                        className="w-[38px] h-[38px] rounded-[10px] flex items-center justify-center shrink-0"
                      >
                        <SubjectIcon subjectId={conv.subjectId} className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-display reading-title font-semibold text-[var(--color-text-primary)] truncate">
                          {conv.title}
                        </div>
                        <div
                          style={{ color: accentHex }}
                          className="text-xs font-medium truncate tabular-nums"
                        >
                          {subject.name} · {formatTimestamp(conv.updatedAt)}
                        </div>
                        {conv.lastMessagePreview && (
                          <p className="mt-0.5 reading-body-sm text-[var(--color-text-secondary)] truncate">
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
        </section>
      </main>

      {/* Dialogs */}
      {showEditProjectDialog && (
        <ProjectEditorDialog
          existingProject={project}
          onDismiss={() => setShowEditProjectDialog(false)}
          onSave={(input) => {
            onUpdateProject(input);
            setShowEditProjectDialog(false);
          }}
        />
      )}

      {showDeleteProjectDialog && (
        <DeleteProjectDialog
          project={project}
          onDismiss={() => setShowDeleteProjectDialog(false)}
          onConfirmDelete={(deleteConvs) => {
            onDeleteProject(deleteConvs);
            onBack();
          }}
        />
      )}

      {showCreateOtherProjectDialog && (
        <ProjectEditorDialog
          existingProject={null}
          onDismiss={() => setShowCreateOtherProjectDialog(false)}
          onSave={(input) => {
            onCreateProject(input);
            setShowCreateOtherProjectDialog(false);
          }}
        />
      )}

      {showSubjectPickerDialog &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Start Chat in ${project.name}`}
            onClick={() => setShowSubjectPickerDialog(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] max-h-[85dvh] flex flex-col rounded-[24px] bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] shadow-2xl overflow-hidden"
            >
              <div className="px-5 pt-5 pb-3">
                <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-[#EDF4F0]">
                  Start Chat in {project.name}
                </h3>
              </div>

              <div className="px-5 pb-3 overflow-y-auto space-y-1.5">
                {APPROVED_CHAT_OPTIONS.map((subject) => (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => {
                      setShowSubjectPickerDialog(false);
                      onStartNewChatInProject(subject);
                    }}
                    className="w-full rounded-[10px] bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] hover:border-[#059669]/60 dark:hover:border-[#10B981]/60 px-3 py-2.5 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                  >
                    <SubjectIcon
                      subjectId={subject.id}
                      className="w-[18px] h-[18px] text-[#059669] dark:text-[#10B981] shrink-0"
                    />
                    <span className="text-sm font-medium text-[#0F172A] dark:text-[#EDF4F0] truncate">
                      {subject.name}
                    </span>
                  </button>
                ))}
              </div>

              <div className="px-5 py-3 border-t border-[var(--color-border)] flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowSubjectPickerDialog(false)}
                  className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Project Reference File Confirmation Dialog */}
      {deletingFileTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Delete Reference File"
            data-testid="delete-project-file-dialog"
            onClick={() => setDeletingFileTarget(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[22px] bg-[var(--color-surface)] border border-[var(--color-border)] shadow-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold text-[var(--color-text-primary)]">
                Delete Reference File?
              </h3>
              <p className="reading-body-sm text-[var(--color-text-secondary)]">
                Remove <strong className="text-[var(--color-text-primary)]">{deletingFileTarget.fileName}</strong>{' '}
                and its indexed chunks from {project.name}? Existing chat messages will stay intact.
              </p>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingFileTarget(null)}
                  className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-delete-project-file-btn"
                  onClick={() => {
                    const targetId = deletingFileTarget.id;
                    setDeletingFileTarget(null);
                    void onDeleteProjectFile(targetId);
                  }}
                  className="min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white transition-colors cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {movingTarget && (
        <MoveConversationToProjectDialog
          conversation={movingTarget}
          projects={allProjects}
          onDismiss={() => setMovingTarget(null)}
          onSelectProject={(projectId) =>
            onMoveConversationToProject(movingTarget.id, projectId)
          }
          onRequestCreateProject={() => setShowCreateOtherProjectDialog(true)}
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

      {previewDoc && (
        <DocumentPreviewModal attachment={previewDoc} onClose={() => setPreviewDoc(null)} />
      )}

      {lightboxImage && (
        <ImageLightbox
          images={lightboxImage.items}
          initialIndex={0}
          onClose={handleCloseLightbox}
        />
      )}
    </div>
  );
}
