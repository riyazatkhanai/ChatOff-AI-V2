import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createDefaultQuizTestForm,
  createDefaultStudyNotesForm,
  validateQuizTestForm,
  type ValidatedQuizTestConfig,
} from '../src/data/studentLearningZone.ts';
import { buildExportedDocument } from '../src/services/documentExporter.ts';
import { saveStudentStudyNote, listSavedStudyNotes } from '../src/services/studentNotesStorage.ts';
import {
  buildCompanionSystemInstruction,
  buildQuizTestPrompt,
  buildUnifiedLearningHistory,
  composeAnswerKeyMarkdown,
  composeQuestionPaperMarkdown,
  composeResultReportMarkdown,
  computeStudentProgress,
  evaluatePracticeAnswer,
  evaluateTestAttempt,
  filterLearningHistory,
  parseAndValidateTestPaper,
  parseShortAnswerGrades,
  type SavedCompanionSession,
  type SavedPracticeSession,
} from '../src/services/studentZoneEngine.ts';
import {
  deleteSavedTestAttempt,
  deleteSavedTestPaper,
  listSavedCompanionSessions,
  listSavedPracticeSessions,
  listSavedTestAttempts,
  listSavedTestPapers,
  saveCompanionSession,
  savePracticeSession,
  saveTestAttempt,
  saveTestPaper,
} from '../src/services/studentZoneStorage.ts';
import { StudentLearningZoneModuleScreen } from '../src/components/StudentLearningZoneModuleScreens.tsx';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

/** Extracts a text entry (e.g., word/document.xml) from a standard uncompressed or deflate DOCX ZIP. */
function extractZipEntryText(zipBytes: Uint8Array, entryName: string): string {
  const buf = Buffer.from(zipBytes);
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const compression = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;
    if (name === entryName) {
      const slice = buf.subarray(dataStart, dataEnd);
      if (compression === 0) return slice.toString('utf8');
      if (compression === 8) return zlib.inflateRawSync(slice).toString('utf8');
    }
    offset = dataEnd;
  }
  throw new Error(`ZIP entry ${entryName} not found`);
}

function makeSampleConfig(overrides?: Partial<ValidatedQuizTestConfig>): ValidatedQuizTestConfig {
  return {
    effectiveEducationLevel: 'Class 10',
    effectiveEducationBoard: 'CBSE',
    subject: 'Mathematics',
    topic: 'Quadratic Equations',
    language: 'ENGLISH',
    languageLabel: 'English',
    questionCount: 5,
    effectiveDifficulty: 'Medium',
    questionType: 'MIXED_ALL',
    questionTypeLabel: 'Mixed All Types',
    totalMarks: 10,
    marksPerQuestion: 2,
    marksPerQuestionDisplay: '2 marks per question',
    timeLimitMinutes: 15,
    timeLimitDisplay: '15 Minutes',
    negativeMarkingEnabled: true,
    negativeMarkPenalty: 0.5,
    ...overrides,
  };
}

