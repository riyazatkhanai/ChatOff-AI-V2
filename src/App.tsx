import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Home, Menu, Settings } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { ChatoffLogo } from './components/BrandMark';
import { ChatView } from './components/ChatView';
import { HistoryScreen } from './components/HistoryScreen';
import { HomeScreen } from './components/HomeScreen';
import { ProjectWorkspaceScreen } from './components/ProjectWorkspaceScreen';
import { SettingsView } from './components/SettingsView';
import { SidebarDrawer } from './components/SidebarDrawer';
import { StudentLearningZoneDashboard } from './components/StudentLearningZoneDashboard';
import {
  StudentLearningZoneModuleScreen,
  type StudentZoneReopenTarget,
  type StudyNotesGeneratedSession,
} from './components/StudentLearningZoneModuleScreens';
import { listSavedStudyNotes } from './services/studentNotesStorage';
import type { LearningHistoryEntry } from './services/studentZoneEngine';
import { TeacherToolkitDashboard } from './components/TeacherToolkitDashboard';
import { TeacherToolkitModuleScreen } from './components/TeacherToolkitModuleScreens';
import { START_NEW_CHAT_OPTION } from './data/subjects';
import {
  createDefaultQuizTestForm,
  createDefaultStudyNotesForm,
  type QuizTestFormState,
  type StudyNotesFormState,
  type ValidatedQuizTestConfig,
  type ValidatedStudyNotesConfig,
} from './data/studentLearningZone';
import { CHATOFF_ERROR_MESSAGES, sanitizeStudentFacingError } from './services/chatoffBranding';
import { prepareTurnMultimodalPayload } from './services/documentAttachmentService';
import { sanitizeVisualResponse } from './services/educationalVisualEngine';
import { geminiClient, type ChatRequestContext } from './services/geminiClient';
import { localDb } from './services/localDb';
import {
  areScreensEqual,
  extractScreenFromHistoryState,
  parseScreenFromHash,
  resolveInitialScreen,
  screenToHash,
  syncScreenToHistory,
} from './services/navigationHistory';
import { retrieveRelevantProjectContext } from './services/projectContextRetriever';
import { buildRegenerateAsDocumentPrompt } from './services/structuredDocument';
import { TEXT_SCALE_MULTIPLIERS } from './theme/tokens';
import type {
  AppScreen,
  ChatAttachment,
  ChatMessage,
  Conversation,
  DocumentChunk,
  GeminiServiceStatus,
  MainTab,
  Project,
  ProjectInput,
  SubjectDefinition,
  TextScale,
  ThemeMode,
  UserSettings,
} from './types/chat';

const SETTINGS_STORAGE_KEY = 'chatoff_ai_settings_v1';
const ROUTE_STORAGE_KEY = 'chatoff_ai_route_v2';

function loadInitialSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserSettings>;
      return {
        theme:
          parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
            ? parsed.theme
            : 'system',
        textScale:
          parsed.textScale === 'small' ||
          parsed.textScale === 'standard' ||
          parsed.textScale === 'large'
            ? parsed.textScale
            : 'standard',
      };
    }
  } catch {
    // Fallback to defaults if localStorage is unavailable
  }
  return { theme: 'system', textScale: 'standard' };
}

/**
 * Restores route safely from browser History state, URL hash, or sessionStorage
 * with legacy tab mapping ("subjects" -> "home", "chats" -> "history"),
 * matching Android AppRoutePersistence.
 */
function loadInitialScreen(): AppScreen {
  try {
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    const historyState = typeof window !== 'undefined' ? window.history.state : null;
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(ROUTE_STORAGE_KEY) : null;
    return resolveInitialScreen(hash, historyState, raw);
  } catch {
    return { type: 'tab', tab: 'home' };
  }
}

