import { getSubjectById, normalizeSubjectId } from '../data/subjects';
import {
  normalizeProjectColorKey,
  normalizeProjectIconKey,
  type ChatAttachment,
  type ChatMessage,
  type Conversation,
  type DocumentChunk,
  type MessageStatus,
  type Project,
  type ProjectInput,
  type SubjectId,
  type TeacherToolkitInputsMap,
  type TeacherToolkitModuleId,
  type TeacherToolkitSavedItem,
} from '../types/chat';

const DB_NAME = 'ChatoffLocalDB';
const DB_VERSION = 3;
const STORE_CONVERSATIONS = 'conversations';
const STORE_MESSAGES = 'messages';
const STORE_PROJECTS = 'projects';
const STORE_ATTACHMENTS = 'attachments';
const STORE_DOCUMENT_CHUNKS = 'document_chunks';
const STORE_TEACHER_TOOLKIT = 'teacher_toolkit_items';

interface StoredProjectRecord {
  id: string;
  name: string;
  description: string;
  instructions: string;
  iconKey: string;
  colorKey: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredConversationRecord {
  id: string;
  subjectId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  lastMessagePreview: string;
  projectId?: string | null;
}

/**
 * Opens ChatoffLocalDB with safe, non-destructive v1 -> v2 upgrade:
 * - Preserves all existing v1 conversations and messages untouched.
 * - Adds projectId index on conversations when missing.
 * - Creates projects, attachments, and document_chunks object stores.
 */
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      const upgradeTx = request.transaction;

      if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
        const convStore = db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
        convStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        convStore.createIndex('subjectId', 'subjectId', { unique: false });
        convStore.createIndex('projectId', 'projectId', { unique: false });
      } else if (upgradeTx) {
        const convStore = upgradeTx.objectStore(STORE_CONVERSATIONS);
        if (!convStore.indexNames.contains('updatedAt')) {
          convStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!convStore.indexNames.contains('subjectId')) {
          convStore.createIndex('subjectId', 'subjectId', { unique: false });
        }
        if (!convStore.indexNames.contains('projectId')) {
          convStore.createIndex('projectId', 'projectId', { unique: false });
        }
      }

      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
        msgStore.createIndex('conversationId', 'conversationId', { unique: false });
        msgStore.createIndex('conversationTimestamp', ['conversationId', 'timestamp'], {
          unique: false,
        });
      }

      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const projStore = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        projStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_ATTACHMENTS)) {
        const attStore = db.createObjectStore(STORE_ATTACHMENTS, { keyPath: 'id' });
        attStore.createIndex('conversationId', 'conversationId', { unique: false });
        attStore.createIndex('messageId', 'messageId', { unique: false });
        attStore.createIndex('projectId', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_DOCUMENT_CHUNKS)) {
        const chunkStore = db.createObjectStore(STORE_DOCUMENT_CHUNKS, { keyPath: 'id' });
        chunkStore.createIndex('attachmentId', 'attachmentId', { unique: false });
        chunkStore.createIndex('projectId', 'projectId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_TEACHER_TOOLKIT)) {
        const toolkitStore = db.createObjectStore(STORE_TEACHER_TOOLKIT, { keyPath: 'id' });
        toolkitStore.createIndex('moduleId', 'moduleId', { unique: false });
        toolkitStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local IndexedDB.'));
  });
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
}

function hydrateConversation(raw: StoredConversationRecord): Conversation {
  return {
    id: raw.id,
    subjectId: normalizeSubjectId(raw.subjectId),
    title: raw.title,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    lastMessagePreview: raw.lastMessagePreview ?? '',
    projectId: raw.projectId ?? null,
  };
}

function hydrateProject(
  raw: StoredProjectRecord,
  conversationCount: number,
  fileCount: number
): Project {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description ?? '',
    instructions: raw.instructions ?? '',
    iconKey: normalizeProjectIconKey(raw.iconKey),
    colorKey: normalizeProjectColorKey(raw.colorKey),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    conversationCount,
    fileCount,
  };
}