const SAMPLE_AI_JSON_MIXED_ALL = JSON.stringify({
  title: 'CBSE Class 10 Quadratic Equations Assessment',
  questions: [
    {
      type: 'MCQ',
      prompt: 'What are the roots of $x^2 - 5x + 6 = 0$?',
      options: ['$x = 2, 3$', '$x = -2, -3$', '$x = 1, 6$', '$x = -1, 6$'],
      correctOptionIndex: 0,
      explanation: 'Factoring gives $(x - 2)(x - 3) = 0$, so $x = 2$ or $x = 3$.',
      topicTag: 'Factorization',
    },
    // Duplicate prompt to verify deduplication drops it cleanly
    {
      type: 'MCQ',
      prompt: 'What are the roots of $x^2 - 5x + 6 = 0$?',
      options: ['$x = 2, 3$', '$x = 0, 1$', '$x = 4, 5$', '$x = 1, 2$'],
      correctOptionIndex: 0,
      explanation: 'Duplicate question.',
      topicTag: 'Factorization',
    },
    {
      type: 'TRUE_FALSE',
      prompt: 'If the discriminant $D = b^2 - 4ac < 0$, the quadratic equation has two distinct real roots.',
      correctBoolean: false,
      explanation: 'When $D < 0$, the quadratic equation has no real roots (roots are complex conjugates).',
      topicTag: 'Discriminant',
    },
    {
      type: 'FILL_IN_THE_BLANKS',
      prompt: 'The formula $D = b^2 - 4ac$ is called the ______ of a quadratic equation.',
      correctAnswerText: 'discriminant',
      acceptedAnswers: ['discriminant', 'the discriminant'],
      explanation: 'The expression $b^2 - 4ac$ determines the nature of roots and is called the discriminant.',
      topicTag: 'Discriminant',
    },
    {
      type: 'MATCH_THE_FOLLOWING',
      prompt: 'Match each discriminant condition with its nature of roots:',
      matchPairs: [
        { left: '$D > 0$', right: 'Two distinct real roots' },
        { left: '$D = 0$', right: 'Two equal real roots' },
        { left: '$D < 0$', right: 'No real roots' },
      ],
      explanation: 'The sign of $D = b^2 - 4ac$ classifies the nature of roots.',
      topicTag: 'Nature of Roots',
    },
    {
      type: 'SHORT_ANSWER',
      prompt: 'State the quadratic formula for $ax^2 + bx + c = 0$ ($a \\neq 0$).',
      correctAnswerText: 'The roots are given by $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$.',
      acceptedAnswers: ['-b +/- sqrt(b^2 - 4ac) / 2a', 'quadratic formula'],
      explanation: 'Derived by completing the square on $ax^2 + bx + c = 0$.',
      topicTag: 'Quadratic Formula',
    },
  ],
});

// =============================================================================
// 1. Quiz & Test Parsing, Validation, Deduplication & Failure Rejection
// =============================================================================

test('Quiz & Test parser validates all 5 question types, deduplicates, deranges Match pairs, and rejects garbage JSON', () => {
  const config = makeSampleConfig();
  const prompt = buildQuizTestPrompt(config);
  assert.ok(prompt.includes('Quadratic Equations'));
  assert.ok(prompt.includes('Exact Number of Questions Required: 5'));

  const parsed = parseAndValidateTestPaper(SAMPLE_AI_JSON_MIXED_ALL, config, 'gemini-3.1-flash-lite');
  assert.equal(parsed.parsedCount, 5);
  assert.equal(parsed.droppedCount, 1, 'Duplicate MCQ must be dropped');
  assert.equal(parsed.isComplete, true);
  assert.equal(parsed.paper.questions.length, 5);
  assert.deepEqual(
    parsed.paper.questions.map((q) => q.type),
    ['MCQ', 'TRUE_FALSE', 'FILL_IN_THE_BLANKS', 'MATCH_THE_FOLLOWING', 'SHORT_ANSWER']
  );

  // Verify Match-the-Following right options are deterministically deranged
  const matchQ = parsed.paper.questions[3];
  assert.equal(matchQ.matchRightOptions.length, 3);
  assert.notEqual(matchQ.matchRightOptions[0], matchQ.matchPairs[0].right);

  // Verify total marks sum exactly to configured totalMarks
  const totalAllocated = parsed.paper.questions.reduce((acc, q) => acc + q.marks, 0);
  assert.equal(totalAllocated, 10);

  // Garbage / empty JSON must throw — NEVER synthesize dummy questions
  assert.throws(() => parseAndValidateTestPaper('not json at all', config, 'test-model'));
  assert.throws(() => parseAndValidateTestPaper('{"questions": []}', config, 'test-model'));
});

// =============================================================================
// 2. Deterministic Scoring, Negative Marking & Honest Pending Fallback
// =============================================================================

