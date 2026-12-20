import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { APPROVED_CHAT_OPTIONS, getSubjectById } from '../src/data/subjects.ts';
import { retrieveRelevantProjectContext } from '../src/services/projectContextRetriever.ts';
import {
  APPROVED_CHAT_PROMPTS,
  DOCX_INTELLIGENCE_RULES,
  INLINE_VISUAL_LEARNING_RULES,
  MULTIMODAL_MATH_VISION_RULES,
  PDF_INTELLIGENCE_RULES,
  PROJECT_INSTRUCTIONS_HEADER,
  composeSystemInstruction,
  resolveCanonicalChatType,
} from '../src/services/promptCompositionEngine.ts';
import { BRAND_IDENTITY_AND_INTRODUCTION_RULES } from '../src/services/chatoffBranding.ts';
import { validateChatRequest } from '../server.ts';
import type { ChatAttachment, DocumentChunk, SubjectId } from '../src/types/chat.ts';

const REPO_ROOT = process.cwd();
const ANDROID_SUBJECT_KT = path.join(
  REPO_ROOT,
  'android/app/src/main/java/com/chatoff/ai/domain/model/Subject.kt'
);
const ANDROID_PROMPT_ENGINE_KT = path.join(
  REPO_ROOT,
  'android/app/src/main/java/com/chatoff/ai/ai/PromptCompositionEngine.kt'
);

interface ParsedAndroidSubject {
  id: string;
  welcomeMessage: string;
  systemPrompt: string;
}

