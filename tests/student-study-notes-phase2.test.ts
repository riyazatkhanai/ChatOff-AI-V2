import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudentLearningZoneDashboard } from '../src/components/StudentLearningZoneDashboard.tsx';
import { StudyNotesReadingScreen } from '../src/components/StudyNotesReadingScreen.tsx';
import { StudyNotesWebScreen } from '../src/components/StudentLearningZoneModuleScreens.tsx';
import {
  createDefaultStudyNotesForm,
  type ValidatedStudyNotesConfig,
} from '../src/data/studentLearningZone.ts';
import {
  buildExportedDocument,
  sanitizeExportFileName,
} from '../src/services/documentExporter.ts';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { unzipSync } from 'fflate';
import {
  deleteSavedStudyNote,
  listSavedStudyNotes,
  saveStudentStudyNote,
} from '../src/services/studentNotesStorage.ts';
import {
  StudentStudyNotesClient,
  StudyNotesRequestError,
  type FetchLike,
} from '../src/services/studentStudyNotesClient.ts';
import {
  describePedagogicalLevel,
  splitStudyNotesDocument,
  validateAndBuildStudyNotesPrompt,
} from '../src/services/studentStudyNotesPrompts.ts';

const ROOT = process.cwd();

function readFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// ============================================================================
// 1. Original CHATOFF AI Mint-Green / Emerald Theme Restoration
// ============================================================================

test('Student Learning Zone restores original CHATOFF AI emerald theme with zero blue primary accents', () => {
  const filesToCheck = [
    'src/components/HomeScreen.tsx',
    'src/components/StudentLearningZoneIcon.tsx',
    'src/components/StudentLearningZoneDashboard.tsx',
    'src/components/StudentLearningZoneModuleScreens.tsx',
    'src/components/StudyNotesReadingScreen.tsx',
  ];

  const forbiddenBlueTokens = ['#2563EB', '#60A5FA', '#EFF6FF', '#BFDBFE', '#1D4ED8', '#284B76'];

  for (const relPath of filesToCheck) {
    const content = readFile(relPath);
    for (const hex of forbiddenBlueTokens) {
      assert.equal(
        content.includes(hex),
        false,
        `${relPath} must not contain blue accent ${hex} after theme restoration`
      );
    }
  }

  const dashHtml = renderToStaticMarkup(
    React.createElement(StudentLearningZoneDashboard, {
      onBackToHome: () => {},
      onOpenSettings: () => {},
      onSelectModule: () => {},
    })
  );
  assert.ok(dashHtml.includes('var(--color-primary)'));
  assert.ok(dashHtml.includes('var(--color-primary-container)'));
  for (const hex of forbiddenBlueTokens) {
    assert.equal(dashHtml.includes(hex), false);
  }

  // Ensure the old Phase 1 Study Notes placeholder message is completely removed
  const moduleScreensSrc = readFile('src/components/StudentLearningZoneModuleScreens.tsx');
  assert.equal(moduleScreensSrc.includes('Study Notes Configuration Validated'), false);
  assert.equal(moduleScreensSrc.includes('ready for Phase 2 AI Study Notes'), false);

  // Ensure server.ts preserves Teacher Toolkit intact alongside new Study Notes route
  const serverSrc = readFile('server.ts');
  assert.ok(serverSrc.includes("app.post('/api/teacher-toolkit/generate'"));
  assert.ok(serverSrc.includes("'/api/student-learning-zone/study-notes/generate'"));
});

// ============================================================================
// 2. Prompt Builder: Validation, Level Adaptation, 17 Sections, 3 Languages
// ============================================================================