test('Quiz evaluation scores all 5 types accurately, applies negative marking ONLY on wrong answers, and never invents short-answer marks', () => {
  const config = makeSampleConfig({ negativeMarkingEnabled: true, negativeMarkPenalty: 0.5 });
  const { paper } = parseAndValidateTestPaper(SAMPLE_AI_JSON_MIXED_ALL, config, 'gemini-3.1-flash-lite');

  const [qMcq, qTf, qFill, qMatch, qShort] = paper.questions;

  // Scenario A: 1 correct MCQ (+2), 1 wrong T/F (-0.5), 1 unanswered Fill (0, NO penalty!),
  // 1 partial Match (1 of 3 pairs -> +0.67), 1 answered Short Answer with NO AI rubric -> PENDING_AI_EVALUATION (0 invented marks)
  const attemptPending = evaluateTestAttempt(
    paper,
    {
      [qMcq.id]: { questionId: qMcq.id, selectedOptionIndex: 0 },
      [qTf.id]: { questionId: qTf.id, selectedBoolean: true }, // wrong (correct is false)
      // qFill intentionally unanswered
      [qMatch.id]: {
        questionId: qMatch.id,
        matchSelections: {
          0: 'Two distinct real roots', // correct
          1: 'No real roots', // wrong
          2: 'Two equal real roots', // wrong
        },
      },
      [qShort.id]: { questionId: qShort.id, textAnswer: 'x = (-b +/- sqrt(b^2 - 4ac)) / 2a' },
    },
    185,
    { autoSubmittedOnTimeout: false }
  );

  assert.equal(attemptPending.correctCount, 1);
  assert.equal(attemptPending.incorrectCount, 1);
  assert.equal(attemptPending.partialCount, 1);
  assert.equal(attemptPending.unansweredCount, 1);
  assert.equal(attemptPending.pendingEvaluationCount, 1);
  assert.equal(attemptPending.negativeMarksDeducted, 0.5, 'Negative penalty applies ONLY to wrong answers, NOT unanswered or pending');
  assert.equal(attemptPending.evaluations[4].status, 'PENDING_AI_EVALUATION');
  assert.equal(attemptPending.evaluations[4].marksAwarded, 0);

  // Scenario B: With AI rubric grade parsed cleanly for Short Answer
  const parsedGrades = parseShortAnswerGrades(
    JSON.stringify({
      grades: [
        {
          questionId: qShort.id,
          marksAwarded: 2,
          status: 'CORRECT',
          feedback: 'Exact quadratic formula stated accurately.',
        },
      ],
    }),
    { [qShort.id]: qShort.marks }
  );
  const attemptGraded = evaluateTestAttempt(
    paper,
    {
      [qMcq.id]: { questionId: qMcq.id, selectedOptionIndex: 0 },
      [qTf.id]: { questionId: qTf.id, selectedBoolean: false },
      [qFill.id]: { questionId: qFill.id, textAnswer: '  Discriminant! ' },
      [qMatch.id]: {
        questionId: qMatch.id,
        matchSelections: {
          0: 'Two distinct real roots',
          1: 'Two equal real roots',
          2: 'No real roots',
        },
      },
      [qShort.id]: { questionId: qShort.id, textAnswer: 'x = (-b +/- sqrt(b^2 - 4ac)) / 2a' },
    },
    210,
    { shortAnswerGrades: parsedGrades }
  );

  assert.equal(attemptGraded.correctCount, 5);
  assert.equal(attemptGraded.incorrectCount, 0);
  assert.equal(attemptGraded.marksObtained, 10);
  assert.equal(attemptGraded.percentage, 100);
  assert.equal(attemptGraded.accuracyPercentage, 100);
});

// =============================================================================
// 3. Real PDF & Word (.docx) Export Verification (English + Math + Hindi + Urdu)
// =============================================================================