function parseAndroidSubjects(): Map<string, ParsedAndroidSubject> {
  const source = fs.readFileSync(ANDROID_SUBJECT_KT, 'utf8');
  const map = new Map<string, ParsedAndroidSubject>();

  const entryRegex =
    /id\s*=\s*"([^"]+)"[\s\S]*?welcomeMessage\s*=\s*"((?:[^"\\]|\\.)*)"[\s\S]*?systemPrompt\s*=\s*"((?:[^"\\]|\\.)*)"/g;

  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(source)) !== null) {
    const id = match[1];
    const welcomeMessage = match[2].replace(/\\"/g, '"');
    const systemPrompt = match[3].replace(/\\"/g, '"');
    map.set(id, { id, welcomeMessage, systemPrompt });
  }
  return map;
}

function parseAndroidTripleQuotedConst(constName: string): string {
  const source = fs.readFileSync(ANDROID_PROMPT_ENGINE_KT, 'utf8');
  const regex = new RegExp(`const val ${constName}\\s*=\\s*"""([\\s\\S]*?)"""`);
  const match = source.match(regex);
  assert.ok(match, `Expected constant ${constName} in Android PromptCompositionEngine.kt`);
  return match[1].replace(/\r\n/g, '\n');
}

describe('Phase 4: Exact Android Subject & Prompt Engine Parity', () => {
  it('matches all seven Android Subject.kt systemPrompt strings character-for-character', () => {
    const androidSubjects = parseAndroidSubjects();
    assert.equal(androidSubjects.size, 7, 'Expected exactly 7 subjects in Android Subject.kt');
    assert.equal(APPROVED_CHAT_OPTIONS.length, 7, 'Expected exactly 7 subjects in Web subjects.ts');

    for (const webSubject of APPROVED_CHAT_OPTIONS) {
      const android = androidSubjects.get(webSubject.id);
      assert.ok(android, `Missing Android subject for id="${webSubject.id}"`);
      assert.equal(
        webSubject.systemPrompt,
        android.systemPrompt,
        `systemPrompt mismatch for subject "${webSubject.id}"`
      );
      assert.equal(
        APPROVED_CHAT_PROMPTS[webSubject.id],
        android.systemPrompt,
        `APPROVED_CHAT_PROMPTS mismatch for subject "${webSubject.id}"`
      );
    }
  });

  it('matches all seven Android Subject.kt welcomeMessage strings character-for-character', () => {
    const androidSubjects = parseAndroidSubjects();
    for (const webSubject of APPROVED_CHAT_OPTIONS) {
      const android = androidSubjects.get(webSubject.id);
      assert.ok(android, `Missing Android subject for id="${webSubject.id}"`);
      assert.equal(
        webSubject.welcomeMessage,
        android.welcomeMessage,
        `welcomeMessage mismatch for subject "${webSubject.id}"`
      );
    }
  });

  it('matches Android PromptCompositionEngine protocol constants character-for-character', () => {
    assert.equal(
      MULTIMODAL_MATH_VISION_RULES,
      parseAndroidTripleQuotedConst('MULTIMODAL_MATH_VISION_RULES')
    );
    assert.equal(PDF_INTELLIGENCE_RULES, parseAndroidTripleQuotedConst('PDF_INTELLIGENCE_RULES'));
    assert.equal(DOCX_INTELLIGENCE_RULES, parseAndroidTripleQuotedConst('DOCX_INTELLIGENCE_RULES'));
  });

  it('preserves untouched Subject.systemPrompt at layer 1 and layers CHATOFF AI identity & inline visuals cleanly', () => {
    const ids: SubjectId[] = [
      'start_new_chat',
      'mathematics',
      'science',
      'english',
      'general_knowledge',
      'article_blog_writing',
      'computer_basics',
    ];
    for (const id of ids) {
      const bare = composeSystemInstruction({
        subjectId: id,
        includeIdentityRules: false,
        includeVisualGuidance: false,
      });
      assert.equal(bare, getSubjectById(id).systemPrompt);

      const composed = composeSystemInstruction({ subjectId: id });
      assert.ok(composed.startsWith(getSubjectById(id).systemPrompt));
      assert.ok(composed.includes(BRAND_IDENTITY_AND_INTRODUCTION_RULES));
      assert.ok(composed.includes(INLINE_VISUAL_LEARNING_RULES));
      assert.ok(!composed.includes(PROJECT_INSTRUCTIONS_HEADER));
      assert.ok(!composed.includes('MULTIMODAL & MATHEMATICS VISION PROTOCOL:'));
      assert.ok(!composed.includes('PDF INTELLIGENCE & EXTRACTION PROTOCOL:'));
      assert.ok(!composed.includes('WORD DOCUMENT (.DOCX) INTELLIGENCE PROTOCOL:'));
    }
  });

  it('composes all 6 layers in strict Android order without duplicate injection', () => {
    const projectInstructions = 'Always express physics results in SI units and summarize formulas.';
    const retrievedContext =
      'RELEVANT PROJECT REFERENCE EXCERPTS (cite file names and page numbers when answering):\n\n[Source: lab.pdf · Page 2]\nForce = mass * acceleration.';

    const composed = composeSystemInstruction({
      subjectId: 'science',
      projectInstructions,
      attachmentTypes: ['docx', 'pdf', 'image', 'pdf', 'image'],
      projectRetrievedContext: retrievedContext,
    });

    const idxSubject = composed.indexOf(getSubjectById('science').systemPrompt);
    const idxProject = composed.indexOf(PROJECT_INSTRUCTIONS_HEADER);
    const idxVision = composed.indexOf(MULTIMODAL_MATH_VISION_RULES);
    const idxPdf = composed.indexOf(PDF_INTELLIGENCE_RULES);
    const idxDocx = composed.indexOf(DOCX_INTELLIGENCE_RULES);
    const idxRetrieved = composed.indexOf(retrievedContext);

    assert.equal(idxSubject, 0, 'Subject.systemPrompt must be layer 1 at index 0');
    assert.ok(idxSubject < idxProject, 'Project instructions must follow Subject.systemPrompt');
    assert.ok(idxProject < idxVision, 'Vision rules must follow Project instructions');
    assert.ok(idxVision < idxPdf, 'PDF rules must follow Vision rules');
    assert.ok(idxPdf < idxDocx, 'DOCX rules must follow PDF rules');
    assert.ok(idxDocx < idxRetrieved, 'Retrieved project context must be layer 6');

    // Verify no duplicate rule injection even with duplicate attachmentTypes
    assert.equal(
      composed.split('MULTIMODAL & MATHEMATICS VISION PROTOCOL:').length - 1,
      1,
      'Vision rules must not be duplicated'
    );
    assert.equal(
      composed.split('PDF INTELLIGENCE & EXTRACTION PROTOCOL:').length - 1,
      1,
      'PDF rules must not be duplicated'
    );
    assert.equal(
      composed.split('WORD DOCUMENT (.DOCX) INTELLIGENCE PROTOCOL:').length - 1,
      1,
      'DOCX rules must not be duplicated'
    );
  });

  it('injects only the protocol rules corresponding to active attachment types', () => {
    const imgOnly = composeSystemInstruction({
      subjectId: 'mathematics',
      attachmentTypes: ['image'],
    });
    assert.ok(imgOnly.includes(MULTIMODAL_MATH_VISION_RULES));
    assert.ok(!imgOnly.includes(PDF_INTELLIGENCE_RULES));
    assert.ok(!imgOnly.includes(DOCX_INTELLIGENCE_RULES));

    const pdfOnly = composeSystemInstruction({
      subjectId: 'mathematics',
      attachmentTypes: ['pdf'],
    });
    assert.ok(pdfOnly.includes(MULTIMODAL_MATH_VISION_RULES));
    assert.ok(pdfOnly.includes(PDF_INTELLIGENCE_RULES));
    assert.ok(!pdfOnly.includes(DOCX_INTELLIGENCE_RULES));

    const docxOnly = composeSystemInstruction({
      subjectId: 'english',
      attachmentTypes: ['docx'],
    });
    assert.ok(!docxOnly.includes(MULTIMODAL_MATH_VISION_RULES));
    assert.ok(!docxOnly.includes(PDF_INTELLIGENCE_RULES));
    assert.ok(docxOnly.includes(DOCX_INTELLIGENCE_RULES));
  });
});

describe('Phase 4: Project Context Isolation & Retrieval', () => {
  const fileA: ChatAttachment = {
    id: 'att-a',
    projectId: 'proj-a',
    conversationId: null,
    messageId: null,
    type: 'pdf',
    fileName: 'mechanics_notes.pdf',
    mimeType: 'application/pdf',
    fileSizeBytes: 24000,
    pageCount: 10,
    extractedText: 'Newton laws and kinetic energy.',
    isScannedOrVisual: false,
    processingStatus: 'ready',
    createdAt: 1000,
  };

  const fileB: ChatAttachment = {
    id: 'att-b',
    projectId: 'proj-b',
    conversationId: null,
    messageId: null,
    type: 'pdf',
    fileName: 'secret_history_exam.pdf',
    mimeType: 'application/pdf',
    fileSizeBytes: 18000,
    pageCount: 5,
    extractedText: 'Secret Project B content about ancient empires.',
    isScannedOrVisual: false,
    processingStatus: 'ready',
    createdAt: 2000,
  };

  const chunks: DocumentChunk[] = [
    {
      id: 'chunk-a-1',
      attachmentId: 'att-a',
      projectId: 'proj-a',
      pageNumber: 3,
      sectionTitle: 'Kinetic Energy',
      content: 'Kinetic energy equals half mass times velocity squared (KE = 1/2 mv^2).',
      tokenEstimate: 18,
    },
    {
      id: 'chunk-a-2',
      attachmentId: 'att-a',
      projectId: 'proj-a',
      pageNumber: 7,
      sectionTitle: 'Optics Refraction',
      content: 'Snell law relates angles of incidence and refraction across media.',
      tokenEstimate: 15,
    },
    {
      id: 'chunk-b-1',
      attachmentId: 'att-b',
      projectId: 'proj-b',
      pageNumber: 3,
      sectionTitle: 'Kinetic Empire Secret',
      content: 'CONFIDENTIAL_PROJECT_B_LEAK_MARKER kinetic energy empires.',
      tokenEstimate: 12,
    },
  ];

  it('prevents cross-project context leakage even if mixed files/chunks are supplied', () => {
    const ctxA = retrieveRelevantProjectContext(
      'Explain kinetic energy on page 3',
      [fileA, fileB],
      chunks,
      'proj-a'
    );
    assert.ok(ctxA.includes('mechanics_notes.pdf'));
    assert.ok(ctxA.includes('Kinetic energy equals half mass'));
    assert.ok(!ctxA.includes('secret_history_exam.pdf'), 'Must never leak Project B filename');
    assert.ok(
      !ctxA.includes('CONFIDENTIAL_PROJECT_B_LEAK_MARKER'),
      'Must never leak Project B chunk text'
    );
  });

  it('prioritizes explicitly requested page numbers', () => {
    const ctx = retrieveRelevantProjectContext(
      'What is covered on page 7?',
      [fileA],
      chunks,
      'proj-a'
    );
    const idxPage7 = ctx.indexOf('Page 7');
    const idxPage3 = ctx.indexOf('Page 3');
    assert.ok(idxPage7 !== -1, 'Page 7 chunk must be retrieved');
    if (idxPage3 !== -1) {
      assert.ok(idxPage7 < idxPage3, 'Page 7 must rank ahead of Page 3');
    }
  });

  it('handles missing project files or empty chunks safely without throwing', () => {
    assert.equal(retrieveRelevantProjectContext('Explain gravity', [], [], 'proj-missing'), '');
    const fallback = retrieveRelevantProjectContext('Inspect diagram', [fileA], [], 'proj-a');
    assert.ok(fallback.startsWith('PROJECT REFERENCE FILES:'));
    assert.ok(fallback.includes('mechanics_notes.pdf'));
  });
});

describe('Phase 4: Server validateChatRequest Compatibility & Prompt Composition', () => {
  it('preserves legacy aliases and rejects invalid chat types', () => {
    assert.equal(resolveCanonicalChatType('blank_chat'), 'start_new_chat');
    assert.equal(resolveCanonicalChatType('english_grammar'), 'english');
    assert.equal(resolveCanonicalChatType('english_speaking'), 'english');
    assert.equal(resolveCanonicalChatType('unknown_teacher'), null);

    const invalid = validateChatRequest({ chatType: 'nonexistent', message: 'Hello' });
    assert.equal(invalid.ok, false);
  });

  it('validates general text-only chat identically to composeSystemInstruction', () => {
    const res = validateChatRequest({
      chatType: 'mathematics',
      message: 'Solve 2x + 4 = 10',
      history: [{ role: 'user', content: 'Hi' }],
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.value.chatType, 'mathematics');
      assert.equal(
        res.value.systemInstruction,
        composeSystemInstruction({ subjectId: 'mathematics' })
      );
      assert.ok(res.value.systemInstruction.startsWith(getSubjectById('mathematics').systemPrompt));
      assert.equal(res.value.history.length, 1);
    }
  });

  it('composes project instructions and retrieved context on server in exact order', () => {
    const res = validateChatRequest({
      chatType: 'science',
      message: 'Explain refraction on page 7',
      projectInstructions: 'Always cite textbook formulas.',
      projectRetrievedContext: 'RELEVANT PROJECT REFERENCE EXCERPTS:\n[Source: optics.pdf · Page 7]\nSnell law.',
      attachmentTypes: ['pdf'],
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      const si = res.value.systemInstruction;
      const i1 = si.indexOf(getSubjectById('science').systemPrompt);
      const i2 = si.indexOf('Always cite textbook formulas.');
      const i3 = si.indexOf(MULTIMODAL_MATH_VISION_RULES);
      const i4 = si.indexOf(PDF_INTELLIGENCE_RULES);
      const i6 = si.indexOf('Snell law.');
      assert.ok(i1 === 0 && i1 < i2 && i2 < i3 && i3 < i4 && i4 < i6);
    }
  });

  it('drops project context cleanly when project fields are absent or removed', () => {
    const withProject = validateChatRequest({
      chatType: 'english',
      message: 'Check my essay',
      projectInstructions: 'Use British spelling.',
    });
    const afterRemove = validateChatRequest({
      chatType: 'english',
      message: 'Check my essay',
    });
    assert.equal(withProject.ok, true);
    assert.equal(afterRemove.ok, true);
    if (withProject.ok && afterRemove.ok) {
      assert.ok(withProject.value.systemInstruction.includes('Use British spelling.'));
      assert.ok(!afterRemove.value.systemInstruction.includes('Use British spelling.'));
      assert.equal(
        afterRemove.value.systemInstruction,
        composeSystemInstruction({ subjectId: 'english' })
      );
    }
  });
});