test('validateAndBuildStudyNotesPrompt enforces strict validation and adapts depth across class levels & languages', () => {
  // Invalid / empty inputs rejected cleanly
  assert.equal(validateAndBuildStudyNotesPrompt(null).ok, false);
  assert.equal(
    validateAndBuildStudyNotesPrompt({
      educationLevel: 'CLASS_8',
      educationBoard: 'CBSE',
      subject: '',
      topic: '',
      language: 'ENGLISH',
    }).ok,
    false
  );
  assert.equal(
    validateAndBuildStudyNotesPrompt({
      educationLevel: 'INVALID_LEVEL',
      educationBoard: 'CBSE',
      subject: 'Science',
      topic: 'Force',
      language: 'ENGLISH',
    }).ok,
    false
  );
  assert.equal(
    validateAndBuildStudyNotesPrompt({
      educationLevel: 'CLASS_8',
      educationBoard: 'CBSE',
      subject: 'Science',
      topic: 'Force',
      language: 'SPANISH',
    }).ok,
    false
  );

  // Class-level pedagogical adaptation genuinely differs across tiers
  const class5 = describePedagogicalLevel('CLASS_5', 'Class 5');
  const class8 = describePedagogicalLevel('CLASS_8', 'Class 8');
  const class10 = describePedagogicalLevel('CLASS_10', 'Class 10');
  const class12 = describePedagogicalLevel('CLASS_12', 'Class 12');
  const university = describePedagogicalLevel('UNDERGRADUATE', 'Undergraduate');

  assert.equal(class5.band, 'primary');
  assert.equal(class8.band, 'middle');
  assert.equal(class10.band, 'secondary_board');
  assert.equal(class12.band, 'higher_secondary');
  assert.equal(university.band, 'higher_education');
  assert.notEqual(class5.guidance, class10.guidance);
  assert.notEqual(class8.guidance, university.guidance);

  // Built prompt covers all 17 study notes sections, board-style disclaimer, LaTeX, and separate answer key
  const englishBuilt = validateAndBuildStudyNotesPrompt({
    educationLevel: 'CLASS_8',
    educationBoard: 'CBSE',
    subject: 'Mathematics',
    topic: 'Linear Equations',
    language: 'ENGLISH',
  });
  assert.equal(englishBuilt.ok, true);
  if (englishBuilt.ok) {
    const sys = englishBuilt.data.systemInstruction;
    assert.ok(sys.includes('Topic Introduction'));
    assert.ok(sys.includes('Learning Objectives'));
    assert.ok(sys.includes('Prerequisite Knowledge'));
    assert.ok(sys.includes('Detailed Concept-by-Concept Explanation'));
    assert.ok(sys.includes('Solved Examples'));
    assert.ok(sys.includes('Common Misconceptions'));
    assert.ok(sys.includes('Memory Tricks'));
    assert.ok(sys.includes('## Practice Exercises'));
    assert.ok(sys.includes('## Answer Key and Detailed Solutions'));
    assert.ok(sys.includes('NEVER claim that practice questions are official past-year'));
    assert.ok(sys.includes('Higher Order Thinking Skills (HOTS)'));
    assert.ok(sys.includes('LaTeX'));
  }

  // Hindi & Urdu instructions enforce full-language generation
  const hindiBuilt = validateAndBuildStudyNotesPrompt({
    educationLevel: 'CLASS_10',
    educationBoard: 'MAHARASHTRA_STATE_BOARD',
    subject: 'Science',
    topic: 'Electricity',
    language: 'HINDI',
  });
  assert.equal(hindiBuilt.ok, true);
  if (hindiBuilt.ok) {
    assert.ok(hindiBuilt.data.systemInstruction.includes('देवनागरी'));
    assert.ok(hindiBuilt.data.systemInstruction.includes('अभ्यास प्रश्न'));
    assert.ok(hindiBuilt.data.systemInstruction.includes('उत्तर कुंजी'));
  }

  const urduBuilt = validateAndBuildStudyNotesPrompt({
    educationLevel: 'CLASS_8',
    educationBoard: 'MAHARASHTRA_STATE_BOARD',
    subject: 'Science',
    topic: 'Force and Pressure',
    language: 'URDU',
  });
  assert.equal(urduBuilt.ok, true);
  if (urduBuilt.ok) {
    assert.ok(urduBuilt.data.systemInstruction.includes('اردو'));
    assert.ok(urduBuilt.data.systemInstruction.includes('مشقی سوالات'));
    assert.ok(urduBuilt.data.systemInstruction.includes('جوابی کلید'));
    assert.ok(urduBuilt.data.systemInstruction.includes('Do NOT write Roman Urdu'));
  }
});