export default function App() {
  const [settings, setSettings] = useState<UserSettings>(loadInitialSettings);
  const [screen, setScreen] = useState<AppScreen>(loadInitialScreen);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectFiles, setActiveProjectFiles] = useState<ChatAttachment[]>([]);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [filteredConversations, setFilteredConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isHydrated, setIsHydrated] = useState(false);

  // Student Learning Zone form & Phase 2 generated Study Notes session state
  const [studyNotesForm, setStudyNotesForm] = useState<StudyNotesFormState>(
    createDefaultStudyNotesForm
  );
  const [submittedStudyNotesConfig, setSubmittedStudyNotesConfig] =
    useState<ValidatedStudyNotesConfig | null>(null);
  const [studyNotesSession, setStudyNotesSession] =
    useState<StudyNotesGeneratedSession | null>(null);
  const [quizTestForm, setQuizTestForm] = useState<QuizTestFormState>(createDefaultQuizTestForm);
  const [submittedQuizTestConfig, setSubmittedQuizTestConfig] =
    useState<ValidatedQuizTestConfig | null>(null);
  const [studentZoneReopenTarget, setStudentZoneReopenTarget] =
    useState<StudentZoneReopenTarget | null>(null);

  const [activeMessages, setActiveMessages] = useState<ChatMessage[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [serviceStatus, setServiceStatus] = useState<GeminiServiceStatus>({ kind: 'checking' });
  const voiceSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const savedVoiceTurnIdsRef = useRef<Set<string>>(new Set());
  const activeConversationIdRef = useRef<string | null>(null);
  const screenRef = useRef<AppScreen>(screen);
  screenRef.current = screen;

  // Centralized navigation helper synced with window.history and hash fallback
  const navigateTo = useCallback(
    (nextScreen: AppScreen, options?: { replace?: boolean }) => {
      const replace = options?.replace ?? false;
      if (!replace && areScreensEqual(screenRef.current, nextScreen)) {
        return;
      }
      screenRef.current = nextScreen;
      setScreen(nextScreen);
      if (typeof window !== 'undefined') {
        try {
          window.scrollTo({ top: 0, behavior: 'auto' });
        } catch {
          // Ignore scroll errors in non-browser environments
        }
        try {
          if (window.history) {
            syncScreenToHistory(window.history, nextScreen, replace ? 'replace' : 'push');
          }
        } catch {
          // Fallback to hash navigation in sandboxed iframes where pushState is restricted
          try {
            const nextHash = screenToHash(nextScreen);
            if (window.location.hash !== nextHash) {
              window.location.hash = nextHash;
            }
          } catch {
            // Ignore restricted location errors
          }
        }
      }
    },
    []
  );

  // Seed initial History entry once without adding duplicate entries
  useEffect(() => {
    try {
      syncScreenToHistory(window.history, screenRef.current, 'replace');
    } catch {
      // Ignore
    }
  }, []);

  // Listen for browser Back / Forward navigation (popstate + hashchange)
  useEffect(() => {
    const applyBrowserRoute = (next: AppScreen) => {
      if (areScreensEqual(screenRef.current, next)) {
        return;
      }
      if (screenRef.current.type === 'chat') {
        geminiClient.cancel();
        setIsGenerating(false);
      }
      setDrawerOpen(false);
      screenRef.current = next;
      setScreen(next);
      try {
        window.scrollTo({ top: 0, behavior: 'auto' });
      } catch {
        // Ignore
      }
    };

    const handlePopState = (event: PopStateEvent) => {
      const next =
        extractScreenFromHistoryState(event.state) ??
        parseScreenFromHash(window.location.hash) ?? { type: 'tab', tab: 'home' as const };
      applyBrowserRoute(next);
    };

    const handleHashChange = () => {
      const next = parseScreenFromHash(window.location.hash);
      if (next) {
        applyBrowserRoute(next);
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  // Persist current route in sessionStorage
  useEffect(() => {
    try {
      sessionStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(screen));
    } catch {
      // ignore
    }
  }, [screen]);

  // Sync Light / Dark / System theme
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && mediaQuery.matches);
      document.documentElement.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [settings]);

  // Sync reading text scale CSS variable (canonical Android Type.kt multipliers)
  useEffect(() => {
    document.documentElement.style.setProperty(
      '--chat-text-scale',
      String(TEXT_SCALE_MULTIPLIERS[settings.textScale])
    );
  }, [settings.textScale]);

  const refreshServiceStatus = useCallback(async () => {
    setServiceStatus({ kind: 'checking' });
    const status = await geminiClient.checkHealth();
    setServiceStatus(status);
  }, []);

  // Monitor real online/offline state
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void refreshServiceStatus();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setServiceStatus({ kind: 'offline' });
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshServiceStatus]);

  const refreshAllData = useCallback(
    async (query = searchQuery) => {
      const [allConvs, allProjects] = await Promise.all([
        localDb.listConversations(),
        localDb.listProjects(),
      ]);
      setConversations(allConvs);
      setProjects(allProjects);
      if (query.trim()) {
        const hits = await localDb.searchConversations(query);
        setFilteredConversations(hits);
      } else {
        setFilteredConversations(allConvs);
      }
    },
    [searchQuery]
  );

  // Boot: safe v1->v2 IndexedDB migration, recover interrupted messages, load projects & chats
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await localDb.normalizeLegacySubjectIds();
      await localDb.recoverInterruptedGenerations();
      if (cancelled) return;
      const [allConvs, allProjects] = await Promise.all([
        localDb.listConversations(),
        localDb.listProjects(),
      ]);
      if (cancelled) return;
      setConversations(allConvs);
      setFilteredConversations(allConvs);
      setProjects(allProjects);
      setIsHydrated(true);
      await refreshServiceStatus();
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshServiceStatus]);

  // Update search results whenever searchQuery changes
  useEffect(() => {
    let active = true;
    (async () => {
      const hits = await localDb.searchConversations(searchQuery);
      if (active) setFilteredConversations(hits);
    })();
    return () => {
      active = false;
    };
  }, [searchQuery]);

  // Active route derived models
  const activeConversationId = screen.type === 'chat' ? screen.conversationId : null;
  const activeConversation = activeConversationId
    ? conversations.find((c) => c.id === activeConversationId) ?? null
    : null;

  const activeProjectId = screen.type === 'project' ? screen.projectId : null;
  const activeProject = activeProjectId
    ? projects.find((p) => p.id === activeProjectId) ?? null
    : null;

  const activeProjectConversations = useMemo(
    () =>
      activeProjectId
        ? conversations.filter((c) => c.projectId === activeProjectId)
        : [],
    [conversations, activeProjectId]
  );

  activeConversationIdRef.current = activeConversationId;

  // Guard stale restored chat/project route if item was deleted
  useEffect(() => {
    if (!isHydrated) return;
    if (screen.type === 'chat' && !activeConversation) {
      navigateTo({ type: 'tab', tab: 'home' }, { replace: true });
    } else if (screen.type === 'project' && !activeProject) {
      navigateTo({ type: 'tab', tab: 'home' }, { replace: true });
    }
  }, [isHydrated, screen, activeConversation, activeProject, navigateTo]);

  // Load messages when opening a chat conversation
  useEffect(() => {
    if (!activeConversationId) {
      setActiveMessages([]);
      return;
    }
    let mounted = true;
    localDb.getMessages(activeConversationId).then((msgs) => {
      if (mounted) setActiveMessages(msgs);
    });
    return () => {
      mounted = false;
    };
  }, [activeConversationId]);

  // Load project reference files when opening a project workspace
  useEffect(() => {
    if (!activeProjectId) {
      setActiveProjectFiles([]);
      return;
    }
    let mounted = true;
    localDb.listProjectFiles(activeProjectId).then((files) => {
      if (mounted) setActiveProjectFiles(files);
    });
    return () => {
      mounted = false;
    };
  }, [activeProjectId]);

  // ---------------------------------------------------------------------------
  // Conversation & Project Handlers
  // ---------------------------------------------------------------------------

  const startConversation = async (subject: SubjectDefinition, projectId: string | null) => {
    if (isGenerating) {
      geminiClient.cancel();
      setIsGenerating(false);
    }
    const defaultTitle = subject.isGeneralAssistant
      ? 'Start New Chat'
      : `${subject.name} Session`;
    const created = await localDb.createConversation(subject.id, defaultTitle, projectId);
    await refreshAllData();
    setActiveMessages([]);
    navigateTo({ type: 'chat', conversationId: created.id });
  };

  const handleSelectSubject = async (subject: SubjectDefinition) => {
    await startConversation(subject, null);
  };

  const handleStartNewChatInProject = async (projectId: string, subject: SubjectDefinition) => {
    await startConversation(subject, projectId);
  };

  const handleOpenConversation = (conversationId: string) => {
    if (isGenerating) {
      geminiClient.cancel();
      setIsGenerating(false);
    }
    navigateTo({ type: 'chat', conversationId });
  };

  const handleOpenProject = (projectId: string) => {
    if (isGenerating) {
      geminiClient.cancel();
      setIsGenerating(false);
    }
    navigateTo({ type: 'project', projectId });
  };

  const handleCreateProject = async (
    input: ProjectInput,
    openAfterCreate = false
  ): Promise<Project> => {
    const created = await localDb.createProject(input);
    await refreshAllData();
    if (openAfterCreate) {
      navigateTo({ type: 'project', projectId: created.id });
    }
    return created;
  };

  const handleUpdateProject = async (projectId: string, input: ProjectInput) => {
    await localDb.updateProject(projectId, input);
    await refreshAllData();
  };

  const handleDeleteProject = async (projectId: string, deleteConversations: boolean) => {
    if (activeConversation?.projectId === projectId && deleteConversations) {
      geminiClient.cancel();
      setIsGenerating(false);
      navigateTo({ type: 'tab', tab: 'home' }, { replace: true });
    }
    await localDb.deleteProject(projectId, deleteConversations);
    await refreshAllData();
    if (activeProjectId === projectId) {
      navigateTo({ type: 'tab', tab: 'home' }, { replace: true });
    }
  };

  const handleSaveProjectFile = async (
    projectId: string,
    attachment: ChatAttachment,
    chunks: DocumentChunk[]
  ) => {
    await localDb.saveProjectReferenceFile(
      { ...attachment, projectId, conversationId: null, messageId: null },
      chunks.map((c) => ({ ...c, projectId }))
    );
    if (activeProjectId === projectId) {
      const refreshedFiles = await localDb.listProjectFiles(projectId);
      setActiveProjectFiles(refreshedFiles);
    }
    await refreshAllData();
  };

  const handleDeleteProjectFile = async (projectId: string, attachmentId: string) => {
    await localDb.deleteProjectReferenceFile(attachmentId);
    if (activeProjectId === projectId) {
      const refreshedFiles = await localDb.listProjectFiles(projectId);
      setActiveProjectFiles(refreshedFiles);
    }
    await refreshAllData();
  };

  const handleMoveConversationToProject = async (
    conversationId: string,
    projectId: string | null
  ) => {
    await localDb.moveConversationToProject(conversationId, projectId);
    await refreshAllData();
  };

  const handleRenameConversation = async (id: string, title: string) => {
    await localDb.renameConversation(id, title);
    await refreshAllData();
  };

  const handleDeleteConversation = async (id: string) => {
    if (activeConversationId === id) {
      geminiClient.cancel();
      setIsGenerating(false);
      navigateTo({ type: 'tab', tab: 'home' }, { replace: true });
    }
    await localDb.deleteConversation(id);
    await refreshAllData();
  };

  const handleClearAllChats = async () => {
    geminiClient.cancel();
    setIsGenerating(false);
    await localDb.clearAllConversations();
    setActiveMessages([]);
    await refreshAllData('');
    setSearchQuery('');
  };

  // ---------------------------------------------------------------------------
  // Gemini Streaming & Voice Persistence
  // ---------------------------------------------------------------------------

  const runGeminiGeneration = async (
    conversation: Conversation,
    priorHistory: ChatMessage[],
    userPrompt: string,
    attachments: ReadonlyArray<ChatAttachment> = []
  ) => {
    const assistantMsg = await localDb.createAssistantPlaceholder(conversation.id);
    setActiveMessages((prev) => [...prev, assistantMsg]);

    if (!navigator.onLine) {
      await localDb.updateMessage(
        conversation.id,
        assistantMsg.id,
        'Please connect to the internet to use CHATOFF AI.',
        'error'
      );
      const updated = await localDb.getMessages(conversation.id);
      setActiveMessages(updated);
      await refreshAllData();
      return;
    }

    setIsGenerating(true);
    let lastSavedLen = 0;

    try {
      // Always resolve the latest persisted conversation record so moving/removing a chat
      // from a project immediately updates or clears project context on the next request.
      const freshConv = (await localDb.getConversation(conversation.id)) ?? conversation;
      const contextAccumulator: ChatRequestContext = {};
      let hasContext = false;
      let activeProjectFilesForConv: ChatAttachment[] = [];

      // 1. Strict project-scoped instructions & reference file retrieval
      // General conversations (projectId === null) NEVER receive project reference context.
      if (freshConv.projectId) {
        const linkedProjectId = freshConv.projectId;
        const [project, files, chunks] = await Promise.all([
          localDb.getProject(linkedProjectId),
          localDb.listProjectFiles(linkedProjectId),
          localDb.listProjectChunks(linkedProjectId),
        ]);

        if (project) {
          activeProjectFilesForConv = files;
          const projectInstructions = project.instructions.trim() || null;
          const retrievalQuery =
            userPrompt.trim() ||
            attachments
              .map((att) => att.fileName)
              .join(' ')
              .trim();
          const projectRetrievedContext =
            retrieveRelevantProjectContext(retrievalQuery, files, chunks, linkedProjectId) || null;

          if (projectInstructions || projectRetrievedContext) {
            contextAccumulator.projectInstructions = projectInstructions;
            contextAccumulator.projectRetrievedContext = projectRetrievedContext;
            hasContext = true;
          }
        }
      }

      // 2. Load conversation-scoped attachments & document chunks for current turn + multi-turn follow-ups
      const allConvAttachments = await localDb.getAttachmentsForConversation(freshConv.id);
      const docAttachmentIds = Array.from(
        new Set([
          ...attachments.filter((a) => a.type === 'pdf' || a.type === 'docx').map((a) => a.id),
          ...allConvAttachments
            .filter((a) => a.type === 'pdf' || a.type === 'docx')
            .map((a) => a.id),
        ])
      );
      const convDocChunks =
        docAttachmentIds.length > 0
          ? await localDb.getChunksForAttachments(docAttachmentIds)
          : [];

      // 3. Assemble multimodal turn payload (direct images, scanned PDF page renders, DOCX embedded images,
      // current-turn PDF/DOCX text, follow-up conversation document chunks, and Phase 4 attachmentType flags)
      const multimodal = await prepareTurnMultimodalPayload(
        attachments,
        allConvAttachments,
        convDocChunks,
        userPrompt,
        activeProjectFilesForConv
      );

      if (multimodal.images.length > 0) {
        contextAccumulator.images = multimodal.images;
        hasContext = true;
      }
      if (multimodal.documentContexts.length > 0) {
        contextAccumulator.documentContexts = multimodal.documentContexts;
        hasContext = true;
      }
      if (multimodal.conversationRetrievedContext) {
        contextAccumulator.conversationRetrievedContext = multimodal.conversationRetrievedContext;
        hasContext = true;
      }
      if (multimodal.attachmentTypes.length > 0) {
        contextAccumulator.attachmentTypes = multimodal.attachmentTypes;
        hasContext = true;
      }

      const requestContext = hasContext ? contextAccumulator : undefined;

      const result = await geminiClient.streamChat(
        freshConv.subjectId,
        priorHistory,
        userPrompt,
        (partialText) => {
          const safePartial = sanitizeVisualResponse(partialText, true);
          setActiveMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsg.id ? { ...m, content: safePartial, status: 'streaming' } : m
            )
          );
          if (safePartial.length - lastSavedLen >= 28) {
            lastSavedLen = safePartial.length;
            void localDb.updateMessage(conversation.id, assistantMsg.id, safePartial, 'streaming');
          }
        },
        requestContext
      );

      const finalStatus = result.interrupted ? 'interrupted' : 'complete';
      const sanitizedFinal = sanitizeVisualResponse(result.text || '', false);
      const finalText =
        sanitizedFinal ||
        (result.interrupted ? 'Generation stopped.' : CHATOFF_ERROR_MESSAGES.empty_response);

      await localDb.updateMessage(conversation.id, assistantMsg.id, finalText, finalStatus);
      const updated = await localDb.getMessages(conversation.id);
      setActiveMessages(updated);
      await refreshAllData();
    } catch (err) {
      const errText = sanitizeStudentFacingError(err);
      await localDb.updateMessage(conversation.id, assistantMsg.id, errText, 'error');
      const updated = await localDb.getMessages(conversation.id);
      setActiveMessages(updated);
      await refreshAllData();
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendMessage = async (
    text: string,
    attachments: ChatAttachment[] = [],
    chunks: DocumentChunk[] = []
  ) => {
    if (!activeConversation || isGenerating) return;
    if (!text.trim() && attachments.length === 0) return;

    const priorHistory = await localDb.getMessages(activeConversation.id);
    const savedUser = await localDb.addUserMessage(
      activeConversation.id,
      text,
      attachments,
      chunks
    );
    setActiveMessages([...priorHistory, savedUser]);
    await refreshAllData();

    const latestConv =
      (await localDb.listConversations()).find((c) => c.id === activeConversation.id) ??
      activeConversation;
    await runGeminiGeneration(
      latestConv,
      priorHistory,
      text,
      savedUser.attachments ?? attachments
    );
  };

  const handleStopGeneration = () => {
    geminiClient.cancel();
  };

  const handleRetryLastResponse = async () => {
    if (!activeConversation || isGenerating) return;
    const currentMsgs = await localDb.getMessages(activeConversation.id);
    const lastUserIdx = [...currentMsgs].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;
    const actualUserIdx = currentMsgs.length - 1 - lastUserIdx;
    const lastUser = currentMsgs[actualUserIdx];

    const trailing = currentMsgs[currentMsgs.length - 1];
    if (trailing && trailing.role === 'assistant') {
      await localDb.deleteMessage(trailing.id);
    }

    const refreshed = await localDb.getMessages(activeConversation.id);
    setActiveMessages(refreshed);
    const priorBeforeUser = refreshed.slice(0, actualUserIdx);
    await runGeminiGeneration(
      activeConversation,
      priorBeforeUser,
      lastUser.content,
      lastUser.attachments ?? []
    );
  };

  const handleEditAndResendUserMessage = async (messageId: string, updatedText: string) => {
    if (!activeConversation || isGenerating) return;
    const edited = await localDb.editUserMessageAndTruncateAfter(
      activeConversation.id,
      messageId,
      updatedText
    );
    if (!edited) return;

    const updatedMessages = await localDb.getMessages(activeConversation.id);
    setActiveMessages(updatedMessages);
    await refreshAllData();

    const editedIdx = updatedMessages.findIndex((m) => m.id === edited.id);
    const priorBeforeEdited = editedIdx >= 0 ? updatedMessages.slice(0, editedIdx) : [];
    await runGeminiGeneration(
      activeConversation,
      priorBeforeEdited,
      edited.content,
      edited.attachments ?? []
    );
  };

  const updateTheme = (theme: ThemeMode) => setSettings((s) => ({ ...s, theme }));
  const updateTextScale = (textScale: TextScale) => setSettings((s) => ({ ...s, textScale }));

  const handleVoiceTurnFinalized = useCallback(
    (
      targetConversationId: string,
      role: 'user' | 'assistant',
      text: string,
      turnId: string
    ) => {
      const cleaned = text.trim();
      if (!targetConversationId || !cleaned) return;
      const dedupKey = `${targetConversationId}:${turnId}`;
      if (savedVoiceTurnIdsRef.current.has(dedupKey)) return;
      savedVoiceTurnIdsRef.current.add(dedupKey);
      if (savedVoiceTurnIdsRef.current.size > 500) {
        // Keep bounded memory for long-running sessions
        const oldest = savedVoiceTurnIdsRef.current.values().next().value;
        if (oldest) savedVoiceTurnIdsRef.current.delete(oldest);
      }

      voiceSaveQueueRef.current = voiceSaveQueueRef.current
        .then(async () => {
          if (role === 'user') {
            await localDb.addUserMessage(targetConversationId, cleaned);
          } else {
            await localDb.addAssistantMessage(targetConversationId, cleaned);
          }
          if (activeConversationIdRef.current === targetConversationId) {
            const updated = await localDb.getMessages(targetConversationId);
            setActiveMessages(updated);
          }
          await refreshAllData();
        })
        .catch(() => {
          // Keep queue healthy if an IndexedDB write fails
        });
    },
    [refreshAllData]
  );

  // ---------------------------------------------------------------------------
  // Responsive Application Shell:
  // - Mobile (390px) & Tablet (768px): Android-native top bar, bottom nav & slide-out drawer
  // - Desktop (1280px+ / xl): Persistent desktop sidebar, mobile bottom nav hidden
  // ---------------------------------------------------------------------------

  const activeTab: MainTab = screen.type === 'tab' ? screen.tab : 'home';

  const navItems: { id: MainTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'history', label: 'History', icon: Clock },
  ];

  const renderActiveContent = () => {
    if (screen.type === 'chat' && activeConversation) {
      return (
        <ChatView
          conversation={activeConversation}
          messages={activeMessages}
          projects={projects}
          isGenerating={isGenerating}
          serviceStatus={serviceStatus}
          isOnline={isOnline}
          onBack={() => {
            geminiClient.cancel();
            setIsGenerating(false);
            if (activeConversation.projectId) {
              navigateTo({ type: 'project', projectId: activeConversation.projectId });
            } else {
              navigateTo({ type: 'tab', tab: 'home' });
            }
          }}
          onOpenProject={handleOpenProject}
          onRenameConversation={(title) => handleRenameConversation(activeConversation.id, title)}
          onMoveConversationToProject={(projectId) =>
            handleMoveConversationToProject(activeConversation.id, projectId)
          }
          onCreateProject={(input) => handleCreateProject(input, false)}
          onSend={handleSendMessage}
          onEditAndResend={(messageId, updatedText) =>
            void handleEditAndResendUserMessage(messageId, updatedText)
          }
          onStop={handleStopGeneration}
          onRetry={handleRetryLastResponse}
          onRegenerateAsDocument={(_sourceMarkdown, titleHint) => {
            const instruction = buildRegenerateAsDocumentPrompt(titleHint);
            void handleSendMessage(instruction);
          }}
          onVoiceTurnFinalized={handleVoiceTurnFinalized}
        />
      );
    }

    if (screen.type === 'project' && activeProject) {
      return (
        <ProjectWorkspaceScreen
          project={activeProject}
          allProjects={projects}
          conversations={activeProjectConversations}
          projectFiles={activeProjectFiles}
          onBack={() => navigateTo({ type: 'tab', tab: 'home' })}
          onUpdateProject={(input) => void handleUpdateProject(activeProject.id, input)}
          onDeleteProject={(deleteConvs) => void handleDeleteProject(activeProject.id, deleteConvs)}
          onSaveProjectFile={(attachment, chunks) =>
            handleSaveProjectFile(activeProject.id, attachment, chunks)
          }
          onDeleteProjectFile={(attachmentId) =>
            handleDeleteProjectFile(activeProject.id, attachmentId)
          }
          onStartNewChatInProject={(subject) =>
            void handleStartNewChatInProject(activeProject.id, subject)
          }
          onOpenConversation={handleOpenConversation}
          onMoveConversationToProject={(convId, projId) =>
            void handleMoveConversationToProject(convId, projId)
          }
          onRenameConversation={(convId, title) => void handleRenameConversation(convId, title)}
          onDeleteConversation={(convId) => void handleDeleteConversation(convId)}
          onCreateProject={(input) => void handleCreateProject(input, false)}
        />
      );
    }

    if (screen.type === 'settings') {
      return (
        <SettingsView
          settings={settings}
          serviceStatus={serviceStatus}
          isOnline={isOnline}
          conversationCount={conversations.length}
          onBack={() => navigateTo({ type: 'tab', tab: 'home' })}
          onThemeChange={updateTheme}
          onTextScaleChange={updateTextScale}
          onRefreshStatus={() => void refreshServiceStatus()}
          onClearAllChats={handleClearAllChats}
        />
      );
    }

    if (screen.type === 'teacher_toolkit') {
      return (
        <TeacherToolkitDashboard
          onBackToHome={() => navigateTo({ type: 'tab', tab: 'home' })}
          onOpenSettings={() => navigateTo({ type: 'settings' })}
          onSelectModule={(moduleId) =>
            navigateTo({ type: 'teacher_toolkit_module', moduleId })
          }
        />
      );
    }

    if (screen.type === 'teacher_toolkit_module') {
      return (
        <TeacherToolkitModuleScreen
          key={screen.moduleId}
          moduleId={screen.moduleId}
          isOnline={isOnline}
          onBackToToolkit={() => navigateTo({ type: 'teacher_toolkit' })}
        />
      );
    }

    if (screen.type === 'student_learning_zone') {
      return (
        <StudentLearningZoneDashboard
          onBackToHome={() => navigateTo({ type: 'tab', tab: 'home' })}
          onOpenSettings={() => navigateTo({ type: 'settings' })}
          onSelectModule={(moduleId) => {
            setStudentZoneReopenTarget(null);
            navigateTo({ type: 'student_learning_zone_module', moduleId });
          }}
        />
      );
    }

    if (screen.type === 'student_learning_zone_module') {
      const handleReopenHistoryItem = (entry: LearningHistoryEntry) => {
        if (entry.kind === 'study_notes') {
          const note = listSavedStudyNotes().find((n) => n.id === entry.id);
          if (note) {
            setStudyNotesForm(note.formSnapshot);
            setSubmittedStudyNotesConfig(note.config);
            setStudyNotesSession({
              config: note.config,
              formSnapshot: note.formSnapshot,
              markdown: note.markdown,
              model: note.model,
              savedNoteId: note.id,
            });
          }
          setStudentZoneReopenTarget({ kind: 'study_notes', id: entry.id });
          navigateTo({ type: 'student_learning_zone_module', moduleId: 'study_notes' });
          return;
        }
        if (entry.kind === 'test_paper' || entry.kind === 'test_result') {
          setStudentZoneReopenTarget({ kind: entry.kind, id: entry.id });
          navigateTo({ type: 'student_learning_zone_module', moduleId: 'quiz_and_test' });
          return;
        }
        if (entry.kind === 'practice_session') {
          setStudentZoneReopenTarget({ kind: 'practice_session', id: entry.id });
          navigateTo({ type: 'student_learning_zone_module', moduleId: 'practice_zone' });
          return;
        }
        if (entry.kind === 'companion_chat') {
          setStudentZoneReopenTarget({ kind: 'companion_chat', id: entry.id });
          navigateTo({ type: 'student_learning_zone_module', moduleId: 'ai_study_companion' });
        }
      };

      return (
        <StudentLearningZoneModuleScreen
          key={`${screen.moduleId}-${studentZoneReopenTarget?.id ?? 'default'}`}
          moduleId={screen.moduleId}
          isOnline={isOnline}
          studyNotesForm={studyNotesForm}
          submittedStudyNotesConfig={submittedStudyNotesConfig}
          studyNotesSession={studyNotesSession}
          onChangeStudyNotesForm={setStudyNotesForm}
          onSubmittedStudyNotesConfigChange={setSubmittedStudyNotesConfig}
          onStudyNotesSessionChange={setStudyNotesSession}
          onResetStudyNotesForm={() => {
            setStudyNotesForm(createDefaultStudyNotesForm());
            setSubmittedStudyNotesConfig(null);
            setStudyNotesSession(null);
          }}
          quizTestForm={quizTestForm}
          submittedQuizTestConfig={submittedQuizTestConfig}
          onChangeQuizTestForm={setQuizTestForm}
          onSubmittedQuizTestConfigChange={setSubmittedQuizTestConfig}
          onResetQuizTestForm={() => {
            setQuizTestForm(createDefaultQuizTestForm());
            setSubmittedQuizTestConfig(null);
          }}
          reopenTarget={studentZoneReopenTarget}
          onReopenHistoryItem={handleReopenHistoryItem}
          onBackToDashboard={() => {
            setStudentZoneReopenTarget(null);
            navigateTo({ type: 'student_learning_zone' });
          }}
          onSelectModule={(moduleId) => {
            setStudentZoneReopenTarget(null);
            navigateTo({ type: 'student_learning_zone_module', moduleId });
          }}
        />
      );
    }

    return (
      <div className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]">
        {/* Top Bar: Hamburger Menu (mobile/tablet) — Brand / History Title — Settings Icon */}
        <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
          <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open chat sidebar"
                className="xl:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>

              {activeTab === 'home' ? (
                <button
                  type="button"
                  onClick={() => navigateTo({ type: 'tab', tab: 'home' })}
                  className="min-h-[44px] px-1 flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer rounded-xl"
                >
                  <ChatoffLogo className="w-8 h-8" />
                  <span className="font-display text-lg font-extrabold tracking-tight text-[var(--color-text-primary)]">
                    CHATOFF AI
                  </span>
                </button>
              ) : (
                <h1 className="font-display text-lg font-bold tracking-tight text-[var(--color-text-primary)] truncate px-1">
                  History
                </h1>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigateTo({ type: 'settings' })}
              aria-label="Open settings"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1">
          {activeTab === 'home' && (
            <HomeScreen
              serviceStatus={serviceStatus}
              isOnline={isOnline}
              onSelectSubject={handleSelectSubject}
              onOpenTeacherToolkit={() => navigateTo({ type: 'teacher_toolkit' })}
              onOpenStudentLearningZone={() => navigateTo({ type: 'student_learning_zone' })}
            />
          )}

          {activeTab === 'history' && (
            <HistoryScreen
              conversations={filteredConversations}
              projects={projects}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onOpenConversation={handleOpenConversation}
              onGoToHome={() => navigateTo({ type: 'tab', tab: 'home' })}
              onMoveConversationToProject={(convId, projId) =>
                void handleMoveConversationToProject(convId, projId)
              }
              onCreateProject={(input) => void handleCreateProject(input, false)}
              onRenameConversation={(convId, title) => void handleRenameConversation(convId, title)}
              onDeleteConversation={(convId) => void handleDeleteConversation(convId)}
            />
          )}
        </main>

        {/* Mobile/Tablet Bottom Navigation Bar matching Android NavigationBar: 1. Home | 2. History (hidden on desktop >= 1280px) */}
        <nav
          aria-label="Primary navigation"
          data-testid="mobile-bottom-nav"
          className="xl:hidden fixed bottom-0 left-0 right-0 z-30 min-h-[68px] pb-safe bg-[var(--color-surface)]/95 backdrop-blur-md border-t border-[var(--color-border)]"
        >
          <div className="max-w-lg mx-auto h-[68px] grid grid-cols-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo({ type: 'tab', tab: item.id })}
                  aria-current={active ? 'page' : undefined}
                  className="flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors cursor-pointer"
                >
                  <span
                    className={`w-16 h-8 rounded-full flex items-center justify-center transition-colors ${
                      active
                        ? 'bg-[var(--color-primary-container)] text-[var(--color-primary)]'
                        : 'text-[var(--color-text-secondary)]'
                    }`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.9} />
                  </span>
                  <span
                    className={`text-xs whitespace-nowrap ${
                      active
                        ? 'font-semibold text-[var(--color-primary)]'
                        : 'font-medium text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-[100dvh] flex bg-[var(--color-canvas)] text-[var(--color-text-primary)]">
        {/* Unified Persistent Desktop Sidebar (>= 1280px) + Mobile/Tablet Overlay Drawer (< 1280px) */}
        <SidebarDrawer
          open={drawerOpen}
          showPersistentDesktop
          conversations={filteredConversations}
          totalConversationCount={conversations.length}
          projects={projects}
          searchQuery={searchQuery}
          isHomeSelected={screen.type === 'tab' && activeTab === 'home'}
          isHistorySelected={screen.type === 'tab' && activeTab === 'history'}
          isSettingsSelected={screen.type === 'settings'}
          activeConversationId={activeConversationId}
          activeProjectId={activeProjectId}
          onSearchChange={setSearchQuery}
          onClose={() => setDrawerOpen(false)}
          onStartNewChat={() => void startConversation(START_NEW_CHAT_OPTION, null)}
          onNavigateHome={() => navigateTo({ type: 'tab', tab: 'home' })}
          onNavigateHistory={() => navigateTo({ type: 'tab', tab: 'history' })}
          onNavigateSettings={() => navigateTo({ type: 'settings' })}
          onSelectConversation={handleOpenConversation}
          onSelectProject={handleOpenProject}
          onCreateProject={(input, openAfterCreate) =>
            void handleCreateProject(input, openAfterCreate)
          }
          onMoveConversationToProject={(convId, projId) =>
            void handleMoveConversationToProject(convId, projId)
          }
          onRenameConversation={(convId, title) => void handleRenameConversation(convId, title)}
          onDeleteConversation={(convId) => void handleDeleteConversation(convId)}
        />

        {/* Primary Viewport Pane */}
        <div className="flex-1 min-w-0 flex flex-col">{renderActiveContent()}</div>
      </div>
    </MotionConfig>
  );
}
