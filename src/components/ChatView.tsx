import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  AudioLines,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  FolderInput,
  FolderMinus,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  MoreVertical,
  Paperclip,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  SendHorizontal,
  Square,
  X,
} from 'lucide-react';
import { getSubjectById } from '../data/subjects';
import { CHATOFF_BRAND } from '../services/chatoffBranding';
import { ingestDocumentFile } from '../services/documentAttachmentService';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  SUPPORTED_DOCUMENT_ACCEPT,
} from '../services/documentSecurityGuard';
import { formatFileSize } from '../services/imageAttachmentService';
import { buildConversationExportMarkdown } from '../services/structuredDocument';
import {
  getProjectAccentHex,
  type ChatAttachment,
  type ChatMessage,
  type Conversation,
  type DocumentChunk,
  type GeminiServiceStatus,
  type Project,
  type ProjectInput,
} from '../types/chat';
import { SubjectIcon } from './BrandMark';
import { DocumentExportSheet, type DocumentExportTarget } from './DocumentExportSheet';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { ImageLightbox, type LightboxImageItem } from './ImageLightbox';
import { LiveVoiceModal } from './LiveVoiceModal';
import { DirectionalPlainText, MarkdownContent } from './MarkdownContent';
import {
  MoveConversationToProjectDialog,
  ProjectEditorDialog,
  ProjectIcon,
  RenameConversationDialog,
  hexToRgba,
} from './ProjectDialogs';

interface ChatViewProps {
  conversation: Conversation;
  messages: ChatMessage[];
  projects: Project[];
  isGenerating: boolean;
  serviceStatus: GeminiServiceStatus;
  isOnline: boolean;
  onBack: () => void;
  onOpenProject: (projectId: string) => void;
  onRenameConversation: (title: string) => void | Promise<void>;
  onMoveConversationToProject: (projectId: string | null) => void | Promise<void>;
  onCreateProject: (input: ProjectInput) => Promise<Project>;
  onSend: (text: string, attachments: ChatAttachment[], chunks: DocumentChunk[]) => void;
  onEditAndResend: (messageId: string, updatedText: string) => void;
  onStop: () => void;
  onRetry: () => void;
  onRegenerateAsDocument: (sourceMarkdown: string, titleHint: string) => void;
  onVoiceTurnFinalized: (
    conversationId: string,
    role: 'user' | 'assistant',
    text: string,
    turnId: string
  ) => void;
}

interface PendingAttachmentItem {
  localId: string;
  file: File;
  fileName: string;
  fileSizeBytes: number;
  status: 'processing' | 'ready' | 'failed';
  attachment?: ChatAttachment;
  chunks?: DocumentChunk[];
  previewUrl?: string;
  errorMessage?: string;
}

interface LightboxState {
  images: LightboxImageItem[];
  initialIndex: number;
}

function MessageImageAttachments({
  attachments,
  isUser,
  onOpenLightbox,
}: {
  attachments: ChatAttachment[];
  isUser: boolean;
  onOpenLightbox: (images: LightboxImageItem[], index: number) => void;
}) {
  const imageAttachments = useMemo(
    () => attachments.filter((att) => att.type === 'image'),
    [attachments]
  );

  const [resolvedItems, setResolvedItems] = useState<LightboxImageItem[]>([]);

  useEffect(() => {
    const createdUrls: string[] = [];
    const items: LightboxImageItem[] = [];

    for (const att of imageAttachments) {
      if (att.blob) {
        const url = URL.createObjectURL(att.blob);
        createdUrls.push(url);
        items.push({
          id: att.id,
          src: url,
          fileName: att.fileName,
          fileSizeBytes: att.fileSizeBytes,
          width: att.width,
          height: att.height,
        });
      }
    }

    setResolvedItems(items);
    return () => {
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [imageAttachments]);

  if (imageAttachments.length === 0) return null;

  const isSingle = resolvedItems.length === 1;

  return (
    <div
      data-testid="message-image-attachments"
      className={
        isSingle
          ? 'mb-2'
          : 'mb-2 grid grid-cols-2 gap-1.5'
      }
    >
      {resolvedItems.length > 0
        ? resolvedItems.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenLightbox(resolvedItems, idx)}
              aria-label={`Preview image ${item.fileName}`}
              data-testid="message-image-thumb"
              className={`group relative block overflow-hidden rounded-xl border text-left transition-transform active:scale-[0.99] cursor-pointer ${
                isUser
                  ? 'border-white/25 dark:border-[#042F21]/25 bg-black/15'
                  : 'border-[#D5E6DD] dark:border-[#22363D] bg-[#F4FAF7] dark:bg-[#0B1215]'
              } ${isSingle ? 'w-full max-w-[260px]' : 'w-full aspect-[4/3]'}`}
            >
              <img
                src={item.src}
                alt={item.fileName}
                loading="lazy"
                className={
                  isSingle
                    ? 'w-full max-h-[220px] object-cover block'
                    : 'w-full h-full object-cover block'
                }
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2 py-1.5 text-[10px] text-white flex items-center justify-between gap-1.5">
                <span className="truncate font-medium">{item.fileName}</span>
                <span className="shrink-0 opacity-85">{formatFileSize(item.fileSizeBytes)}</span>
              </div>
            </button>
          ))
        : imageAttachments.map((att) => (
            <div
              key={att.id}
              className={`rounded-xl px-2.5 py-2 text-xs flex items-center gap-2 ${
                isUser
                  ? 'bg-white/15 dark:bg-black/15'
                  : 'bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D]'
              }`}
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span className="truncate">{att.fileName}</span>
              <span className="shrink-0 opacity-75">{formatFileSize(att.fileSizeBytes)}</span>
            </div>
          ))}
    </div>
  );
}