// ============================================================================
// 3. Document Section Splitter (English, Hindi, Urdu)
// ============================================================================

test('splitStudyNotesDocument separates Study Notes, Practice Exercises, and Answer Key across English, Hindi, and Urdu', () => {
  const enDoc = [
    '# Linear Equations',
    '## 1. Topic Introduction',
    'A linear equation has highest power 1.',
    '## Practice Exercises',
    '1. Solve $2x + 4 = 10$.',
    '## Answer Key and Detailed Solutions',
    '1. $x = 3$ because $2x = 6$.',
  ].join('\n');

  const enSplit = splitStudyNotesDocument(enDoc);
  assert.equal(enSplit.hasExercises, true);
  assert.equal(enSplit.hasSolutions, true);
  assert.ok(enSplit.notesMarkdown.includes('Topic Introduction'));
  assert.equal(enSplit.notesMarkdown.includes('Practice Exercises'), false);
  assert.ok(enSplit.exercisesMarkdown.includes('Solve $2x + 4 = 10$'));
  assert.equal(enSplit.exercisesMarkdown.includes('Answer Key'), false);
  assert.ok(enSplit.solutionsMarkdown.includes('$x = 3$'));

  const hiDoc = [
    '# विद्युत (Electricity)',
    '## विषय परिचय',
    'विद्युत आवेश के प्रवाह को विद्युत धारा कहते हैं।',
    '## अभ्यास प्रश्न (Practice Exercises)',
    '1. ओम का नियम लिखिए।',
    '## उत्तर कुंजी एवं विस्तृत समाधान (Answer Key and Detailed Solutions)',
    '1. $V = I R$',
  ].join('\n');
  const hiSplit = splitStudyNotesDocument(hiDoc);
  assert.equal(hiSplit.hasExercises, true);
  assert.equal(hiSplit.hasSolutions, true);

  const urDoc = [
    '# قوت اور دباؤ',
    '## تعارف',
    'قوت کسی جسم کی حرکت تبدیل کر سکتی ہے۔',
    '## مشقی سوالات (Practice Exercises)',
    '1. دباؤ کا فارمولا لکھیں۔',
    '## جوابی کلید اور تفصیلی حل (Answer Key and Detailed Solutions)',
    '1. $P = \\frac{F}{A}$',
  ].join('\n');
  const urSplit = splitStudyNotesDocument(urDoc);
  assert.equal(urSplit.hasExercises, true);
  assert.equal(urSplit.hasSolutions, true);
});

// ============================================================================
// 4. Streaming Client: SSE Deltas, Abort, Duplicate Prevention, Error Mapping
// ============================================================================

function makeSseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