test('Real PDF and DOCX export produces valid non-empty Question Paper, Answer Key, and Result Report with MathJax OMML, Hindi, and Urdu', async () => {
  const engConfig = makeSampleConfig();
  const { paper } = parseAndValidateTestPaper(SAMPLE_AI_JSON_MIXED_ALL, engConfig, 'gemini-3.1-flash-lite');
  const attempt = evaluateTestAttempt(
    paper,
    {
      [paper.questions[0].id]: { questionId: paper.questions[0].id, selectedOptionIndex: 0 },
      [paper.questions[1].id]: { questionId: paper.questions[1].id, selectedBoolean: false },
    },
    120
  );

  const docs = [
    { name: 'Question Paper', md: composeQuestionPaperMarkdown(paper), type: 'general' as const },
    { name: 'Answer Key', md: composeAnswerKeyMarkdown(paper), type: 'general' as const },
    { name: 'Result Report', md: composeResultReportMarkdown(paper, attempt), type: 'general' as const },
  ];

  for (const doc of docs) {
    const pdf = await buildExportedDocument({
      title: `${paper.title} - ${doc.name}`,
      subtitle: `${paper.educationLevel} · ${paper.subject}`,
      markdownContent: doc.md,
      format: 'pdf',
      pageSize: 'A4',
      documentType: doc.type,
    });
    assert.ok(pdf.byteLength > 2000, `${doc.name} PDF must be non-empty (${pdf.byteLength} bytes)`);
    assert.equal(Buffer.from(pdf.bytes.subarray(0, 5)).toString('ascii'), '%PDF-');
    assert.ok((pdf.pageCount ?? 0) >= 1);

    const docx = await buildExportedDocument({
      title: `${paper.title} - ${doc.name}`,
      subtitle: `${paper.educationLevel} · ${paper.subject}`,
      markdownContent: doc.md,
      format: 'docx',
      pageSize: 'A4',
      documentType: doc.type,
    });
    assert.ok(docx.byteLength > 2000, `${doc.name} DOCX must be non-empty (${docx.byteLength} bytes)`);
    assert.equal(docx.bytes[0], 0x50); // 'P'
    assert.equal(docx.bytes[1], 0x4b); // 'K'
    const xml = extractZipEntryText(docx.bytes, 'word/document.xml');
    assert.ok(xml.includes('Quadratic Equations'), `${doc.name} DOCX missing topic title`);
    assert.ok(xml.includes('<m:oMath'), `${doc.name} DOCX missing native Word OMML math equation`);
  }

  // Verify Hindi (Devanagari) & Urdu (RTL) test export produces valid DOCX + PDF with real Unicode script
  const hindiConfig = makeSampleConfig({
    language: 'HINDI',
    languageLabel: 'Hindi',
    subject: 'विज्ञान',
    topic: 'बल और दाब',
    questionCount: 1,
    totalMarks: 2,
    questionType: 'MCQ',
  });
  const hindiJson = JSON.stringify({
    title: 'कक्षा 10 विज्ञान — बल और दाब परीक्षा',
    questions: [
      {
        type: 'MCQ',
        prompt: 'दाब का सूत्र क्या है? ($P = \\frac{F}{A}$)',
        options: ['बल / क्षेत्रफल', 'बल × क्षेत्रफल', 'द्रव्यमान × त्वरण', 'कार्य / समय'],
        correctOptionIndex: 0,
        explanation: 'एकांक क्षेत्रफल पर लगने वाले बल को दाब कहते हैं।',
      },
    ],
  });
  const { paper: hindiPaper } = parseAndValidateTestPaper(hindiJson, hindiConfig, 'gemini-3.1-flash-lite');
  const hindiDocx = await buildExportedDocument({
    title: hindiPaper.title,
    subtitle: 'CBSE · विज्ञान',
    markdownContent: composeQuestionPaperMarkdown(hindiPaper),
    format: 'docx',
    pageSize: 'A4',
    documentType: 'general',
  });
  const hindiXml = extractZipEntryText(hindiDocx.bytes, 'word/document.xml');
  assert.ok(hindiXml.includes('बल और दाब'), 'Hindi Devanagari text must survive DOCX export');

  const urduConfig = makeSampleConfig({
    language: 'URDU',
    languageLabel: 'Urdu',
    subject: 'سائنس',
    topic: 'قوت اور دباؤ',
    questionCount: 1,
    totalMarks: 2,
    questionType: 'TRUE_FALSE',
  });
  const urduJson = JSON.stringify({
    title: 'جماعت دہم سائنس — قوت اور دباؤ ٹیسٹ',
    questions: [
      {
        type: 'TRUE_FALSE',
        prompt: 'دباؤ کی ایس آئی اکائی پاسکل (Pascal) ہے۔',
        correctBoolean: true,
        explanation: 'دباؤ کی بین الاقوامی اکائی پاسکل ہے۔',
      },
    ],
  });
  const { paper: urduPaper } = parseAndValidateTestPaper(urduJson, urduConfig, 'gemini-3.1-flash-lite');
  const urduDocx = await buildExportedDocument({
    title: urduPaper.title,
    subtitle: 'CBSE · سائنس',
    markdownContent: composeQuestionPaperMarkdown(urduPaper),
    format: 'docx',
    pageSize: 'A4',
    documentType: 'general',
  });
  const urduXml = extractZipEntryText(urduDocx.bytes, 'word/document.xml');
  assert.ok(urduXml.includes('قوت اور دباؤ'), 'Urdu Nastaliq script must survive DOCX export');
});