export const localDb = {
  async recoverInterruptedGenerations(): Promise<number> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, 'readwrite');
      const store = tx.objectStore(STORE_MESSAGES);
      const req = store.getAll();
      let recovered = 0;

      req.onsuccess = () => {
        const all: ChatMessage[] = req.result ?? [];
        for (const msg of all) {
          if (msg.status === 'streaming') {
            store.put({
              ...msg,
              status: 'interrupted',
              content: msg.content.trim() || 'Generation was interrupted before completion.',
            });
            recovered += 1;
          }
        }
      };

      tx.oncomplete = () => resolve(recovered);
      tx.onerror = () => reject(tx.error);
    });
  },

  /**
   * Non-destructive, idempotent migration of legacy IndexedDB conversation records:
   * - "blank_chat" -> "start_new_chat"
   * - "english_grammar" | "english_speaking" -> "english"
   * - Ensures legacy v1 records explicitly carry projectId: null if missing
   * Preserves all conversations, titles, timestamps, previews, and linked messages intact.
   */
  async normalizeLegacySubjectIds(): Promise<number> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      const store = tx.objectStore(STORE_CONVERSATIONS);
      const req = store.getAll();
      let migrated = 0;

      req.onsuccess = () => {
        const all: StoredConversationRecord[] = req.result ?? [];
        for (const conv of all) {
          const normalized = normalizeSubjectId(conv.subjectId);
          const hasProjectIdField = Object.prototype.hasOwnProperty.call(conv, 'projectId');
          if (conv.subjectId !== normalized || !hasProjectIdField) {
            store.put({
              ...conv,
              subjectId: normalized,
              projectId: conv.projectId ?? null,
            });
            migrated += 1;
          }
        }
      };

      tx.oncomplete = () => resolve(migrated);
      tx.onerror = () => reject(tx.error);
    });
  },

  // ---------------------------------------------------------------------------
  // Projects CRUD
  // ---------------------------------------------------------------------------

  async listProjects(): Promise<Project[]> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        [STORE_PROJECTS, STORE_CONVERSATIONS, STORE_ATTACHMENTS],
        'readonly'
      );
      const projReq = tx.objectStore(STORE_PROJECTS).getAll();
      const convReq = tx.objectStore(STORE_CONVERSATIONS).getAll();
      const attReq = tx.objectStore(STORE_ATTACHMENTS).getAll();

      tx.oncomplete = () => {
        const rawProjects: StoredProjectRecord[] = projReq.result ?? [];
        const rawConvs: StoredConversationRecord[] = convReq.result ?? [];
        const rawAtts: ChatAttachment[] = attReq.result ?? [];

        const convCountByProject = new Map<string, number>();
        for (const c of rawConvs) {
          if (c.projectId) {
            convCountByProject.set(c.projectId, (convCountByProject.get(c.projectId) ?? 0) + 1);
          }
        }

        const fileCountByProject = new Map<string, number>();
        for (const a of rawAtts) {
          if (a.projectId && !a.conversationId && !a.messageId) {
            fileCountByProject.set(a.projectId, (fileCountByProject.get(a.projectId) ?? 0) + 1);
          }
        }

        const hydrated = rawProjects.map((p) =>
          hydrateProject(
            p,
            convCountByProject.get(p.id) ?? 0,
            fileCountByProject.get(p.id) ?? 0
          )
        );
        hydrated.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(hydrated);
      };

      tx.onerror = () => reject(tx.error);
    });
  },

  async createProject(input: ProjectInput): Promise<Project> {
    const cleanedName = input.name.trim();
    if (!cleanedName) {
      throw new Error('Project name cannot be empty.');
    }
    const db = await openDatabase();
    const now = Date.now();
    const record: StoredProjectRecord = {
      id: createUuid(),
      name: cleanedName,
      description: input.description.trim(),
      instructions: input.instructions.trim(),
      iconKey: normalizeProjectIconKey(input.iconKey),
      colorKey: normalizeProjectColorKey(input.colorKey),
      createdAt: now,
      updatedAt: now,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return hydrateProject(record, 0, 0);
  },

  async updateProject(projectId: string, input: ProjectInput): Promise<void> {
    const cleanedName = input.name.trim();
    if (!cleanedName) return;
    const db = await openDatabase();
    const now = Date.now();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      const store = tx.objectStore(STORE_PROJECTS);
      const req = store.get(projectId);
      req.onsuccess = () => {
        const existing: StoredProjectRecord | undefined = req.result;
        if (existing) {
          store.put({
            ...existing,
            name: cleanedName,
            description: input.description.trim(),
            instructions: input.instructions.trim(),
            iconKey: normalizeProjectIconKey(input.iconKey),
            colorKey: normalizeProjectColorKey(input.colorKey),
            updatedAt: now,
          });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  /**
   * Deletes a project workspace and its project-level reference files/chunks.
   * When deleteConversations is false (default), all conversations inside this project
   * are safely preserved in general history with projectId = null.
   */
  async deleteProject(projectId: string, deleteConversations = false): Promise<void> {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [
          STORE_PROJECTS,
          STORE_CONVERSATIONS,
          STORE_MESSAGES,
          STORE_ATTACHMENTS,
          STORE_DOCUMENT_CHUNKS,
        ],
        'readwrite'
      );

      tx.objectStore(STORE_PROJECTS).delete(projectId);

      const attStore = tx.objectStore(STORE_ATTACHMENTS);
      const chunkStore = tx.objectStore(STORE_DOCUMENT_CHUNKS);
      const chunkByAttIdx = chunkStore.index('attachmentId');

      const deleteChunksForAttachmentId = (attachmentId: string) => {
        const cReq = chunkByAttIdx.openCursor(IDBKeyRange.only(attachmentId));
        cReq.onsuccess = () => {
          const c = cReq.result;
          if (c) {
            c.delete();
            c.continue();
          }
        };
      };

      // Handle attachments linked to this project
      const attIdx = attStore.index('projectId');
      const attCursor = attIdx.openCursor(IDBKeyRange.only(projectId));
      attCursor.onsuccess = () => {
        const cursor = attCursor.result;
        if (cursor) {
          const att = cursor.value as ChatAttachment;
          const isProjectReferenceFile = !att.conversationId && !att.messageId;
          if (isProjectReferenceFile || deleteConversations) {
            deleteChunksForAttachmentId(att.id);
            cursor.delete();
          } else {
            // Preserve conversation-bound attachments when conversations are kept in History
            cursor.update({ ...att, projectId: null });
          }
          cursor.continue();
        }
      };

      // Delete project-level document chunks indexed by projectId
      const chunkIdx = chunkStore.index('projectId');
      const chunkCursor = chunkIdx.openCursor(IDBKeyRange.only(projectId));
      chunkCursor.onsuccess = () => {
        const cursor = chunkCursor.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };

      // Handle conversations belonging to this project
      const convStore = tx.objectStore(STORE_CONVERSATIONS);
      const msgStore = tx.objectStore(STORE_MESSAGES);
      const msgConvIdx = msgStore.index('conversationId');

      const allConvReq = convStore.getAll();
      allConvReq.onsuccess = () => {
        const allConvs: StoredConversationRecord[] = allConvReq.result ?? [];
        for (const conv of allConvs) {
          if (conv.projectId !== projectId) continue;

          if (deleteConversations) {
            convStore.delete(conv.id);
            const msgCursor = msgConvIdx.openCursor(IDBKeyRange.only(conv.id));
            msgCursor.onsuccess = () => {
              const c = msgCursor.result;
              if (c) {
                c.delete();
                c.continue();
              }
            };
          } else {
            convStore.put({
              ...conv,
              projectId: null,
            });
          }
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async getProject(projectId: string): Promise<Project | null> {
    if (!projectId) return null;
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        [STORE_PROJECTS, STORE_CONVERSATIONS, STORE_ATTACHMENTS],
        'readonly'
      );
      const projReq = tx.objectStore(STORE_PROJECTS).get(projectId);
      const convReq = tx.objectStore(STORE_CONVERSATIONS).getAll();
      const attReq = tx.objectStore(STORE_ATTACHMENTS).index('projectId').getAll(IDBKeyRange.only(projectId));

      tx.oncomplete = () => {
        const raw: StoredProjectRecord | undefined = projReq.result;
        if (!raw) {
          resolve(null);
          return;
        }
        const allConvs: StoredConversationRecord[] = convReq.result ?? [];
        const convCount = allConvs.filter((c) => c.projectId === projectId).length;
        const atts: ChatAttachment[] = attReq.result ?? [];
        const fileCount = atts.filter((a) => !a.conversationId && !a.messageId).length;
        resolve(hydrateProject(raw, convCount, fileCount));
      };
      tx.onerror = () => reject(tx.error);
    });
  },

  async listProjectFiles(projectId: string): Promise<ChatAttachment[]> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ATTACHMENTS, 'readonly');
      const idx = tx.objectStore(STORE_ATTACHMENTS).index('projectId');
      const req = idx.getAll(IDBKeyRange.only(projectId));
      req.onsuccess = () => {
        const all: ChatAttachment[] = req.result ?? [];
        const projectLevel = all.filter((a) => !a.conversationId && !a.messageId);
        projectLevel.sort((a, b) => b.createdAt - a.createdAt);
        resolve(projectLevel);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async listProjectChunks(projectId: string): Promise<DocumentChunk[]> {
    if (!projectId) return [];
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENT_CHUNKS, 'readonly');
      const idx = tx.objectStore(STORE_DOCUMENT_CHUNKS).index('projectId');
      const req = idx.getAll(IDBKeyRange.only(projectId));
      req.onsuccess = () => {
        const chunks: DocumentChunk[] = req.result ?? [];
        chunks.sort((a, b) => {
          if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
          return a.id.localeCompare(b.id);
        });
        resolve(chunks);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async saveProjectReferenceFile(
    attachment: ChatAttachment,
    chunks: ReadonlyArray<DocumentChunk> = []
  ): Promise<ChatAttachment> {
    if (!attachment.projectId) {
      throw new Error('Project reference file requires a valid projectId.');
    }
    const db = await openDatabase();
    const now = Date.now();
    const record: ChatAttachment = {
      ...attachment,
      id: attachment.id || createUuid(),
      conversationId: null,
      messageId: null,
      projectId: attachment.projectId,
      createdAt: attachment.createdAt || now,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_PROJECTS, STORE_ATTACHMENTS, STORE_DOCUMENT_CHUNKS],
        'readwrite'
      );
      const attStore = tx.objectStore(STORE_ATTACHMENTS);
      const chunkStore = tx.objectStore(STORE_DOCUMENT_CHUNKS);
      const projStore = tx.objectStore(STORE_PROJECTS);

      attStore.put(record);

      // Clear any previous chunks for this attachment ID (idempotent on retry)
      const oldChunks = chunkStore
        .index('attachmentId')
        .openCursor(IDBKeyRange.only(record.id));
      oldChunks.onsuccess = () => {
        const cursor = oldChunks.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        } else {
          for (const chunk of chunks) {
            chunkStore.put({
              ...chunk,
              id: chunk.id || createUuid(),
              attachmentId: record.id,
              projectId: record.projectId,
            });
          }
        }
      };

      const pReq = projStore.get(record.projectId!);
      pReq.onsuccess = () => {
        const proj: StoredProjectRecord | undefined = pReq.result;
        if (proj) {
          projStore.put({ ...proj, updatedAt: now });
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return record;
  },

  async deleteProjectReferenceFile(attachmentId: string): Promise<void> {
    if (!attachmentId) return;
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_ATTACHMENTS, STORE_DOCUMENT_CHUNKS],
        'readwrite'
      );
      tx.objectStore(STORE_ATTACHMENTS).delete(attachmentId);

      const chunkCursor = tx
        .objectStore(STORE_DOCUMENT_CHUNKS)
        .index('attachmentId')
        .openCursor(IDBKeyRange.only(attachmentId));
      chunkCursor.onsuccess = () => {
        const cursor = chunkCursor.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async getChunksForAttachments(attachmentIds: ReadonlyArray<string>): Promise<DocumentChunk[]> {
    const uniqueIds = Array.from(new Set(attachmentIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENT_CHUNKS, 'readonly');
      const idx = tx.objectStore(STORE_DOCUMENT_CHUNKS).index('attachmentId');
      const collected: DocumentChunk[] = [];

      for (const attId of uniqueIds) {
        const req = idx.getAll(IDBKeyRange.only(attId));
        req.onsuccess = () => {
          const rows: DocumentChunk[] = req.result ?? [];
          for (const row of rows) {
            collected.push(row);
          }
        };
      }

      tx.oncomplete = () => {
        collected.sort((a, b) => {
          if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
          return a.id.localeCompare(b.id);
        });
        resolve(collected);
      };
      tx.onerror = () => reject(tx.error);
    });
  },

  async getConversation(conversationId: string): Promise<Conversation | null> {
    if (!conversationId) return null;
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readonly');
      const req = tx.objectStore(STORE_CONVERSATIONS).get(conversationId);
      req.onsuccess = () => {
        const raw: StoredConversationRecord | undefined = req.result;
        resolve(raw ? hydrateConversation(raw) : null);
      };
      req.onerror = () => reject(req.error);
    });
  },

  // ---------------------------------------------------------------------------
  // Conversations CRUD
  // ---------------------------------------------------------------------------

  async listConversations(): Promise<Conversation[]> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readonly');
      const req = tx.objectStore(STORE_CONVERSATIONS).getAll();
      req.onsuccess = () => {
        const raw: StoredConversationRecord[] = req.result ?? [];
        const items = raw.map(hydrateConversation);
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async searchConversations(query: string): Promise<Conversation[]> {
    const q = query.trim().toLowerCase();
    const all = await this.listConversations();
    if (!q) return all;

    const db = await openDatabase();
    const matchingIds = new Set<string>();

    for (const conv of all) {
      const subjectName = getSubjectById(conv.subjectId).name.toLowerCase();
      if (
        conv.title.toLowerCase().includes(q) ||
        conv.lastMessagePreview.toLowerCase().includes(q) ||
        subjectName.includes(q)
      ) {
        matchingIds.add(conv.id);
      }
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, 'readonly');
      const req = tx.objectStore(STORE_MESSAGES).getAll();
      req.onsuccess = () => {
        const msgs: ChatMessage[] = req.result ?? [];
        for (const m of msgs) {
          if (m.content.toLowerCase().includes(q)) {
            matchingIds.add(m.conversationId);
          }
        }
        resolve();
      };
      req.onerror = () => reject(req.error);
    });

    return all.filter((c) => matchingIds.has(c.id));
  },

  async createConversation(
    subjectId: SubjectId,
    defaultTitle: string,
    projectId: string | null = null
  ): Promise<Conversation> {
    const db = await openDatabase();
    const now = Date.now();
    const conversation: Conversation = {
      id: createUuid(),
      subjectId,
      title: defaultTitle,
      createdAt: now,
      updatedAt: now,
      lastMessagePreview: '',
      projectId,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS, STORE_PROJECTS], 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).put(conversation);
      if (projectId) {
        const projStore = tx.objectStore(STORE_PROJECTS);
        const projReq = projStore.get(projectId);
        projReq.onsuccess = () => {
          const existing: StoredProjectRecord | undefined = projReq.result;
          if (existing) {
            projStore.put({ ...existing, updatedAt: now });
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return conversation;
  },

  async moveConversationToProject(
    conversationId: string,
    projectId: string | null
  ): Promise<void> {
    const db = await openDatabase();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_CONVERSATIONS, STORE_PROJECTS, STORE_ATTACHMENTS],
        'readwrite'
      );
      const convStore = tx.objectStore(STORE_CONVERSATIONS);
      const projStore = tx.objectStore(STORE_PROJECTS);
      const attStore = tx.objectStore(STORE_ATTACHMENTS);

      const req = convStore.get(conversationId);
      req.onsuccess = () => {
        const existing: StoredConversationRecord | undefined = req.result;
        if (!existing) return;

        convStore.put({
          ...existing,
          projectId,
        });

        // Keep conversation-bound attachment projectId in sync
        const attCursor = attStore.index('conversationId').openCursor(IDBKeyRange.only(conversationId));
        attCursor.onsuccess = () => {
          const cursor = attCursor.result;
          if (cursor) {
            const att = cursor.value as ChatAttachment;
            cursor.update({
              ...att,
              projectId,
            });
            cursor.continue();
          }
        };

        if (projectId) {
          const pReq = projStore.get(projectId);
          pReq.onsuccess = () => {
            const proj: StoredProjectRecord | undefined = pReq.result;
            if (proj) {
              projStore.put({ ...proj, updatedAt: now });
            }
          };
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async renameConversation(conversationId: string, newTitle: string): Promise<void> {
    const cleaned = newTitle.trim();
    if (!cleaned) return;
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      const store = tx.objectStore(STORE_CONVERSATIONS);
      const req = store.get(conversationId);
      req.onsuccess = () => {
        const existing: StoredConversationRecord | undefined = req.result;
        if (existing) {
          store.put({
            ...existing,
            title: cleaned,
            updatedAt: Date.now(),
            projectId: existing.projectId ?? null,
          });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteConversation(conversationId: string): Promise<void> {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_CONVERSATIONS, STORE_MESSAGES, STORE_ATTACHMENTS, STORE_DOCUMENT_CHUNKS],
        'readwrite'
      );
      tx.objectStore(STORE_CONVERSATIONS).delete(conversationId);

      const msgStore = tx.objectStore(STORE_MESSAGES);
      const idx = msgStore.index('conversationId');
      const cursorReq = idx.openCursor(IDBKeyRange.only(conversationId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };

      const attStore = tx.objectStore(STORE_ATTACHMENTS);
      const chunkByAttIdx = tx.objectStore(STORE_DOCUMENT_CHUNKS).index('attachmentId');
      const attIdx = attStore.index('conversationId');
      const attCursorReq = attIdx.openCursor(IDBKeyRange.only(conversationId));
      attCursorReq.onsuccess = () => {
        const cursor = attCursorReq.result;
        if (cursor) {
          const att = cursor.value as ChatAttachment;
          const chunkCursor = chunkByAttIdx.openCursor(IDBKeyRange.only(att.id));
          chunkCursor.onsuccess = () => {
            const c = chunkCursor.result;
            if (c) {
              c.delete();
              c.continue();
            }
          };
          cursor.delete();
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async clearAllConversations(): Promise<void> {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_CONVERSATIONS, STORE_MESSAGES, STORE_ATTACHMENTS, STORE_DOCUMENT_CHUNKS],
        'readwrite'
      );
      tx.objectStore(STORE_CONVERSATIONS).clear();
      tx.objectStore(STORE_MESSAGES).clear();

      // Remove conversation-bound attachments and their chunks while preserving project-level reference files
      const chunkByAttIdx = tx.objectStore(STORE_DOCUMENT_CHUNKS).index('attachmentId');
      const attCursor = tx.objectStore(STORE_ATTACHMENTS).openCursor();
      attCursor.onsuccess = () => {
        const cursor = attCursor.result;
        if (cursor) {
          const att = cursor.value as ChatAttachment;
          if (att.conversationId || att.messageId) {
            const chunkCursor = chunkByAttIdx.openCursor(IDBKeyRange.only(att.id));
            chunkCursor.onsuccess = () => {
              const c = chunkCursor.result;
              if (c) {
                c.delete();
                c.continue();
              }
            };
            cursor.delete();
          }
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // ---------------------------------------------------------------------------
  // Attachments Read Helpers
  // ---------------------------------------------------------------------------

  async getAttachmentsForConversation(conversationId: string): Promise<ChatAttachment[]> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ATTACHMENTS, 'readonly');
      const req = tx
        .objectStore(STORE_ATTACHMENTS)
        .index('conversationId')
        .getAll(IDBKeyRange.only(conversationId));
      req.onsuccess = () => {
        const list: ChatAttachment[] = req.result ?? [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async getAttachmentsForMessage(messageId: string): Promise<ChatAttachment[]> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ATTACHMENTS, 'readonly');
      const req = tx
        .objectStore(STORE_ATTACHMENTS)
        .index('messageId')
        .getAll(IDBKeyRange.only(messageId));
      req.onsuccess = () => {
        const list: ChatAttachment[] = req.result ?? [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  },

  // ---------------------------------------------------------------------------
  // Messages CRUD
  // ---------------------------------------------------------------------------

  async getMessages(conversationId: string): Promise<ChatMessage[]> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_MESSAGES, STORE_ATTACHMENTS], 'readonly');
      const msgReq = tx
        .objectStore(STORE_MESSAGES)
        .index('conversationId')
        .getAll(IDBKeyRange.only(conversationId));
      const attReq = tx
        .objectStore(STORE_ATTACHMENTS)
        .index('conversationId')
        .getAll(IDBKeyRange.only(conversationId));

      tx.oncomplete = () => {
        const list: ChatMessage[] = msgReq.result ?? [];
        const allAtts: ChatAttachment[] = attReq.result ?? [];
        const attsByMessage = new Map<string, ChatAttachment[]>();

        for (const att of allAtts) {
          if (!att.messageId) continue;
          const bucket = attsByMessage.get(att.messageId) ?? [];
          bucket.push(att);
          attsByMessage.set(att.messageId, bucket);
        }

        const hydrated = list.map((msg) => {
          const bound = attsByMessage.get(msg.id);
          if (!bound || bound.length === 0) {
            return msg;
          }
          bound.sort((a, b) => a.createdAt - b.createdAt);
          return {
            ...msg,
            attachments: bound,
          };
        });

        hydrated.sort((a, b) => a.timestamp - b.timestamp);
        resolve(hydrated);
      };

      tx.onerror = () => reject(tx.error);
    });
  },

  async addUserMessage(
    conversationId: string,
    content: string,
    attachments: ReadonlyArray<ChatAttachment> = [],
    chunks: ReadonlyArray<DocumentChunk> = []
  ): Promise<ChatMessage> {
    const db = await openDatabase();
    const now = Date.now();
    const trimmed = content.trim();
    const messageId = createUuid();

    const storedMessage: ChatMessage = {
      id: messageId,
      conversationId,
      role: 'user',
      content: trimmed,
      timestamp: now,
      status: 'complete',
    };

    let boundAttachments: ChatAttachment[] = [];

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_CONVERSATIONS, STORE_MESSAGES, STORE_ATTACHMENTS, STORE_DOCUMENT_CHUNKS],
        'readwrite'
      );
      const msgStore = tx.objectStore(STORE_MESSAGES);
      const convStore = tx.objectStore(STORE_CONVERSATIONS);
      const attStore = tx.objectStore(STORE_ATTACHMENTS);
      const chunkStore = tx.objectStore(STORE_DOCUMENT_CHUNKS);

      msgStore.put(storedMessage);

      const getReq = convStore.get(conversationId);
      getReq.onsuccess = () => {
        const conv: StoredConversationRecord | undefined = getReq.result;
        const activeProjectId = conv?.projectId ?? null;

        if (attachments.length > 0) {
          boundAttachments = attachments.map((att, idx) => ({
            ...att,
            id: att.id || createUuid(),
            conversationId,
            messageId,
            projectId: activeProjectId,
            processingStatus: att.processingStatus || 'ready',
            createdAt: att.createdAt || now + idx,
          }));
          for (const bound of boundAttachments) {
            attStore.put(bound);
          }

          // Store conversation-scoped document chunks with projectId = null so they stay
          // strictly scoped to their attachmentId/conversation and never bleed into project-wide files.
          if (chunks.length > 0) {
            const boundIds = new Set(boundAttachments.map((a) => a.id));
            for (const chunk of chunks) {
              if (!boundIds.has(chunk.attachmentId)) continue;
              chunkStore.put({
                ...chunk,
                id: chunk.id || createUuid(),
                projectId: null,
              });
            }
          }
        }

        if (conv) {
          const singleAtt = attachments.length === 1 ? attachments[0] : null;
          const singleLabel =
            singleAtt?.type === 'pdf'
              ? 'PDF'
              : singleAtt?.type === 'docx'
              ? 'Word'
              : 'Image';
          const fallbackPreview = singleAtt
            ? `[${singleLabel}] ${singleAtt.fileName}`
            : attachments.length > 1
            ? `[${attachments.length} Files]`
            : '';
          const previewBase = trimmed || fallbackPreview;
          const shouldAutoTitle =
            (conv.title.endsWith(' Session') ||
              conv.title === 'Start New Chat' ||
              conv.title === 'Blank Chat') &&
            previewBase.length > 0;
          convStore.put({
            ...conv,
            title: shouldAutoTitle ? previewBase.replace(/\s+/g, ' ').slice(0, 50) : conv.title,
            updatedAt: now,
            lastMessagePreview: previewBase.slice(0, 110),
            projectId: activeProjectId,
          });
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return boundAttachments.length > 0
      ? { ...storedMessage, attachments: boundAttachments }
      : storedMessage;
  },

  async addAssistantMessage(conversationId: string, content: string): Promise<ChatMessage> {
    const db = await openDatabase();
    const now = Date.now();
    const trimmed = content.trim();
    const message: ChatMessage = {
      id: createUuid(),
      conversationId,
      role: 'assistant',
      content: trimmed,
      timestamp: now,
      status: 'complete',
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readwrite');
      tx.objectStore(STORE_MESSAGES).put(message);

      const preview = trimmed.replace(/\s+/g, ' ').slice(0, 110);
      if (preview) {
        const convStore = tx.objectStore(STORE_CONVERSATIONS);
        const getConv = convStore.get(conversationId);
        getConv.onsuccess = () => {
          const conv: StoredConversationRecord | undefined = getConv.result;
          if (conv) {
            convStore.put({
              ...conv,
              updatedAt: now,
              lastMessagePreview: preview,
              projectId: conv.projectId ?? null,
            });
          }
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return message;
  },

  async createAssistantPlaceholder(conversationId: string): Promise<ChatMessage> {
    const db = await openDatabase();
    const message: ChatMessage = {
      id: createUuid(),
      conversationId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      status: 'streaming',
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, 'readwrite');
      tx.objectStore(STORE_MESSAGES).put(message);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return message;
  },

  async updateMessage(
    conversationId: string,
    messageId: string,
    content: string,
    status: MessageStatus
  ): Promise<void> {
    const db = await openDatabase();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readwrite');
      const msgStore = tx.objectStore(STORE_MESSAGES);
      const getMsg = msgStore.get(messageId);
      getMsg.onsuccess = () => {
        const existing: ChatMessage | undefined = getMsg.result;
        if (existing) {
          msgStore.put({ ...existing, content, status });
        }
      };

      const preview = content.trim().replace(/\s+/g, ' ').slice(0, 110);
      if (preview) {
        const convStore = tx.objectStore(STORE_CONVERSATIONS);
        const getConv = convStore.get(conversationId);
        getConv.onsuccess = () => {
          const conv: StoredConversationRecord | undefined = getConv.result;
          if (conv) {
            convStore.put({
              ...conv,
              updatedAt: now,
              lastMessagePreview: preview,
              projectId: conv.projectId ?? null,
            });
          }
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteMessage(messageId: string): Promise<void> {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_MESSAGES, STORE_ATTACHMENTS, STORE_DOCUMENT_CHUNKS],
        'readwrite'
      );
      tx.objectStore(STORE_MESSAGES).delete(messageId);

      const chunkByAttIdx = tx.objectStore(STORE_DOCUMENT_CHUNKS).index('attachmentId');
      const attCursor = tx
        .objectStore(STORE_ATTACHMENTS)
        .index('messageId')
        .openCursor(IDBKeyRange.only(messageId));
      attCursor.onsuccess = () => {
        const cursor = attCursor.result;
        if (cursor) {
          const att = cursor.value as ChatAttachment;
          const cReq = chunkByAttIdx.openCursor(IDBKeyRange.only(att.id));
          cReq.onsuccess = () => {
            const c = cReq.result;
            if (c) {
              c.delete();
              c.continue();
            }
          };
          cursor.delete();
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  /**
   * Updates an existing user message's content in place and deletes all messages strictly
   * after it in the same conversation, matching Android ChatRepository.editUserMessageAndTruncateAfter.
   * Preserves the original conversation ID, project link, earlier messages, and the edited message's attachments & chunks.
   */
  async editUserMessageAndTruncateAfter(
    conversationId: string,
    messageId: string,
    newContent: string
  ): Promise<ChatMessage | null> {
    const cleaned = newContent.trim();

    const db = await openDatabase();
    const now = Date.now();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        [STORE_CONVERSATIONS, STORE_MESSAGES, STORE_ATTACHMENTS, STORE_DOCUMENT_CHUNKS],
        'readwrite'
      );
      const msgStore = tx.objectStore(STORE_MESSAGES);
      const convStore = tx.objectStore(STORE_CONVERSATIONS);
      const attStore = tx.objectStore(STORE_ATTACHMENTS);
      const chunkByAttIdx = tx.objectStore(STORE_DOCUMENT_CHUNKS).index('attachmentId');
      const idx = msgStore.index('conversationId');
      const req = idx.getAll(IDBKeyRange.only(conversationId));
      let editedMessage: ChatMessage | null = null;
      let targetAttachments: ChatAttachment[] = [];

      req.onsuccess = () => {
        const list: ChatMessage[] = req.result ?? [];
        list.sort((a, b) => a.timestamp - b.timestamp);

        const targetIndex = list.findIndex((m) => m.id === messageId && m.role === 'user');
        if (targetIndex === -1) return;

        const target = list[targetIndex];
        const deletedIds = new Set<string>();
        for (let i = targetIndex + 1; i < list.length; i++) {
          deletedIds.add(list[i].id);
        }

        const allAttsReq = attStore
          .index('conversationId')
          .getAll(IDBKeyRange.only(conversationId));

        allAttsReq.onsuccess = () => {
          const allAtts: ChatAttachment[] = allAttsReq.result ?? [];
          targetAttachments = allAtts.filter((att) => att.messageId === messageId);

          if (!cleaned && targetAttachments.length === 0) {
            return;
          }

          editedMessage = {
            ...target,
            content: cleaned,
            status: 'complete',
          };
          msgStore.put(editedMessage);

          // Delete every message strictly after the edited user message
          for (const delMsgId of deletedIds) {
            msgStore.delete(delMsgId);
          }

          // Delete attachments and chunks belonging to truncated trailing messages
          for (const att of allAtts) {
            if (att.messageId && deletedIds.has(att.messageId)) {
              attStore.delete(att.id);
              const cReq = chunkByAttIdx.openCursor(IDBKeyRange.only(att.id));
              cReq.onsuccess = () => {
                const c = cReq.result;
                if (c) {
                  c.delete();
                  c.continue();
                }
              };
            }
          }

          const fallbackPreview =
            targetAttachments.length === 1
              ? `[${targetAttachments[0].type === 'pdf' ? 'PDF' : targetAttachments[0].type === 'docx' ? 'Word' : 'Image'}] ${targetAttachments[0].fileName}`
              : targetAttachments.length > 1
              ? `[${targetAttachments.length} Files]`
              : '';
          const preview = (cleaned || fallbackPreview).replace(/\s+/g, ' ').slice(0, 110);
          const getConv = convStore.get(conversationId);
          getConv.onsuccess = () => {
            const conv: StoredConversationRecord | undefined = getConv.result;
            if (conv) {
              convStore.put({
                ...conv,
                updatedAt: now,
                lastMessagePreview: preview,
                projectId: conv.projectId ?? null,
              });
            }
          };
        };
      };

      tx.oncomplete = () => {
        if (editedMessage && targetAttachments.length > 0) {
          targetAttachments.sort((a, b) => a.createdAt - b.createdAt);
          resolve({ ...editedMessage, attachments: targetAttachments });
        } else {
          resolve(editedMessage);
        }
      };
      tx.onerror = () => reject(tx.error);
    });
  },

  // ---------------------------------------------------------------------------
  // Teacher Toolkit Saved Items CRUD
  // ---------------------------------------------------------------------------

  async listTeacherToolkitItems<T extends TeacherToolkitModuleId>(
    moduleId?: T
  ): Promise<Array<TeacherToolkitSavedItem<T>>> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TEACHER_TOOLKIT, 'readonly');
      const store = tx.objectStore(STORE_TEACHER_TOOLKIT);
      const req = moduleId
        ? store.index('moduleId').getAll(IDBKeyRange.only(moduleId))
        : store.getAll();
      req.onsuccess = () => {
        const items = (req.result ?? []) as Array<TeacherToolkitSavedItem<T>>;
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async saveTeacherToolkitItem<T extends TeacherToolkitModuleId>(params: {
    id?: string | null;
    moduleId: T;
    title: string;
    subtitle: string;
    inputs: TeacherToolkitInputsMap[T];
    content: string;
  }): Promise<TeacherToolkitSavedItem<T>> {
    const cleanedTitle = params.title.trim() || 'Untitled Teacher Toolkit Item';
    const cleanedContent = params.content.trim();
    if (!cleanedContent) {
      throw new Error('Cannot save empty content.');
    }
    const db = await openDatabase();
    const now = Date.now();
    const targetId = params.id?.trim() || createUuid();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TEACHER_TOOLKIT, 'readwrite');
      const store = tx.objectStore(STORE_TEACHER_TOOLKIT);
      const getReq = store.get(targetId);
      let savedRecord: TeacherToolkitSavedItem<T> = {
        id: targetId,
        moduleId: params.moduleId,
        title: cleanedTitle,
        subtitle: params.subtitle.trim(),
        inputs: params.inputs,
        content: cleanedContent,
        createdAt: now,
        updatedAt: now,
      };

      getReq.onsuccess = () => {
        const existing = getReq.result as TeacherToolkitSavedItem<T> | undefined;
        savedRecord = {
          id: targetId,
          moduleId: params.moduleId,
          title: cleanedTitle,
          subtitle: params.subtitle.trim(),
          inputs: params.inputs,
          content: cleanedContent,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        store.put(savedRecord);
      };

      tx.oncomplete = () => resolve(savedRecord);
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteTeacherToolkitItem(id: string): Promise<void> {
    if (!id) return;
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TEACHER_TOOLKIT, 'readwrite');
      tx.objectStore(STORE_TEACHER_TOOLKIT).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
};