test('StudentStudyNotesClient streams SSE deltas, handles HTTP/empty/network errors, and supports clean cancellation', async () => {
  const samplePayload = {
    educationLevel: 'CLASS_8' as const,
    educationBoard: 'CBSE' as const,
    subject: 'Mathematics',
    topic: 'Linear Equations',
    language: 'ENGLISH' as const,
  };

  // Happy SSE stream
  const deltas: string[] = [];
  const okClient = new StudentStudyNotesClient({
    fetchImpl: (async () =>
      makeSseResponse([
        ': stream-open\n\n',
        'data: {"delta":"# Linear Equations\\n"}\n\n',
        'data: {"delta":"An equation of the form $ax + b = 0$."}\n\n',
        'data: {"done":true,"model":"gemini-3.1-flash-lite","hasContent":true}\n\n',
      ])) as FetchLike,
  });

  const res = await okClient.generateStream(samplePayload, {
    onDelta: (d) => deltas.push(d),
  });
  assert.equal(res.aborted, false);
  assert.equal(res.model, 'gemini-3.1-flash-lite');
  assert.equal(deltas.length, 2);
  assert.ok(res.text.includes('$ax + b = 0$'));

  // HTTP 400 validation error
  const badInputClient = new StudentStudyNotesClient({
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({ code: 'INVALID_STUDY_NOTES_INPUT', message: 'Please enter the subject.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )) as FetchLike,
  });
  await assert.rejects(
    () => badInputClient.generateStream(samplePayload, { onDelta: () => {} }),
    (err: unknown) =>
      err instanceof StudyNotesRequestError &&
      err.status === 400 &&
      err.message.includes('Please enter the subject.')
  );

  // Empty response rejected cleanly
  const emptyClient = new StudentStudyNotesClient({
    fetchImpl: (async () =>
      makeSseResponse(['data: {"done":true,"model":"gemini-3.1-flash-lite","hasContent":false}\n\n'])) as FetchLike,
  });
  await assert.rejects(
    () => emptyClient.generateStream(samplePayload, { onDelta: () => {} }),
    (err: unknown) => err instanceof StudyNotesRequestError && err.code === 'EMPTY_RESPONSE'
  );

  // Network failure rejected cleanly
  const netFailClient = new StudentStudyNotesClient({
    fetchImpl: (async () => {
      throw new TypeError('Failed to fetch');
    }) as FetchLike,
  });
  await assert.rejects(
    () => netFailClient.generateStream(samplePayload, { onDelta: () => {} }),
    (err: unknown) => err instanceof StudyNotesRequestError && err.isNetworkError === true
  );

  // Abort / cancel returns aborted: true cleanly without throwing
  const abortClient = new StudentStudyNotesClient({
    fetchImpl: (async (_url, init) => {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const e = new Error('Aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });
    }) as FetchLike,
  });
  const pending = abortClient.generateStream(samplePayload, { onDelta: () => {} });
  abortClient.cancel();
  const abortedResult = await pending;
  assert.equal(abortedResult.aborted, true);
});

// ============================================================================
// 5. Saved Study Notes Local Persistence (Schema-Safe)
// ============================================================================

test('studentNotesStorage saves, lists, updates, and deletes Study Notes safely', () => {
  const map = new Map<string, string>();
  const mockStore = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  assert.equal(listSavedStudyNotes(mockStore).length, 0);

  const saved = saveStudentStudyNote(
    {
      title: 'Linear Equations — Mathematics Study Notes',
      subtitle: 'Class 8 · CBSE · English',
      config: {
        effectiveEducationLevel: 'Class 8',
        effectiveEducationBoard: 'CBSE',
        subject: 'Mathematics',
        topic: 'Linear Equations',
        language: 'ENGLISH',
        languageLabel: 'English',
      },
      formSnapshot: {
        ...createDefaultStudyNotesForm(),
        subject: 'Mathematics',
        topic: 'Linear Equations',
      },
      markdown: '# Linear Equations\nContent here.',
      model: 'gemini-3.1-flash-lite',
    },
    mockStore
  );
  assert.ok(saved?.id);
  assert.equal(listSavedStudyNotes(mockStore).length, 1);

  const afterDelete = deleteSavedStudyNote(saved!.id, mockStore);
  assert.equal(afterDelete.length, 0);
});

// ============================================================================
// 6. Study Notes Reading Screen UI & Real PDF / Word Export (Math + Urdu RTL)
// ============================================================================

test('StudyNotesReadingScreen renders loading, error+retry, Urdu RTL, section tabs, and exports valid PDF & DOCX', async () => {
  const mathConfig: ValidatedStudyNotesConfig = {
    effectiveEducationLevel: 'Class 8',
    effectiveEducationBoard: 'CBSE',
    subject: 'Mathematics',
    topic: 'Linear Equations',
    language: 'ENGLISH',
    languageLabel: 'English',
  };

  // Loading state (no fake percentage!)
  const loadingHtml = renderToStaticMarkup(
    React.createElement(StudyNotesReadingScreen, {
      config: mathConfig,
      markdown: '',
      isGenerating: true,
      isOnline: true,
      errorMessage: null,
      wasStopped: false,
      isSaved: false,
      onStopGeneration: () => {},
      onRegenerate: () => {},
      onRetry: () => {},
      onSaveNotes: () => {},
      onBackToSetup: () => {},
      onResetAndSetup: () => {},
      onBackToDashboard: () => {},
    })
  );
  assert.ok(loadingHtml.includes('Your teacher is preparing your study notes...'));
  assert.equal(loadingHtml.includes('%'), false);

  // Error + Retry state
  const errorHtml = renderToStaticMarkup(
    React.createElement(StudyNotesReadingScreen, {
      config: mathConfig,
      markdown: '',
      isGenerating: false,
      isOnline: true,
      errorMessage: 'Connection interrupted. Please try again.',
      wasStopped: false,
      isSaved: false,
      onStopGeneration: () => {},
      onRegenerate: () => {},
      onRetry: () => {},
      onSaveNotes: () => {},
      onBackToSetup: () => {},
      onResetAndSetup: () => {},
      onBackToDashboard: () => {},
    })
  );
  assert.ok(errorHtml.includes('Unable to Generate Study Notes'));
  assert.ok(errorHtml.includes('data-testid="study-notes-retry-btn"'));

  // Urdu RTL reading screen
  const urduConfig: ValidatedStudyNotesConfig = {
    effectiveEducationLevel: 'Class 8',
    effectiveEducationBoard: 'Maharashtra State Board',
    subject: 'Science',
    topic: 'Force and Pressure',
    language: 'URDU',
    languageLabel: 'Urdu',
  };
  const urduMarkdown = [
    '# قوت اور دباؤ (Force and Pressure)',
    '',
    '## 1. تعارف',
    'قوت ایک دھکا یا کھنچاؤ ہے جو کسی جسم کی حالت تبدیل کر سکتی ہے۔',
    '',
    '$$P = \\frac{F}{A}$$',
    '',
    '## مشقی سوالات (Practice Exercises)',
    '1. دباؤ کی تعریف اور SI اکائی لکھیں۔',
    '',
    '## جوابی کلید اور تفصیلی حل (Answer Key and Detailed Solutions)',
    '1. اکائی رقبے پر عمل کرنے والی قوت کو دباؤ کہتے ہیں۔ اس کی اکائی پاسکل ($\\text{Pa}$) ہے۔',
  ].join('\n');

  const urduHtml = renderToStaticMarkup(
    React.createElement(StudyNotesReadingScreen, {
      config: urduConfig,
      markdown: urduMarkdown,
      isGenerating: false,
      isOnline: true,
      errorMessage: null,
      wasStopped: false,
      isSaved: false,
      onStopGeneration: () => {},
      onRegenerate: () => {},
      onRetry: () => {},
      onSaveNotes: () => {},
      onBackToSetup: () => {},
      onResetAndSetup: () => {},
      onBackToDashboard: () => {},
    })
  );
  assert.ok(urduHtml.includes('dir="rtl"'));
  assert.ok(urduHtml.includes('data-testid="study-notes-download-pdf-btn"'));
  assert.ok(urduHtml.includes('data-testid="study-notes-download-word-btn"'));
  assert.ok(urduHtml.includes('data-testid="study-notes-tab-exercises"'));
  assert.ok(urduHtml.includes('data-testid="study-notes-tab-solutions"'));

  // Verify StudyNotesWebScreen shows Generate Study Notes button in emerald theme
  const setupHtml = renderToStaticMarkup(
    React.createElement(StudyNotesWebScreen, {
      form: createDefaultStudyNotesForm(),
      submittedConfig: null,
      isOnline: true,
      onChangeForm: () => {},
      onSubmittedConfigChange: () => {},
      onResetForm: () => {},
      onBackToDashboard: () => {},
    })
  );
  assert.ok(setupHtml.includes('Generate Study Notes'));
  assert.equal(setupHtml.includes('Study Notes Configuration Validated'), false);

  // Real PDF and Word (.docx) export checks for Math & Urdu Study Notes
  const mathMarkdown = [
    '# Linear Equations in One Variable',
    '',
    '## 1. Topic Introduction',
    'A linear equation has the form $ax + b = 0$ where $a \\neq 0$.',
    '',
    '$$2x + 5 = 17 \\implies x = \\frac{17 - 5}{2} = 6$$',
    '',
    '## Practice Exercises',
    '1. Solve $3x - 4 = 11$.',
    '',
    '## Answer Key and Detailed Solutions',
    '1. Adding 4 to both sides gives $3x = 15$, so $x = 5$.',
  ].join('\n');

  const mathPdf = await buildExportedDocument({
    title: 'Linear Equations — Mathematics Study Notes',
    subtitle: 'Class 8 · CBSE · English',
    markdownContent: mathMarkdown,
    format: 'pdf',
    pageSize: 'A4',
    documentType: 'general',
    templateMeta: { classGrade: 'Class 8', subject: 'Mathematics', topic: 'Linear Equations' },
  });
  assert.ok(mathPdf.byteLength > 1000);
  assert.equal(new TextDecoder('ascii').decode(mathPdf.bytes.slice(0, 5)), '%PDF-');

  const mathDocx = await buildExportedDocument({
    title: 'Linear Equations — Mathematics Study Notes',
    subtitle: 'Class 8 · CBSE · English',
    markdownContent: mathMarkdown,
    format: 'docx',
    pageSize: 'A4',
    documentType: 'general',
    templateMeta: { classGrade: 'Class 8', subject: 'Mathematics', topic: 'Linear Equations' },
  });
  assert.ok(mathDocx.byteLength > 2000);
  assert.equal(new TextDecoder('ascii').decode(mathDocx.bytes.slice(0, 2)), 'PK');

  const urduPdf = await buildExportedDocument({
    title: 'Force and Pressure — Science Study Notes',
    subtitle: 'Class 8 · Maharashtra State Board · Urdu',
    markdownContent: urduMarkdown,
    format: 'pdf',
    pageSize: 'A4',
    documentType: 'general',
    templateMeta: { classGrade: 'Class 8', subject: 'Science', topic: 'Force and Pressure' },
  });
  assert.ok(urduPdf.byteLength > 1000);
  assert.equal(new TextDecoder('ascii').decode(urduPdf.bytes.slice(0, 5)), '%PDF-');

  const urduDocx = await buildExportedDocument({
    title: 'Force and Pressure — Science Study Notes',
    subtitle: 'Class 8 · Maharashtra State Board · Urdu',
    markdownContent: urduMarkdown,
    format: 'docx',
    pageSize: 'A4',
    documentType: 'general',
    templateMeta: { classGrade: 'Class 8', subject: 'Science', topic: 'Force and Pressure' },
  });
  assert.ok(urduDocx.byteLength > 2000);
  assert.equal(new TextDecoder('ascii').decode(urduDocx.bytes.slice(0, 2)), 'PK');
});

// ============================================================================
// 7. P0 Regression: Hindi PDF Devanagari Rendering, Filenames & SSE Keepalive
// ============================================================================

async function extractPdfText(pdfBytes: Uint8Array): Promise<string> {
  const loadingTask = getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: false,
    disableFontFace: true,
  });
  const doc = await loadingTask.promise;
  try {
    const pagesText: string[] = [];
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo += 1) {
      const page = await doc.getPage(pageNo);
      const content = await page.getTextContent();
      const pageStr = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ');
      pagesText.push(pageStr);
    }
    return pagesText.join('\n');
  } finally {
    await loadingTask.destroy();
  }
}