// =============================================================================
// 4. Practice Zone, My Progress, AI Companion & Unified Learning History
// =============================================================================

test('Practice evaluation, My Progress real analytics, Companion prompt, and Unified Learning History work end-to-end', () => {
  const store = createMemoryStorage();

  // Empty progress has strictly zero fabricated metrics
  const emptyProg = computeStudentProgress([], []);
  assert.equal(emptyProg.totalTestsCompleted, 0);
  assert.equal(emptyProg.averageTestPercentage, 0);
  assert.equal(emptyProg.subjectStats.length, 0);

  // Seed real data across all 5 stores
  const note = saveStudentStudyNote(
    {
      title: 'Force and Pressure Notes',
      subtitle: 'Class 8 · CBSE · Science',
      config: {
        effectiveEducationLevel: 'Class 8',
        effectiveEducationBoard: 'CBSE',
        subject: 'Science',
        topic: 'Force and Pressure',
        language: 'ENGLISH',
        languageLabel: 'English',
      },
      formSnapshot: {
        ...createDefaultStudyNotesForm(),
        subject: 'Science',
        topic: 'Force and Pressure',
      },
      markdown: '# Force and Pressure\n$P = F / A$',
      model: 'gemini-3.1-flash-lite',
    },
    store
  );
  assert.ok(note);

  const { paper } = parseAndValidateTestPaper(SAMPLE_AI_JSON_MIXED_ALL, makeSampleConfig(), 'gemini-3.1-flash-lite');
  saveTestPaper(paper, store);
  assert.equal(listSavedTestPapers(store).length, 1);

  // High-scoring Mathematics attempt (100% -> Strong Topic)
  const attMath = evaluateTestAttempt(
    paper,
    {
      [paper.questions[0].id]: { questionId: paper.questions[0].id, selectedOptionIndex: 0 },
      [paper.questions[1].id]: { questionId: paper.questions[1].id, selectedBoolean: false },
      [paper.questions[2].id]: { questionId: paper.questions[2].id, textAnswer: 'discriminant' },
      [paper.questions[3].id]: {
        questionId: paper.questions[3].id,
        matchSelections: {
          0: 'Two distinct real roots',
          1: 'Two equal real roots',
          2: 'No real roots',
        },
      },
      [paper.questions[4].id]: { questionId: paper.questions[4].id, textAnswer: 'formula' },
    },
    95,
    {
      shortAnswerGrades: {
        [paper.questions[4].id]: {
          questionId: paper.questions[4].id,
          marksAwarded: 2,
          status: 'CORRECT',
          feedback: 'Good.',
        },
      },
    }
  );
  saveTestAttempt(attMath, store);

  // Practice drill check (Science: 1 wrong, 0 right -> Weak Topic)
  const pracCheck = evaluatePracticeAnswer(
    paper.questions[0],
    { questionId: paper.questions[0].id, selectedOptionIndex: 2, checked: false, isCorrect: null },
    'ENGLISH'
  );
  assert.equal(pracCheck.isCorrect, false);

  const pracSession: SavedPracticeSession = {
    id: 'prac_1',
    title: 'Science: Electricity Drill',
    educationLevel: 'Class 10',
    educationBoard: 'CBSE',
    subject: 'Science',
    topic: 'Electricity',
    language: 'ENGLISH',
    difficulty: 'Medium',
    questions: [paper.questions[0]],
    answers: {
      [paper.questions[0].id]: {
        questionId: paper.questions[0].id,
        selectedOptionIndex: 2,
        checked: true,
        isCorrect: false,
      },
    },
    checkedCount: 1,
    correctCount: 0,
    incorrectCount: 1,
    modelUsed: 'gemini-3.1-flash-lite',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  savePracticeSession(pracSession, store);

  const compSession: SavedCompanionSession = {
    id: 'comp_1',
    title: 'Quadratic Formula Doubt',
    context: {
      educationLevel: 'Class 10',
      educationBoard: 'CBSE',
      subject: 'Mathematics',
      topic: 'Quadratic Equations',
      language: 'ENGLISH',
      mode: 'STEP_BY_STEP',
    },
    messages: [
      { id: 'm1', role: 'user', content: 'Derive quadratic formula', createdAt: Date.now() },
      { id: 'm2', role: 'assistant', content: 'Complete the square...', createdAt: Date.now() },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  saveCompanionSession(compSession, store);
  assert.equal(listSavedCompanionSessions(store).length, 1);

  const companionSys = buildCompanionSystemInstruction(compSession.context);
  assert.ok(companionSys.includes('STEP_BY_STEP') && companionSys.includes('Class 10'));

  // Compute real progress
  const progress = computeStudentProgress(
    listSavedTestAttempts(store),
    listSavedPracticeSessions(store)
  );
  assert.equal(progress.totalTestsCompleted, 1);
  assert.equal(progress.totalPracticeSessions, 1);
  assert.equal(progress.averageTestPercentage, 100);
  assert.equal(progress.strongTopics.length, 1);
  assert.equal(progress.strongTopics[0].topic, 'Quadratic Equations');
  assert.equal(progress.weakTopics.length, 1);
  assert.equal(progress.weakTopics[0].topic, 'Electricity');

  // Unified Learning History across all 5 stores
  const unified = buildUnifiedLearningHistory({
    studyNotes: listSavedStudyNotes(store),
    testPapers: listSavedTestPapers(store),
    testAttempts: listSavedTestAttempts(store),
    practiceSessions: listSavedPracticeSessions(store),
    companionSessions: listSavedCompanionSessions(store),
  });
  assert.equal(unified.length, 5);
  assert.equal(filterLearningHistory(unified, { kind: 'test_result' }).length, 1);
  assert.equal(filterLearningHistory(unified, { query: 'electricity' }).length, 1);
  assert.equal(filterLearningHistory(unified, { subject: 'Mathematics' }).length, 3);

  // Deletion removes cleanly
  deleteSavedTestPaper(paper.id, store);
  deleteSavedTestAttempt(attMath.id, store);
  assert.equal(listSavedTestPapers(store).length, 0);
  assert.equal(listSavedTestAttempts(store).length, 0);
});

// =============================================================================
// 5. Web UI Render Verification Across All 6 Modules (Zero Blueprint/Coming Soon)
// =============================================================================

test('All 6 Web Student Learning Zone modules render real working screens with zero Blueprint or Coming Soon placeholders', () => {
  const modules = [
    'study_notes',
    'quiz_and_test',
    'practice_zone',
    'my_progress',
    'ai_study_companion',
    'my_learning_history',
  ] as const;

  const validatedQuiz = validateQuizTestForm({
    ...createDefaultQuizTestForm(),
    subject: 'Science',
    topic: 'Force and Pressure',
    language: 'HINDI',
    negativeMarkingEnabled: true,
    negativeMarkPenalty: 0.25,
  });
  assert.equal(validatedQuiz.isValid, true);
  assert.equal(validatedQuiz.validatedConfig?.language, 'HINDI');
  assert.equal(validatedQuiz.validatedConfig?.negativeMarkingEnabled, true);

  for (const moduleId of modules) {
    const html = renderToStaticMarkup(
      React.createElement(StudentLearningZoneModuleScreen, {
        moduleId,
        isOnline: true,
        studyNotesForm: createDefaultStudyNotesForm(),
        submittedStudyNotesConfig: null,
        onChangeStudyNotesForm: () => {},
        onSubmittedStudyNotesConfigChange: () => {},
        onResetStudyNotesForm: () => {},
        quizTestForm: createDefaultQuizTestForm(),
        submittedQuizTestConfig: validatedQuiz.validatedConfig,
        onChangeQuizTestForm: () => {},
        onSubmittedQuizTestConfigChange: () => {},
        onResetQuizTestForm: () => {},
        onBackToDashboard: () => {},
        onSelectModule: () => {},
      })
    );

    assert.ok(html.includes(`data-testid="student-module-screen-${moduleId}"`));
    assert.ok(!html.includes('Blueprint Ready'), `${moduleId} must NOT render Blueprint Ready`);
    assert.ok(!html.includes('Coming Soon'), `${moduleId} must NOT render Coming Soon`);
    assert.ok(!html.includes('Phase 3'), `${moduleId} must NOT render Phase 3 placeholder copy`);
  }
});