function MessageDocumentAttachments({
  attachments,
  isUser,
  onOpenDocument,
}: {
  attachments: ChatAttachment[];
  isUser: boolean;
  onOpenDocument: (att: ChatAttachment) => void;
}) {
  const docAttachments = useMemo(
    () => attachments.filter((att) => att.type === 'pdf' || att.type === 'docx'),
    [attachments]
  );

  if (docAttachments.length === 0) return null;

  return (
    <div data-testid="message-document-attachments" className="mb-2 space-y-1.5">
      {docAttachments.map((att) => {
        const typeLabel = att.type === 'pdf' ? 'PDF' : 'Word (.docx)';
        const pageLabel = att.pageCount > 0 ? ` · ${att.pageCount}p` : '';
        const scannedLabel =
          att.type === 'pdf' && att.isScannedOrVisual ? ' · Scanned' : '';
        return (
          <button
            key={att.id}
            type="button"
            onClick={() => onOpenDocument(att)}
            data-testid="message-document-card"
            aria-label={`Preview ${att.fileName}`}
            className={`w-full rounded-xl px-2.5 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
              isUser
                ? 'bg-white/15 hover:bg-white/22 dark:bg-black/15 dark:hover:bg-black/25 text-white dark:text-[#042F21]'
                : 'bg-[#F4FAF7] hover:bg-[#E7F4ED] dark:bg-[#0B1215] dark:hover:bg-[#192A30] border border-[#D5E6DD] dark:border-[#22363D] text-[#0F172A] dark:text-[#EDF4F0]'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isUser
                  ? 'bg-white/20 dark:bg-black/15'
                  : 'bg-[var(--color-primary-container)] text-[var(--color-primary)]'
              }`}
            >
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate">{att.fileName}</p>
              <p
                className={`text-[11px] truncate tabular-nums ${
                  isUser
                    ? 'text-white/80 dark:text-[#042F21]/75'
                    : 'text-[#475569] dark:text-[#94A8A0]'
                }`}
              >
                {typeLabel} · {formatFileSize(att.fileSizeBytes)}
                {pageLabel}
                {scannedLabel}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

export function ChatView({
  conversation,
  messages,
  projects,
  isGenerating,
  serviceStatus,
  isOnline,
  onBack,
  onOpenProject,
  onRenameConversation,
  onMoveConversationToProject,
  onCreateProject,
  onSend,
  onEditAndResend,
  onStop,
  onRetry,
  onRegenerateAsDocument,
  onVoiceTurnFinalized,
}: ChatViewProps) {
  const subject = getSubjectById(conversation.subjectId);
  const linkedProject = useMemo(
    () => (conversation.projectId ? projects.find((p) => p.id === conversation.projectId) ?? null : null),
    [conversation.projectId, projects]
  );

  // Composer, attachment & voice state
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachmentItem[]>([]);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [lightboxState, setLightboxState] = useState<LightboxState | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ChatAttachment | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Header three-dot menu & dialogs
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [showRenameDialog, setShowRenameDialog] = useState(false);
  const [showMoveProjectDialog, setShowMoveProjectDialog] = useState(false);
  const [showCreateProjectDialog, setShowCreateProjectDialog] = useState(false);
  const [exportTarget, setExportTarget] = useState<DocumentExportTarget | null>(null);

  // Edit & Resend dialog state
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [editDraft, setEditDraft] = useState('');

  // Expandable in-chat search state
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState('');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const activeConversationIdRef = useRef(conversation.id);
  const pendingAttachmentsRef = useRef<PendingAttachmentItem[]>([]);
  pendingAttachmentsRef.current = pendingAttachments;
  activeConversationIdRef.current = conversation.id;

  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  const isOffline = !isOnline || serviceStatus.kind === 'offline';

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Matching message IDs for expandable in-chat search (includes attachment file names)
  const trimmedSearchQuery = showInChatSearch ? inChatSearchQuery.trim() : '';
  const matchingMessageIds = useMemo(() => {
    if (!trimmedSearchQuery) return [] as string[];
    const lower = trimmedSearchQuery.toLowerCase();
    return messages
      .filter(
        (m) =>
          m.content.toLowerCase().includes(lower) ||
          (m.attachments?.some((att) => att.fileName.toLowerCase().includes(lower)) ?? false)
      )
      .map((m) => m.id);
  }, [messages, trimmedSearchQuery]);

  // Clamp active match index when matches change
  const safeMatchIndex =
    matchingMessageIds.length > 0
      ? ((activeMatchIndex % matchingMessageIds.length) + matchingMessageIds.length) %
        matchingMessageIds.length
      : 0;

  const activeMatchMessageId =
    matchingMessageIds.length > 0 ? matchingMessageIds[safeMatchIndex] : null;

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [trimmedSearchQuery]);

  // Scroll active search match into view
  useEffect(() => {
    if (!activeMatchMessageId) return;
    const node = messageRefs.current.get(activeMatchMessageId);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeMatchMessageId, safeMatchIndex]);

  // Auto-focus search input when opened
  useEffect(() => {
    if (showInChatSearch) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [showInChatSearch]);

  // Auto-grow composer textarea up to ~4 lines (116px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 42), 116);
    el.style.height = `${nextHeight}px`;
  }, [input]);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  useEffect(() => {
    if (!showScrollBottom && !trimmedSearchQuery) {
      scrollToBottom('auto');
    }
  }, [
    messages.length,
    messages[messages.length - 1]?.content?.length,
    showScrollBottom,
    trimmedSearchQuery,
  ]);

  const clearPendingAttachments = () => {
    for (const item of pendingAttachmentsRef.current) {
      if (item.previewUrl) {
        URL.revokeObjectURL(item.previewUrl);
      }
    }
    setPendingAttachments([]);
    setAttachmentNotice(null);
  };

  // Reset per-conversation transient state when switching conversations
  useEffect(() => {
    clearPendingAttachments();
    setLightboxState(null);
    setPreviewDoc(null);
    setIsDraggingFiles(false);
    dragDepthRef.current = 0;
    setIsVoiceOpen(false);
    setShowInChatSearch(false);
    setInChatSearchQuery('');
    setActiveMatchIndex(0);
    setMenuOpen(false);
    setEditingMessage(null);
    setEditDraft('');
    textareaRef.current?.focus();
  }, [conversation.id]);

  // Stop speech recognition & revoke object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of pendingAttachmentsRef.current) {
        if (item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup stop errors
      }
    };
  }, []);

  // Close top-bar overflow menu on outside click / Escape / scroll / resize
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuPanelRef.current?.contains(target) ||
        menuButtonRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const handleResize = () => setMenuOpen(false);

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [menuOpen]);

  // Escape key closes Edit & Resend modal
  useEffect(() => {
    if (!editingMessage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingMessage(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingMessage]);

  const handleToggleMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = menuButtonRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 252;
      const top = Math.min(window.innerHeight - 220, rect.bottom + 4);
      const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
      setMenuCoords({ top, left });
    }
    setMenuOpen(true);
  };

  const handleToggleInChatSearch = () => {
    if (showInChatSearch) {
      setShowInChatSearch(false);
      setInChatSearchQuery('');
      setActiveMatchIndex(0);
    } else {
      setShowInChatSearch(true);
    }
  };

  const handleNextSearchMatch = () => {
    if (matchingMessageIds.length === 0) return;
    setActiveMatchIndex((prev) => (prev + 1) % matchingMessageIds.length);
  };

  const handlePrevSearchMatch = () => {
    if (matchingMessageIds.length === 0) return;
    setActiveMatchIndex(
      (prev) => (prev - 1 + matchingMessageIds.length) % matchingMessageIds.length
    );
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 120);
  };

  const processPendingFile = async (localId: string, file: File, targetConversationId: string) => {
    try {
      const { attachment, chunks } = await ingestDocumentFile(file, {
        conversationId: targetConversationId,
        projectId: null,
      });

      // Discard result if user switched conversations or removed this chip while processing
      if (
        activeConversationIdRef.current !== targetConversationId ||
        !pendingAttachmentsRef.current.some((item) => item.localId === localId)
      ) {
        return;
      }

      const previewUrl =
        attachment.type === 'image' && attachment.blob
          ? URL.createObjectURL(attachment.blob)
          : undefined;

      setPendingAttachments((prev) => {
        const exists = prev.some((item) => item.localId === localId);
        if (!exists) {
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          return prev;
        }
        return prev.map((item) => {
          if (item.localId !== localId) return item;
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
          return {
            ...item,
            fileName: attachment.fileName,
            fileSizeBytes: attachment.fileSizeBytes,
            status: 'ready',
            attachment,
            chunks,
            previewUrl,
            errorMessage: undefined,
          };
        });
      });
    } catch (err) {
      if (activeConversationIdRef.current !== targetConversationId) return;
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Unable to attach this file. Supported formats: JPG, PNG, WEBP (10 MB), PDF (20 MB), DOCX (15 MB).';
      setPendingAttachments((prev) =>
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

  const enqueueSelectedFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const currentCount = pendingAttachmentsRef.current.length;
    const availableSlots = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - currentCount);

    if (availableSlots === 0) {
      setAttachmentNotice(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`);
      return;
    }

    const accepted = incoming.slice(0, availableSlots);
    if (incoming.length > availableSlots) {
      setAttachmentNotice(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`);
    } else {
      setAttachmentNotice(null);
    }

    const targetConversationId = conversation.id;
    const newItems: PendingAttachmentItem[] = accepted.map((file, idx) => ({
      localId: `pending-${Date.now()}-${idx}-${Math.random().toString(16).slice(2)}`,
      file,
      fileName: file.name || 'file',
      fileSizeBytes: file.size,
      status: 'processing',
    }));

    setPendingAttachments((prev) => [...prev, ...newItems]);

    for (const item of newItems) {
      void processPendingFile(item.localId, item.file, targetConversationId);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueSelectedFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleRemovePendingAttachment = (localId: string) => {
    setPendingAttachments((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.localId !== localId);
    });
    setAttachmentNotice(null);
  };

  const handleRetryPendingAttachment = (localId: string) => {
    const target = pendingAttachmentsRef.current.find((item) => item.localId === localId);
    if (!target) return;
    setAttachmentNotice(null);
    setPendingAttachments((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? { ...item, status: 'processing', errorMessage: undefined }
          : item
      )
    );
    void processPendingFile(localId, target.file, conversation.id);
  };

  const handleOpenPendingLightbox = (localId: string) => {
    const readyItems: LightboxImageItem[] = [];
    let clickedIndex = 0;
    for (const item of pendingAttachments) {
      if (item.status === 'ready' && item.previewUrl && item.attachment?.type === 'image') {
        if (item.localId === localId) {
          clickedIndex = readyItems.length;
        }
        readyItems.push({
          id: item.attachment.id,
          src: item.previewUrl,
          fileName: item.attachment.fileName,
          fileSizeBytes: item.attachment.fileSizeBytes,
          width: item.attachment.width,
          height: item.attachment.height,
        });
      }
    }
    if (readyItems.length > 0) {
      setLightboxState({ images: readyItems, initialIndex: clickedIndex });
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    if (isGenerating) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueSelectedFiles(e.dataTransfer.files);
    }
  };

  const readyItems = useMemo(
    () =>
      pendingAttachments.filter(
        (item): item is PendingAttachmentItem & { attachment: ChatAttachment } =>
          item.status === 'ready' && Boolean(item.attachment)
      ),
    [pendingAttachments]
  );

  const readyAttachments = useMemo(() => readyItems.map((i) => i.attachment), [readyItems]);

  const hasProcessingAttachments = pendingAttachments.some((item) => item.status === 'processing');
  const canSendMessage =
    !isGenerating &&
    !hasProcessingAttachments &&
    (input.trim().length > 0 || readyAttachments.length > 0);

  const handleSend = () => {
    const trimmed = input.trim();
    if (!canSendMessage) return;
    const attachmentsToSend = readyAttachments;
    const chunksToSend = readyItems.flatMap((i) => i.chunks ?? []);
    setInput('');
    clearPendingAttachments();
    setShowScrollBottom(false);
    onSend(trimmed, attachmentsToSend, chunksToSend);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('Copied response');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('Unable to access clipboard');
    }
  };

  const handleConfirmEdit = () => {
    if (!editingMessage) return;
    const updated = editDraft.trim();
    const hasExistingAttachments = (editingMessage.attachments?.length ?? 0) > 0;
    if (!updated && !hasExistingAttachments) return;
    const targetId = editingMessage.id;
    setEditingMessage(null);
    setEditDraft('');
    setShowScrollBottom(false);
    onEditAndResend(targetId, updated);
  };

  const toggleVoiceInput = () => {
    if (!speechSupported) return;
    setVoiceNotice(null);

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const SpeechCtor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).SpeechRecognition ??
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) return;

    const recognition = new SpeechCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };

    recognition.onerror = (err) => {
      setIsListening(false);
      if (err.error === 'not-allowed') {
        setVoiceNotice('Microphone permission was denied. You can continue typing your question.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setVoiceNotice('Unable to start speech recognition in this browser.');
    }
  };

  const handleOpenLiveVoice = () => {
    if (isOffline) return;
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }
    if (isGenerating) {
      onStop();
    }
    setVoiceNotice(null);
    setIsVoiceOpen(true);
  };

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const statusLine = isOffline
    ? CHATOFF_BRAND.statusOffline
    : serviceStatus.kind === 'online'
    ? CHATOFF_BRAND.statusOnline
    : serviceStatus.kind === 'error'
    ? CHATOFF_BRAND.statusAttention
    : CHATOFF_BRAND.statusOnline;

  const projectAccentHex = linkedProject ? getProjectAccentHex(linkedProject.colorKey) : '#059669';

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex flex-col h-[100dvh] bg-[var(--color-canvas)] overflow-x-hidden"
    >
      {/* Drag-and-Drop Overlay for Images, PDFs, and Word Documents */}
      {isDraggingFiles && (
        <div
          data-testid="image-drop-overlay"
          className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#059669]/12 dark:bg-[#10B981]/14 backdrop-blur-[2px] p-4"
        >
          <div className="rounded-2xl bg-[var(--color-surface)]/95 border-2 border-dashed border-[var(--color-primary)] px-6 py-5 text-center shadow-xl max-w-xs">
            <div className="mx-auto w-11 h-11 rounded-xl bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center">
              <FileText className="w-6 h-6" />
            </div>
            <p className="mt-3 font-display text-sm font-bold text-[var(--color-text-primary)]">
              Drop files to attach
            </p>
            <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
              PDF (20 MB), Word .docx (15 MB), or JPG/PNG/WEBP (10 MB) · max{' '}
              {MAX_ATTACHMENTS_PER_MESSAGE} files
            </p>
          </div>
        </div>
      )}
      {/* Chat Top App Bar (matching Android ChatTopHeaderSection) */}
      <header className="shrink-0 h-14 px-2 sm:px-4 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-4xl mx-auto h-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBack}
              aria-label={linkedProject ? `Back to ${linkedProject.name}` : 'Back to Home'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="w-[38px] h-[38px] rounded-[11px] bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <SubjectIcon subjectId={subject.id} className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="font-display text-sm sm:text-[15px] font-bold text-[var(--color-text-primary)] truncate leading-tight">
                {subject.name}
              </h1>
              <p
                className={`text-[11px] sm:text-xs truncate leading-tight mt-0.5 ${
                  isOffline
                    ? 'text-[var(--color-error)]'
                    : 'text-[var(--color-text-secondary)]'
                }`}
              >
                {statusLine}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleInChatSearch}
              aria-label="Search messages in this chat"
              aria-expanded={showInChatSearch}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                showInChatSearch
                  ? 'bg-[var(--color-primary-container)] text-[var(--color-primary)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)]'
              }`}
            >
              <Search className="w-[19px] h-[19px]" />
            </button>

            <button
              ref={menuButtonRef}
              type="button"
              onClick={handleToggleMenu}
              aria-label="Conversation options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
            >
              <MoreVertical className="w-[19px] h-[19px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Clickable Project Workspace Context Banner (matching Android ChatScreen.kt) */}
      {linkedProject && (
        <button
          type="button"
          onClick={() => onOpenProject(linkedProject.id)}
          style={{ backgroundColor: hexToRgba(projectAccentHex, 0.1) }}
          className="shrink-0 w-full border-b border-[#D5E6DD] dark:border-[#22363D] px-3 sm:px-5 py-2 transition-opacity hover:opacity-90 cursor-pointer text-left"
        >
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span style={{ color: projectAccentHex }} className="shrink-0 flex items-center">
                <ProjectIcon iconKey={linkedProject.iconKey} className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-[13px] font-semibold text-[#0F172A] dark:text-[#EDF4F0] truncate">
                Project: {linkedProject.name}
              </span>
            </div>
            <span
              style={{ color: projectAccentHex }}
              className="text-xs font-semibold shrink-0 whitespace-nowrap"
            >
              Open Workspace
            </span>
          </div>
        </button>
      )}

      {/* Expandable In-Chat Search Bar with Match Counter & Prev/Next Navigation */}
      {showInChatSearch && (
        <div className="shrink-0 bg-white dark:bg-[#121E23] border-b border-[#D5E6DD] dark:border-[#22363D] px-3 sm:px-5 py-2">
          <div className="max-w-4xl mx-auto flex items-center gap-2">
            <div className="relative flex-1 min-w-0 flex items-center rounded-xl bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] px-3 h-10 focus-within:ring-2 focus-within:ring-[#059669]/35">
              <Search className="w-4 h-4 text-[#475569] dark:text-[#94A8A0] shrink-0 mr-2" />
              <input
                ref={searchInputRef}
                type="text"
                value={inChatSearchQuery}
                onChange={(e) => setInChatSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    handleToggleInChatSearch();
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (e.shiftKey) {
                      handlePrevSearchMatch();
                    } else {
                      handleNextSearchMatch();
                    }
                  }
                }}
                placeholder="Search messages in this chat..."
                aria-label="Search messages in this chat"
                className="flex-1 min-w-0 bg-transparent text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none"
              />
              {trimmedSearchQuery && (
                <span
                  data-testid="in-chat-search-counter"
                  className="ml-2 text-xs font-medium tabular-nums text-[var(--color-text-secondary)] shrink-0 whitespace-nowrap"
                >
                  {matchingMessageIds.length > 0
                    ? `${safeMatchIndex + 1} / ${matchingMessageIds.length}`
                    : '0 matches'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handlePrevSearchMatch}
                disabled={matchingMessageIds.length === 0}
                aria-label="Previous search match"
                className="h-11 w-11 flex items-center justify-center rounded-xl border border-[var(--color-border)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextSearchMatch}
                disabled={matchingMessageIds.length === 0}
                aria-label="Next search match"
                className="h-11 w-11 flex items-center justify-center rounded-xl border border-[var(--color-border)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleInChatSearch}
                aria-label="Close in-chat search"
                className="h-11 w-11 flex items-center justify-center rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active generation linear progress hairline */}
      {isGenerating && (
        <div
          role="progressbar"
          aria-label="Generating response"
          className="h-[3px] w-full bg-[var(--color-primary-container)] overflow-hidden shrink-0"
        >
          <div className="h-full w-2/5 bg-[var(--color-primary)] animate-pulse" />
        </div>
      )}

      {/* Offline warning bar */}
      {isOffline && (
        <div className="shrink-0 bg-[#FEF2F2] dark:bg-[#2A1417] border-b border-[#FCA5A5] dark:border-[#7F1D1D] px-4 py-2 text-xs sm:text-sm text-[#B91C1C] dark:text-[#FCA5A5]">
          <div className="max-w-4xl mx-auto">
            Please connect to the internet to use CHATOFF AI.
          </div>
        </div>
      )}

      {/* Messages Area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto px-3 sm:px-5 py-4 sm:py-5"
      >
        <div className="max-w-3xl mx-auto">
          {messages.length === 0 ? (
            /* Welcome Empty Card (matching Android ChatWelcomeEmptyCard — no Live Voice button inside) */
            <div className="my-4 sm:my-10 rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 sm:p-7">
              <div className="w-12 h-12 rounded-[14px] bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center">
                <SubjectIcon subjectId={subject.id} className="w-6 h-6" />
              </div>

              <h2 className="mt-4 font-display reading-title font-bold text-[var(--color-text-primary)]">
                {subject.headerTitle}
              </h2>
              <p className="mt-1.5 reading-body text-[var(--color-text-secondary)]">
                {subject.welcomeMessage}
              </p>

              <div className="mt-5 pt-4 border-t border-[var(--color-border)]">
                <p className="text-xs font-semibold text-[var(--color-primary)]">
                  Example Question
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setInput(subject.exampleQuestion);
                    textareaRef.current?.focus();
                  }}
                  className="mt-2 w-full min-h-[44px] text-left rounded-[14px] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] border border-[var(--color-border)] px-3.5 py-3 reading-body-sm text-[var(--color-text-primary)] transition-colors cursor-pointer"
                >
                  {subject.exampleQuestion}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pb-6">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && idx === messages.length - 1;
                const isActiveSearchMatch = activeMatchMessageId === msg.id;

                return (
                  <div
                    key={msg.id}
                    ref={(el) => {
                      if (el) {
                        messageRefs.current.set(msg.id, el);
                      } else {
                        messageRefs.current.delete(msg.id);
                      }
                    }}
                    data-message-id={msg.id}
                    data-message-role={msg.role}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`select-text transition-shadow ${
                        isUser
                          ? 'min-w-[96px] max-w-[85%] sm:max-w-[74%] rounded-[18px] rounded-br-[6px] bg-[#059669] dark:bg-[#10B981] text-white dark:text-[#042F21] px-3.5 py-3'
                          : 'w-[94%] sm:max-w-[88%] rounded-[18px] rounded-bl-[6px] bg-white dark:bg-[#121E23] text-[#0F172A] dark:text-[#EDF4F0] border border-[#D5E6DD] dark:border-[#22363D] px-4 py-3.5 sm:px-5 sm:py-4'
                      } ${
                        isActiveSearchMatch
                          ? 'ring-2 ring-[#059669] dark:ring-[#10B981] ring-offset-2 ring-offset-[#F4FAF7] dark:ring-offset-[#0B1215]'
                          : ''
                      }`}
                    >
                      {msg.attachments && msg.attachments.length > 0 && (
                        <>
                          <MessageImageAttachments
                            attachments={msg.attachments}
                            isUser={isUser}
                            onOpenLightbox={(images, initialIndex) =>
                              setLightboxState({ images, initialIndex })
                            }
                          />
                          <MessageDocumentAttachments
                            attachments={msg.attachments}
                            isUser={isUser}
                            onOpenDocument={(att) => setPreviewDoc(att)}
                          />
                        </>
                      )}

                      {isUser ? (
                        msg.content.trim().length > 0 ? (
                          <DirectionalPlainText
                            text={msg.content}
                            highlightQuery={trimmedSearchQuery || undefined}
                          />
                        ) : null
                      ) : msg.content ? (
                        <MarkdownContent
                          text={msg.content}
                          highlightQuery={trimmedSearchQuery || undefined}
                          isStreaming={msg.status === 'streaming'}
                        />
                      ) : (
                        <div className="chat-prose text-[#475569] dark:text-[#94A8A0]">
                          {msg.status === 'streaming' ? CHATOFF_BRAND.loadingThinking : ''}
                        </div>
                      )}

                      {/* Footer: Timestamp + Actions (matching Android ChatBubble) */}
                      <div
                        className={`mt-2 flex items-center gap-2 text-[11px] tabular-nums ${
                          isUser
                            ? 'justify-end text-white/80 dark:text-[#042F21]/75'
                            : 'justify-between text-[#475569] dark:text-[#94A8A0]'
                        }`}
                      >
                        <span>
                          {formatTime(msg.timestamp)}
                          {msg.status === 'streaming' && ' · Streaming'}
                          {msg.status === 'interrupted' && ' · Stopped'}
                          {msg.status === 'error' && ' · Error'}
                        </span>

                        {isUser && !isGenerating && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMessage(msg);
                              setEditDraft(msg.content);
                            }}
                            aria-label="Edit and resend"
                            title="Edit and resend"
                            className="min-h-[44px] min-w-[44px] -my-2 -mr-2 inline-flex items-center justify-center rounded-lg hover:bg-white/15 dark:hover:bg-black/10 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {!isUser && msg.content.trim().length > 0 && (
                          <div className="flex items-center gap-0.5 -my-2 -mr-2">
                            <button
                              type="button"
                              onClick={() => void handleCopy(msg.id, msg.content)}
                              aria-label="Copy response"
                              title="Copy response"
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--color-surface-variant)] text-[var(--color-text-secondary)] transition-colors cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-4 h-4 text-[var(--color-primary)]" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>

                            {msg.status === 'complete' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExportTarget({
                                    title: conversation.title,
                                    subtitle: `${subject.name} · Generated by CHATOFF AI`,
                                    markdown: msg.content,
                                    attachments: msg.attachments,
                                  })
                                }
                                aria-label="Export as Word or PDF"
                                title="Export as Word or PDF"
                                data-testid="message-export-button"
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--color-surface-variant)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors cursor-pointer"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            )}

                            {isLastAssistant && !isGenerating && (
                              <button
                                type="button"
                                onClick={onRetry}
                                aria-label="Regenerate response"
                                title="Regenerate response"
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--color-surface-variant)] text-[var(--color-text-secondary)] transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Scroll to latest FAB (scoped to chat column so it never overlaps desktop sidebar) */}
      {showScrollBottom && messages.length > 0 && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          aria-label="Scroll to latest message"
          className="absolute bottom-20 right-4 sm:right-7 z-20 h-11 w-11 rounded-full bg-[var(--color-surface)] border border-[var(--color-border)] shadow-md flex items-center justify-center text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] cursor-pointer"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}

      {/* Lightweight feedback snackbar (scoped to chat column) */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 rounded-xl bg-[#0F172A] dark:bg-[#EDF4F0] text-white dark:text-[#0B1215] px-3.5 py-2 text-xs font-medium shadow-lg pointer-events-none"
        >
          {toastMessage}
        </div>
      )}

      {/* Bottom Composer (matching Android ChatBottomComposerSection) */}
      <div className="shrink-0 bg-[var(--color-surface)] border-t border-[var(--color-border)] px-2 sm:px-4 pt-2.5 pb-safe-composer">
        <div className="max-w-3xl mx-auto">
          {/* Hidden File Input for Images, PDF, and DOCX */}
          <input
            ref={fileInputRef}
            type="file"
            accept={SUPPORTED_DOCUMENT_ACCEPT}
            multiple
            onChange={handleFileInputChange}
            className="hidden"
            data-testid="image-file-input"
          />

          {/* Attachment limit / validation notice */}
          {attachmentNotice && (
            <div
              role="alert"
              data-testid="attachment-notice"
              className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-[#FEF2F2] dark:bg-[#2A1417] border border-[#FCA5A5] dark:border-[#7F1D1D] px-3 py-1.5 text-xs text-[#B91C1C] dark:text-[#FCA5A5]"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{attachmentNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setAttachmentNotice(null)}
                aria-label="Dismiss notice"
                className="shrink-0 p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Pending Attachments Strip (matching Android PendingAttachmentChip row) */}
          {pendingAttachments.length > 0 && (
            <div
              data-testid="pending-attachments-strip"
              className="mb-2 flex items-stretch gap-2 overflow-x-auto pb-1"
            >
              {pendingAttachments.map((item) => {
                const isFailed = item.status === 'failed';
                const isProcessing = item.status === 'processing';
                const att = item.attachment;
                const isDocument = att && (att.type === 'pdf' || att.type === 'docx');
                const readyMeta = att
                  ? isDocument
                    ? `${att.type === 'pdf' ? 'PDF' : 'DOCX'} · ${formatFileSize(item.fileSizeBytes)}${
                        att.pageCount > 0 ? ` · ${att.pageCount}p` : ''
                      }${att.type === 'pdf' && att.isScannedOrVisual ? ' · Scanned' : ''}`
                    : formatFileSize(item.fileSizeBytes)
                  : formatFileSize(item.fileSizeBytes);

                return (
                  <div
                    key={item.localId}
                    data-testid="pending-attachment-chip"
                    data-status={item.status}
                    className={`shrink-0 flex items-center gap-2 rounded-xl border px-2 py-1.5 max-w-[248px] ${
                      isFailed
                        ? 'bg-[#FEF2F2] dark:bg-[#2A1417] border-[#FCA5A5] dark:border-[#7F1D1D]'
                        : 'bg-[#F4FAF7] dark:bg-[#0B1215] border-[#D5E6DD] dark:border-[#22363D]'
                    }`}
                  >
                    {/* Thumbnail / Document Icon / Status Icon */}
                    {item.status === 'ready' && item.previewUrl ? (
                      <button
                        type="button"
                        onClick={() => handleOpenPendingLightbox(item.localId)}
                        aria-label={`Preview ${item.fileName}`}
                        className="w-10 h-10 rounded-lg overflow-hidden border border-[#D5E6DD] dark:border-[#22363D] shrink-0 cursor-pointer"
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.fileName}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ) : item.status === 'ready' && isDocument && att ? (
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(att)}
                        aria-label={`Preview ${item.fileName}`}
                        className="w-10 h-10 rounded-lg bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <FileText className="w-5 h-5" />
                      </button>
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          isFailed
                            ? 'bg-[#FEE2E2] dark:bg-[#451A1E] text-[var(--color-error)]'
                            : 'bg-[var(--color-primary-container)] text-[var(--color-primary)]'
                        }`}
                      >
                        {isProcessing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <AlertCircle className="w-4 h-4" />
                        )}
                      </div>
                    )}

                    {/* File metadata / status / error */}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[#0F172A] dark:text-[#EDF4F0] truncate">
                        {item.fileName}
                      </p>
                      <p
                        className={`text-[11px] truncate ${
                          isFailed
                            ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                            : 'text-[#475569] dark:text-[#94A8A0]'
                        }`}
                        title={item.errorMessage}
                      >
                        {isProcessing
                          ? 'Validating & extracting...'
                          : isFailed
                          ? item.errorMessage || 'Failed to attach'
                          : readyMeta}
                      </p>
                    </div>

                    {/* Retry button on failed attachments */}
                    {isFailed && (
                      <button
                        type="button"
                        onClick={() => handleRetryPendingAttachment(item.localId)}
                        aria-label={`Retry attaching ${item.fileName}`}
                        title="Retry"
                        className="h-7 w-7 flex items-center justify-center rounded-lg text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEE2E2] dark:hover:bg-[#451A1E] transition-colors cursor-pointer shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Remove button */}
                    <button
                      type="button"
                      onClick={() => handleRemovePendingAttachment(item.localId)}
                      aria-label={`Remove ${item.fileName}`}
                      title="Remove attachment"
                      className="h-7 w-7 flex items-center justify-center rounded-lg text-[#475569] dark:text-[#94A8A0] hover:text-[#0F172A] dark:hover:text-[#EDF4F0] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {voiceNotice && (
            <p className="mb-1.5 text-xs text-[#B45309] dark:text-[#FBBF24]">{voiceNotice}</p>
          )}

          <div className="flex items-end gap-1 sm:gap-2">
            {/* Attach File button (matching Android ChatBottomComposerSection: PDF, DOCX, Images) */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isGenerating}
              aria-label="Attach PDF, Word document, or image"
              title={`Attach PDF (20 MB), DOCX (15 MB), or image (10 MB) · max ${MAX_ATTACHMENTS_PER_MESSAGE}`}
              className={`relative h-11 w-11 flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                readyAttachments.length > 0
                  ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)]/40 text-[var(--color-primary)]'
                  : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              <Paperclip className="w-[18px] h-[18px]" />
              {readyAttachments.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--color-primary)] text-[var(--color-on-primary)] text-[10px] font-bold flex items-center justify-center leading-none">
                  {readyAttachments.length}
                </span>
              )}
            </button>

            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoiceInput}
                aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                title={isListening ? 'Stop voice dictation' : 'Voice dictation'}
                className={`h-11 w-11 flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
                  isListening
                    ? 'bg-[#DC2626] border-[#DC2626] text-white'
                    : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {isListening ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
              </button>
            )}

            <textarea
              ref={textareaRef}
              rows={1}
              dir="auto"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                readyAttachments.length > 0
                  ? 'Ask about your attached file(s)...'
                  : subject.composerPlaceholder
              }
              aria-label={subject.composerPlaceholder}
              className="flex-1 min-w-0 min-h-[44px] max-h-[116px] resize-none overflow-y-auto rounded-[14px] bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 sm:px-3.5 py-2.5 text-sm sm:text-[15px] leading-snug text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[#059669]/35"
            />

            {/* Dedicated Real-Time Voice Conversation button in composer (matching Android ChatScreen.kt) */}
            <button
              type="button"
              onClick={handleOpenLiveVoice}
              disabled={isOffline}
              aria-label={`Start real-time voice conversation with ${subject.name}`}
              title="Real-Time Voice Conversation"
              className={`h-11 w-11 flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                isVoiceOpen
                  ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-[var(--color-on-primary)]'
                  : 'bg-[var(--color-primary-container)] border-[var(--color-primary)]/35 text-[var(--color-primary)] hover:bg-[var(--color-surface-variant)]'
              }`}
            >
              <AudioLines className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" />
            </button>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generation"
                title="Stop generation"
                className="h-11 w-11 flex items-center justify-center rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                disabled={!canSendMessage}
                aria-label="Send message"
                title="Send message"
                className="h-11 w-11 flex items-center justify-center rounded-xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
              >
                <SendHorizontal className="w-[18px] h-[18px]" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Portal-positioned Top Bar Three-Dot Menu (Rename, Move to Project, conditional Remove, Export Conversation) */}
      {menuOpen &&
        createPortal(
          <div
            ref={menuPanelRef}
            role="menu"
            style={{ top: menuCoords.top, left: menuCoords.left }}
            className="fixed z-[100] w-[252px] rounded-2xl bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] shadow-xl py-1.5 text-sm text-[#0F172A] dark:text-[#EDF4F0]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setShowRenameDialog(true);
              }}
              className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-[#E7F4ED]/80 dark:hover:bg-[#192A30] text-left cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-[#475569] dark:text-[#94A8A0] shrink-0" />
              <span>Rename Chat</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setShowMoveProjectDialog(true);
              }}
              className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-[#E7F4ED]/80 dark:hover:bg-[#192A30] text-left cursor-pointer"
            >
              <FolderInput className="w-4 h-4 text-[#059669] dark:text-[#10B981] shrink-0" />
              <span>Move to Project</span>
            </button>

            {conversation.projectId && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void onMoveConversationToProject(null);
                  showToast('Removed from project');
                }}
                className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-[#E7F4ED]/80 dark:hover:bg-[#192A30] text-left cursor-pointer"
              >
                <FolderMinus className="w-4 h-4 text-[#475569] dark:text-[#94A8A0] shrink-0" />
                <span>Remove from Project</span>
              </button>
            )}

            {messages.length > 0 && (
              <>
                <div className="my-1 border-t border-[#D5E6DD] dark:border-[#22363D]" />
                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-export-conversation"
                  onClick={() => {
                    setMenuOpen(false);
                    const transcript = buildConversationExportMarkdown(
                      conversation,
                      messages,
                      subject.name
                    );
                    const convImages = messages.flatMap((m) =>
                      (m.attachments ?? []).filter((a) => a.type === 'image')
                    );
                    setExportTarget({
                      title: conversation.title,
                      subtitle: `${subject.name} · CHATOFF AI Study Transcript`,
                      markdown: transcript,
                      attachments: convImages,
                    });
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-[#E7F4ED]/80 dark:hover:bg-[#192A30] text-left cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#059669] dark:text-[#10B981] shrink-0" />
                  <span className="truncate">Export Conversation (Word / PDF)</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}

      {/* Edit & Resend Question Modal (matching Android ChatDialogsAndSheets) */}
      {editingMessage &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-message-dialog-title"
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
            onClick={() => setEditingMessage(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] shadow-2xl p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h2
                id="edit-message-dialog-title"
                className="font-display text-lg font-bold text-[#0F172A] dark:text-[#EDF4F0]"
              >
                Edit &amp; Resend Question
              </h2>
              <p className="mt-1 text-xs text-[#475569] dark:text-[#94A8A0]">
                Updating this message replaces replies after it in this conversation.
              </p>

              <label className="mt-3 block text-xs font-medium text-[#475569] dark:text-[#94A8A0]">
                Updated question
                <textarea
                  autoFocus
                  rows={4}
                  dir="auto"
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      handleConfirmEdit();
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#EDF4F0] focus:outline-none focus:ring-2 focus:ring-[#059669]/40 resize-y"
                />
              </label>

              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMessage(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!editDraft.trim() && (editingMessage.attachments?.length ?? 0) === 0}
                  onClick={handleConfirmEdit}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  Resend
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Rename Conversation Dialog */}
      {showRenameDialog && (
        <RenameConversationDialog
          conversation={conversation}
          onDismiss={() => setShowRenameDialog(false)}
          onSave={(newTitle) => {
            setShowRenameDialog(false);
            void onRenameConversation(newTitle);
            showToast('Conversation renamed');
          }}
        />
      )}

      {/* Move to Project Dialog */}
      {showMoveProjectDialog && (
        <MoveConversationToProjectDialog
          conversation={conversation}
          projects={projects}
          onDismiss={() => setShowMoveProjectDialog(false)}
          onSelectProject={(projectId) => {
            setShowMoveProjectDialog(false);
            void onMoveConversationToProject(projectId);
            if (projectId) {
              const target = projects.find((p) => p.id === projectId);
              showToast(target ? `Moved to ${target.name}` : 'Moved to project');
            } else {
              showToast('Removed from project');
            }
          }}
          onRequestCreateProject={() => {
            setShowMoveProjectDialog(false);
            setShowCreateProjectDialog(true);
          }}
        />
      )}

      {/* Create Project Dialog triggered from Move to Project */}
      {showCreateProjectDialog && (
        <ProjectEditorDialog
          existingProject={null}
          onDismiss={() => setShowCreateProjectDialog(false)}
          onSave={async (inputData) => {
            setShowCreateProjectDialog(false);
            const created = await onCreateProject(inputData);
            await onMoveConversationToProject(created.id);
            showToast(`Moved to ${created.name}`);
          }}
        />
      )}

      {/* Real-Time Voice Sheet (Android LiveVoiceSheet.kt parity backed by Gemini Live API) */}
      <LiveVoiceModal
        open={isVoiceOpen}
        conversationId={conversation.id}
        subject={subject}
        projectId={conversation.projectId}
        projectName={linkedProject?.name ?? null}
        history={messages}
        onClose={() => setIsVoiceOpen(false)}
        onTurnFinalized={onVoiceTurnFinalized}
      />

      {/* Full-Screen Image Preview Lightbox */}
      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.initialIndex}
          onClose={() => setLightboxState(null)}
        />
      )}

      {/* PDF / DOCX Document Preview Modal */}
      {previewDoc && (
        <DocumentPreviewModal attachment={previewDoc} onClose={() => setPreviewDoc(null)} />
      )}

      {/* Professional Word & PDF Document Export Sheet (matching Android DocumentExportSheet) */}
      {exportTarget && (
        <DocumentExportSheet
          target={exportTarget}
          isGenerating={isGenerating}
          isOffline={isOffline}
          onRegenerate={onRegenerateAsDocument}
          onDismiss={() => setExportTarget(null)}
        />
      )}
    </div>
  );
}