test('P0 regression: sanitizeExportFileName preserves Devanagari characters while stripping unsafe symbols', () => {
  const pureHindiPdf = sanitizeExportFileName('प्रकाश संश्लेषण — विज्ञान नोट्स', 'pdf');
  assert.equal(pureHindiPdf.endsWith('.pdf'), true);
  assert.equal(pureHindiPdf.includes('प्रकाश'), true);
  assert.equal(pureHindiPdf.includes('संश्लेषण'), true);
  assert.equal(pureHindiPdf.includes('विज्ञान'), true);
  assert.notEqual(pureHindiPdf, 'CHATOFF_AI_Document.pdf');

  const mixedHindiDocx = sanitizeExportFileName('कक्षा 8: प्रकाश/संश्लेषण*?<>| (Science)', 'docx');
  assert.equal(mixedHindiDocx.endsWith('.docx'), true);
  assert.equal(mixedHindiDocx.includes('कक्षा_8'), true);
  assert.equal(mixedHindiDocx.includes('Science'), true);
  assert.equal(/[/*?<>|:]/.test(mixedHindiDocx), false);

  const urduPdf = sanitizeExportFileName('قوت اور دباؤ — سائنس نوٹس', 'pdf');
  assert.equal(urduPdf.includes('قوت'), true);
  assert.equal(urduPdf.endsWith('.pdf'), true);
});

test('P0 regression: Hindi PDF and DOCX exports preserve Devanagari text alongside English and Urdu exports', async () => {
  const hindiMarkdown = [
    '# प्रकाश संश्लेषण — कक्षा 8 विज्ञान अध्ययन नोट्स',
    '',
    '## 1. विषय परिचय',
    'प्रकाश संश्लेषण वह जैविक प्रक्रिया है जिसके द्वारा हरे पौधे सूर्य के प्रकाश और क्लोरोफिल की सहायता से कार्बन डाइऑक्साइड तथा जल से ग्लूकोज का निर्माण करते हैं।',
    '',
    '$$6CO_2 + 6H_2O \\xrightarrow{\\text{प्रकाश}} C_6H_{12}O_6 + 6O_2$$',
    '',
    '## 2. मुख्य बिंदु',
    '- **क्लोरोफिल**: पत्तियों में पाया जाने वाला हरा वर्णक।',
    '- **स्टोमेटा (रंध्र)**: गैसों के आदान-प्रदान में सहायक सूक्ष्म छिद्र।',
    '',
    '## अभ्यास प्रश्न (Practice Exercises)',
    '1. प्रकाश संश्लेषण की परिभाषा लिखिए।',
    '2. इस प्रक्रिया के लिए आवश्यक कच्चे पदार्थ कौन-से हैं?',
    '',
    '## उत्तर कुंजी एवं विस्तृत समाधान (Answer Key and Detailed Solutions)',
    '1. हरे पौधों द्वारा सूर्य के प्रकाश में भोजन बनाने की प्रक्रिया को प्रकाश संश्लेषण कहते हैं।',
    '2. कार्बन डाइऑक्साइड ($CO_2$), जल ($H_2O$), सूर्य का प्रकाश और क्लोरोफिल।',
  ].join('\n');

  const hindiPdf = await buildExportedDocument({
    title: 'प्रकाश संश्लेषण — विज्ञान नोट्स',
    subtitle: 'कक्षा 8 · CBSE · हिन्दी',
    markdownContent: hindiMarkdown,
    format: 'pdf',
    pageSize: 'A4',
    documentType: 'general',
    templateMeta: { classGrade: 'कक्षा 8', subject: 'विज्ञान', topic: 'प्रकाश संश्लेषण' },
  });

  assert.ok(hindiPdf.byteLength > 2000);
  assert.equal(new TextDecoder('ascii').decode(hindiPdf.bytes.slice(0, 5)), '%PDF-');
  assert.ok(hindiPdf.fileName.includes('प्रकाश'));
  assert.ok(hindiPdf.fileName.endsWith('.pdf'));

  // Extract actual PDF text streams to prove Devanagari characters are embedded and NOT stripped to spaces
  const extractedHindi = await extractPdfText(hindiPdf.bytes);
  const devanagariMatches = extractedHindi.match(/[\u0900-\u097F]/g) ?? [];
  assert.ok(
    devanagariMatches.length >= 100,
    `Expected >= 100 Devanagari characters in exported Hindi PDF, got ${devanagariMatches.length}`
  );
  assert.ok(
    extractedHindi.includes('विज्ञान') || extractedHindi.includes('िवज्ञान'),
    'Hindi PDF must preserve "विज्ञान" (logical or OpenType visual glyph order)'
  );
  assert.ok(extractedHindi.includes('प्रकाश'), 'Hindi PDF must preserve "प्रकाश"');
  assert.ok(extractedHindi.includes('संश्लेषण'), 'Hindi PDF must preserve "संश्लेषण"');
  assert.ok(extractedHindi.includes('कक्षा'), 'Hindi PDF must preserve "कक्षा"');
  assert.ok(extractedHindi.includes('अभ्यास'), 'Hindi PDF must preserve "अभ्यास"');
  assert.ok(extractedHindi.includes('उत्तर'), 'Hindi PDF must preserve "उत्तर"');

  // Verify Hindi DOCX export preserves Devanagari inside word/document.xml
  const hindiDocx = await buildExportedDocument({
    title: 'प्रकाश संश्लेषण — विज्ञान नोट्स',
    subtitle: 'कक्षा 8 · CBSE · हिन्दी',
    markdownContent: hindiMarkdown,
    format: 'docx',
    pageSize: 'A4',
    documentType: 'general',
    templateMeta: { classGrade: 'कक्षा 8', subject: 'विज्ञान', topic: 'प्रकाश संश्लेषण' },
  });
  assert.ok(hindiDocx.byteLength > 2000);
  assert.equal(new TextDecoder('ascii').decode(hindiDocx.bytes.slice(0, 2)), 'PK');
  assert.ok(hindiDocx.fileName.includes('प्रकाश'));
  const unzipped = unzipSync(hindiDocx.bytes);
  const docXml = new TextDecoder('utf-8').decode(unzipped['word/document.xml']);
  assert.ok(docXml.includes('प्रकाश संश्लेषण'));
  assert.ok(docXml.includes('क्लोरोफिल'));
});

test('P0 regression: Study Notes server config bounds thinking and client ignores SSE keepalive heartbeats cleanly', async () => {
  const serverSrc = readFile('server.ts');
  assert.ok(serverSrc.includes('function buildStudyNotesGenerationConfig('));
  assert.ok(serverSrc.includes('thinkingBudget: 0'));
  assert.ok(serverSrc.includes('thinkingLevel: ThinkingLevel.MINIMAL'));
  assert.ok(serverSrc.includes('thinkingLevel: ThinkingLevel.LOW'));
  assert.ok(serverSrc.includes("res.write(': keepalive\\n\\n')"));

  const deltas: string[] = [];
  const keepaliveClient = new StudentStudyNotesClient({
    fetchImpl: (async () =>
      makeSseResponse([
        ': stream-open\n\n',
        ': keepalive\n\n',
        ': keepalive\n\n',
        'data: {"delta":"# Photosynthesis\\n"}\n\n',
        ': keepalive\n\n',
        'data: {"delta":"Plants convert sunlight into chemical energy."}\n\n',
        'data: {"done":true,"model":"gemini-2.5-flash","hasContent":true}\n\n',
      ])) as FetchLike,
  });

  const result = await keepaliveClient.generateStream(
    {
      educationLevel: 'CLASS_8',
      educationBoard: 'CBSE',
      subject: 'Science',
      topic: 'Photosynthesis',
      language: 'ENGLISH',
    },
    { onDelta: (d) => deltas.push(d) }
  );

  assert.equal(result.aborted, false);
  assert.equal(result.model, 'gemini-2.5-flash');
  assert.equal(deltas.length, 2);
  assert.equal(result.text.includes('keepalive'), false);
  assert.ok(result.text.includes('Photosynthesis'));
});

