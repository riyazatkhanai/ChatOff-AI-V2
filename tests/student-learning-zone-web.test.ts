import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeScreen } from '../src/components/HomeScreen.tsx';
import { StudentLearningZoneDashboard } from '../src/components/StudentLearningZoneDashboard.tsx';
import {
  QuizTestWebScreen,
  StudentLearningZoneModuleScreen,
  StudyNotesWebScreen,
} from '../src/components/StudentLearningZoneModuleScreens.tsx';
import {
  ADDITIONAL_STUDENT_MODULES,
  createDefaultQuizTestForm,
  createDefaultStudyNotesForm,
  EDUCATION_BOARD_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  isStudentLearningZoneModuleId,
  LEARNING_LANGUAGE_OPTIONS,
  PRIMARY_STUDENT_MODULES,
  QUIZ_DIFFICULTY_OPTIONS,
  QUIZ_QUESTION_COUNT_OPTIONS,
  QUIZ_QUESTION_TYPE_OPTIONS,
  QUIZ_TIME_LIMIT_OPTIONS,
  STUDENT_LEARNING_ZONE_META,
  STUDENT_LEARNING_ZONE_MODULE_IDS,
  STUDENT_LEARNING_ZONE_MODULES,
  syncMarksForQuestionCountChange,
  validateQuizTestForm,
  validateStudyNotesForm,
} from '../src/data/studentLearningZone.ts';
import {
  areScreensEqual,
  extractScreenFromHistoryState,
  parseScreenFromHash,
  parseStoredRoute,
  resolveInitialScreen,
  screenToHash,
  syncScreenToHistory,
  type HistoryLike,
} from '../src/services/navigationHistory.ts';
import type { AppScreen, StudentLearningZoneModuleId } from '../src/types/chat.ts';

const ROOT = process.cwd();

function readFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function expandElementTree(node: ReactNode): ReactNode {
  if (
    node == null ||
    typeof node === 'boolean' ||
    typeof node === 'string' ||
    typeof node === 'number'
  ) {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map(expandElementTree);
  }
  if (!isValidElement(node)) {
    return node;
  }
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === 'function') {
    const fn = el.type as (props: Record<string, unknown>) => ReactNode;
    return expandElementTree(fn(el.props));
  }
  if (el.props && 'children' in el.props) {
    return React.cloneElement(el, {}, expandElementTree(el.props.children as ReactNode));
  }
  return el;
}

function collectElements(
  node: ReactNode,
  predicate: (el: ReactElement<Record<string, unknown>>) => boolean,
  acc: Array<ReactElement<Record<string, unknown>>> = []
): Array<ReactElement<Record<string, unknown>>> {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, predicate, acc);
    return acc;
  }
  if (!isValidElement(node)) return acc;
  const el = node as ReactElement<Record<string, unknown>>;
  if (predicate(el)) acc.push(el);
  if (el.props && 'children' in el.props) {
    collectElements(el.props.children as ReactNode, predicate, acc);
  }
  return acc;
}

// ============================================================================
// 1. Web Home Screen Integration (Student Learning Zone + Teacher Toolkit)
// ============================================================================

test('Web Home screen displays both Student Learning Zone and Teacher Toolkit cards and navigates cleanly', () => {
  let currentScreen: AppScreen = { type: 'tab', tab: 'home' };

  const tree = expandElementTree(
    React.createElement(HomeScreen, {
      serviceStatus: {
        kind: 'online',
        model: 'chatoff',
        provider: 'chatoff',
        rateLimitPerMinute: 60,
      },
      isOnline: true,
      onSelectSubject: () => {},
      onOpenTeacherToolkit: () => {
        currentScreen = { type: 'teacher_toolkit' };
      },
      onOpenStudentLearningZone: () => {
        currentScreen = { type: 'student_learning_zone' };
      },
    })
  );

  const studentCards = collectElements(
    tree,
    (el) => el.type === 'button' && el.props['data-testid'] === 'home-student-learning-zone-card'
  );
  const teacherCards = collectElements(
    tree,
    (el) => el.type === 'button' && el.props['data-testid'] === 'home-teacher-toolkit-card'
  );

  assert.equal(studentCards.length, 1);
  assert.equal(teacherCards.length, 1);

  // Clicking Student Learning Zone opens its dashboard
  (studentCards[0].props.onClick as () => void)();
  assert.deepEqual(currentScreen, { type: 'student_learning_zone' });

  // Clicking Teacher Toolkit still opens Teacher Toolkit
  (teacherCards[0].props.onClick as () => void)();
  assert.deepEqual(currentScreen, { type: 'teacher_toolkit' });

  // Verify exact Home card copy & vertical ordering
  const homeHtml = renderToStaticMarkup(
    React.createElement(HomeScreen, {
      serviceStatus: {
        kind: 'online',
        model: 'chatoff',
        provider: 'chatoff',
        rateLimitPerMinute: 60,
      },
      isOnline: true,
      onSelectSubject: () => {},
      onOpenTeacherToolkit: () => {},
      onOpenStudentLearningZone: () => {},
    })
  );

  assert.ok(homeHtml.includes('Student Learning Zone'));
  assert.ok(homeHtml.includes('Your AI-Powered Learning Workspace'));
  assert.ok(homeHtml.includes('Learn · Understand · Practice · Evaluate · Improve'));
  assert.ok(homeHtml.includes('Teacher Toolkit'));

  const startIdx = homeHtml.indexOf('Start New Chat');
  const studentIdx = homeHtml.indexOf('data-testid="home-student-learning-zone-card"');
  const teacherIdx = homeHtml.indexOf('data-testid="home-teacher-toolkit-card"');
  const subjectsIdx = homeHtml.indexOf('Learning Subjects');
  assert.ok(startIdx > -1 && studentIdx > startIdx && teacherIdx > studentIdx && subjectsIdx > teacherIdx);
});

// ============================================================================
// 2. Dashboard Navigation & All Six Module Screens
// ============================================================================

test('Student Learning Zone dashboard renders all 6 modules with clickable navigation and distinct module screens', () => {
  assert.equal(STUDENT_LEARNING_ZONE_MODULES.length, 6);
  assert.deepEqual(
    PRIMARY_STUDENT_MODULES.map((m) => m.id),
    ['study_notes', 'quiz_and_test']
  );
  assert.deepEqual(
    ADDITIONAL_STUDENT_MODULES.map((m) => m.id),
    ['practice_zone', 'my_progress', 'ai_study_companion', 'my_learning_history']
  );

  const navigated: StudentLearningZoneModuleId[] = [];
  let backedToHome = false;

  const dashTree = expandElementTree(
    React.createElement(StudentLearningZoneDashboard, {
      onBackToHome: () => {
        backedToHome = true;
      },
      onOpenSettings: () => {},
      onSelectModule: (id) => {
        navigated.push(id);
      },
    })
  );

  for (const mod of STUDENT_LEARNING_ZONE_MODULES) {
    const cards = collectElements(
      dashTree,
      (el) => el.type === 'button' && el.props['data-testid'] === `student-zone-module-card-${mod.id}`
    );
    assert.equal(cards.length, 1, `Missing dashboard card for ${mod.id}`);
    (cards[0].props.onClick as () => void)();
  }
  assert.deepEqual(navigated, [...STUDENT_LEARNING_ZONE_MODULE_IDS]);

  const backBtns = collectElements(
    dashTree,
    (el) => el.type === 'button' && el.props['data-testid'] === 'student-zone-back-to-home-btn'
  );
  assert.equal(backBtns.length, 1);
  (backBtns[0].props.onClick as () => void)();
  assert.equal(backedToHome, true);

  // Render all 6 module screens and confirm distinct content + Back button
  const renderedByModule = new Map<StudentLearningZoneModuleId, string>();
  for (const mod of STUDENT_LEARNING_ZONE_MODULES) {
    const html = renderToStaticMarkup(
      React.createElement(StudentLearningZoneModuleScreen, {
        moduleId: mod.id,
        studyNotesForm: createDefaultStudyNotesForm(),
        submittedStudyNotesConfig: null,
        onChangeStudyNotesForm: () => {},
        onSubmittedStudyNotesConfigChange: () => {},
        onResetStudyNotesForm: () => {},
        quizTestForm: createDefaultQuizTestForm(),
        submittedQuizTestConfig: null,
        onChangeQuizTestForm: () => {},
        onSubmittedQuizTestConfigChange: () => {},
        onResetQuizTestForm: () => {},
        onBackToDashboard: () => {},
        onSelectModule: () => {},
      })
    ).replaceAll('&amp;', '&');
    renderedByModule.set(mod.id, html);

    assert.ok(html.includes(`data-testid="student-module-screen-${mod.id}"`));
    assert.ok(html.includes(mod.title));
    assert.ok(html.includes('data-testid="back-to-student-zone-btn"'));
    assert.ok(html.includes('Back to Student Learning Zone'));
  }

  assert.equal(new Set(renderedByModule.values()).size, 6);

  // Verify Study Notes form renders all options & Generate button
  const studyHtml = renderedByModule.get('study_notes')!;
  assert.ok(studyHtml.includes('Generate Study Notes'));
  for (const lvl of EDUCATION_LEVEL_OPTIONS) {
    assert.ok(studyHtml.includes(lvl.label), `Study Notes missing level ${lvl.label}`);
  }
  for (const brd of EDUCATION_BOARD_OPTIONS) {
    assert.ok(studyHtml.includes(brd.label), `Study Notes missing board ${brd.label}`);
  }
  for (const lang of LEARNING_LANGUAGE_OPTIONS) {
    assert.ok(studyHtml.includes(lang.label), `Study Notes missing language ${lang.label}`);
  }

  // Verify Quiz & Test form renders all options & real Generate & Start Test CTA (zero Blueprint)
  const quizHtml = renderedByModule.get('quiz_and_test')!;
  assert.ok(quizHtml.includes('Generate & Start Test'));
  assert.ok(!quizHtml.includes('Quiz & Test Blueprint Ready'));
  for (const [, html] of renderedByModule) {
    assert.ok(!html.includes('Coming Soon'), 'No Student Learning Zone module should render Coming Soon');
    assert.ok(!html.includes('Blueprint Ready'), 'No Student Learning Zone module should render Blueprint Ready');
  }
  for (const qty of QUIZ_QUESTION_COUNT_OPTIONS) {
    assert.ok(quizHtml.includes(qty.label), `Quiz & Test missing quantity ${qty.label}`);
  }
  for (const diff of QUIZ_DIFFICULTY_OPTIONS) {
    assert.ok(quizHtml.includes(diff.label), `Quiz & Test missing difficulty ${diff.label}`);
  }
  for (const qt of QUIZ_QUESTION_TYPE_OPTIONS) {
    assert.ok(quizHtml.includes(qt.label), `Quiz & Test missing type ${qt.label}`);
  }
  for (const tl of QUIZ_TIME_LIMIT_OPTIONS) {
    assert.ok(quizHtml.includes(tl.label), `Quiz & Test missing time limit ${tl.label}`);
  }

  // Verify custom class & board inputs render when OTHER_CUSTOM / CUSTOM are selected
  const customStudyHtml = renderToStaticMarkup(
    React.createElement(StudyNotesWebScreen, {
      form: {
        ...createDefaultStudyNotesForm(),
        educationLevel: 'OTHER_CUSTOM',
        educationBoard: 'CUSTOM',
      },
      submittedConfig: null,
      onChangeForm: () => {},
      onSubmittedConfigChange: () => {},
      onResetForm: () => {},
      onBackToDashboard: () => {},
    })
  );
  assert.ok(customStudyHtml.includes('data-testid="study-notes-custom-education-level-input"'));
  assert.ok(customStudyHtml.includes('data-testid="study-notes-custom-education-board-input"'));

  const customQuizHtml = renderToStaticMarkup(
    React.createElement(QuizTestWebScreen, {
      form: {
        ...createDefaultQuizTestForm(),
        educationLevel: 'OTHER_CUSTOM',
        educationBoard: 'CUSTOM',
        questionCountOption: 'CUSTOM',
        difficultyOption: 'CUSTOM',
        timeLimitOption: 'CUSTOM',
      },
      submittedConfig: null,
      onChangeForm: () => {},
      onSubmittedConfigChange: () => {},
      onResetForm: () => {},
      onBackToDashboard: () => {},
    })
  );
  assert.ok(customQuizHtml.includes('data-testid="quiz-test-custom-education-level-input"'));
  assert.ok(customQuizHtml.includes('data-testid="quiz-test-custom-education-board-input"'));
  assert.ok(customQuizHtml.includes('data-testid="quiz-custom-question-count-input"'));
  assert.ok(customQuizHtml.includes('data-testid="quiz-custom-difficulty-input"'));
  assert.ok(customQuizHtml.includes('data-testid="quiz-custom-time-limit-input"'));
});

// ============================================================================
// 3. Study Notes & Quiz/Test Validation Rules (Custom Values & Marks Check)
// ============================================================================

test('Study Notes validation enforces required fields and custom class/board inputs accurately', () => {
  const emptyInvalid = validateStudyNotesForm({
    ...createDefaultStudyNotesForm(),
    educationLevel: 'OTHER_CUSTOM',
    customEducationLevel: '  ',
    educationBoard: 'CUSTOM',
    customEducationBoard: '',
    subject: '',
    topic: '   ',
  });
  assert.equal(emptyInvalid.isValid, false);
  assert.ok(emptyInvalid.customEducationLevelError);
  assert.ok(emptyInvalid.customEducationBoardError);
  assert.ok(emptyInvalid.subjectError);
  assert.ok(emptyInvalid.topicError);
  assert.equal(emptyInvalid.validatedConfig, null);

  const validCustom = validateStudyNotesForm({
    educationLevel: 'OTHER_CUSTOM',
    customEducationLevel: 'B.Sc. Physics Semester 1',
    educationBoard: 'CUSTOM',
    customEducationBoard: 'Mumbai University NEP',
    subject: 'Physics',
    topic: 'Force and Pressure',
    language: 'URDU',
  });
  assert.equal(validCustom.isValid, true);
  assert.deepEqual(validCustom.validatedConfig, {
    effectiveEducationLevel: 'B.Sc. Physics Semester 1',
    effectiveEducationBoard: 'Mumbai University NEP',
    subject: 'Physics',
    topic: 'Force and Pressure',
    language: 'URDU',
    languageLabel: 'Urdu',
  });
});

test('Quiz & Test validation enforces question count, custom difficulty, marks consistency, and time limit', () => {
  const inconsistentMarks = validateQuizTestForm({
    ...createDefaultQuizTestForm(),
    subject: 'Mathematics',
    topic: 'Quadratic Equations',
    questionCountOption: 'Q10',
    totalMarksInput: '13',
  });
  assert.equal(inconsistentMarks.isValid, false);
  assert.ok(inconsistentMarks.totalMarksError?.includes('do not divide evenly'));

  const tooLowMarks = validateQuizTestForm({
    ...createDefaultQuizTestForm(),
    subject: 'Mathematics',
    topic: 'Quadratic Equations',
    questionCountOption: 'Q20',
    totalMarksInput: '5',
  });
  assert.equal(tooLowMarks.isValid, false);
  assert.ok(tooLowMarks.totalMarksError?.includes('minimum 0.5 marks'));

  const invalidCustoms = validateQuizTestForm({
    ...createDefaultQuizTestForm(),
    subject: 'Science',
    topic: 'Force and Pressure',
    questionCountOption: 'CUSTOM',
    customQuestionCount: '0',
    difficultyOption: 'CUSTOM',
    customDifficulty: '  ',
    totalMarksInput: '20',
    timeLimitOption: 'CUSTOM',
    customTimeLimitMinutes: '400',
  });
  assert.equal(invalidCustoms.isValid, false);
  assert.ok(invalidCustoms.customQuestionCountError);
  assert.ok(invalidCustoms.customDifficultyError);
  assert.ok(invalidCustoms.customTimeLimitError);

  // Valid quiz with half-mark consistency and custom board refinement
  const validQuiz = validateQuizTestForm({
    educationLevel: 'CLASS_9',
    customEducationLevel: '',
    educationBoard: 'OTHER_STATE_BOARD',
    customEducationBoard: 'Karnataka SSLC',
    subject: 'Science',
    topic: 'Force and Pressure',
    questionCountOption: 'Q20',
    customQuestionCount: '',
    difficultyOption: 'OLYMPIAD',
    customDifficulty: '',
    questionType: 'MIXED_OBJECTIVE',
    totalMarksInput: '30',
    timeLimitOption: 'CUSTOM',
    customTimeLimitMinutes: '25',
  });
  assert.equal(validQuiz.isValid, true);
  assert.equal(validQuiz.validatedConfig?.effectiveEducationBoard, 'Other State Board (Karnataka SSLC)');
  assert.equal(validQuiz.validatedConfig?.questionCount, 20);
  assert.equal(validQuiz.validatedConfig?.totalMarks, 30);
  assert.equal(validQuiz.validatedConfig?.marksPerQuestionDisplay, '1.5 marks per question');
  assert.equal(validQuiz.validatedConfig?.timeLimitMinutes, 25);
  assert.equal(validQuiz.validatedConfig?.timeLimitDisplay, '25 Minutes');

  // Changing question count preset keeps default 1-mark-per-question synced
  const synced = syncMarksForQuestionCountChange(createDefaultQuizTestForm(), 'Q30');
  assert.equal(synced.questionCountOption, 'Q30');
  assert.equal(synced.totalMarksInput, '30');
});

// ============================================================================
// 4. Browser Back/Forward, Refresh Persistence & Android–Web Parity
// ============================================================================

test('navigationHistory handles Student Learning Zone routes, refresh restoration, and browser back/forward', () => {
  const screens: AppScreen[] = [
    { type: 'student_learning_zone' },
    ...STUDENT_LEARNING_ZONE_MODULE_IDS.map(
      (moduleId): AppScreen => ({ type: 'student_learning_zone_module', moduleId })
    ),
  ];

  for (const screen of screens) {
    const hash = screenToHash(screen);
    const parsed = parseScreenFromHash(hash);
    assert.ok(parsed, `Hash ${hash} must parse back to AppScreen`);
    assert.ok(areScreensEqual(screen, parsed));
    assert.deepEqual(parseStoredRoute(JSON.stringify(screen)), screen);

    // Refreshing a module route restores the exact route from hash or sessionStorage (never snaps to Home)
    assert.deepEqual(resolveInitialScreen(hash, null, null), screen);
    assert.deepEqual(resolveInitialScreen('', null, JSON.stringify(screen)), screen);
  }

  assert.deepEqual(parseScreenFromHash('#student-learning-zone/unknown-mod'), {
    type: 'student_learning_zone',
  });
  assert.equal(isStudentLearningZoneModuleId('invalid_mod'), false);

  const calls: Array<{ method: 'push' | 'replace'; url: string }> = [];
  const mockHistory: HistoryLike = {
    state: null,
    pushState(data, _unused, url) {
      mockHistory.state = data;
      calls.push({ method: 'push', url: String(url ?? '') });
    },
    replaceState(data, _unused, url) {
      mockHistory.state = data;
      calls.push({ method: 'replace', url: String(url ?? '') });
    },
  };

  assert.equal(syncScreenToHistory(mockHistory, { type: 'tab', tab: 'home' }, 'replace'), true);
  assert.equal(
    syncScreenToHistory(mockHistory, { type: 'student_learning_zone' }, 'push'),
    true
  );
  assert.equal(
    syncScreenToHistory(
      mockHistory,
      { type: 'student_learning_zone_module', moduleId: 'study_notes' },
      'push'
    ),
    true
  );
  // Duplicate push suppressed
  assert.equal(
    syncScreenToHistory(
      mockHistory,
      { type: 'student_learning_zone_module', moduleId: 'study_notes' },
      'push'
    ),
    false
  );
  assert.deepEqual(extractScreenFromHistoryState(mockHistory.state), {
    type: 'student_learning_zone_module',
    moduleId: 'study_notes',
  });
  assert.equal(
    syncScreenToHistory(
      mockHistory,
      { type: 'student_learning_zone_module', moduleId: 'quiz_and_test' },
      'push'
    ),
    true
  );
  assert.deepEqual(
    calls.map((c) => c.url),
    [
      '#home',
      '#student-learning-zone',
      '#student-learning-zone/study_notes',
      '#student-learning-zone/quiz_and_test',
    ]
  );
});

test('Web Preview Student Learning Zone stays in strict 1-to-1 parity with native Android Phase 1', () => {
  const androidModels = readFile(
    'android/app/src/main/java/com/chatoff/ai/domain/model/StudentLearningZoneModels.kt'
  );

  assert.ok(androidModels.includes(STUDENT_LEARNING_ZONE_META.title));
  assert.ok(androidModels.includes(STUDENT_LEARNING_ZONE_META.homeSubtitle));
  assert.ok(androidModels.includes(STUDENT_LEARNING_ZONE_META.homeTagline));

  for (const mod of STUDENT_LEARNING_ZONE_MODULES) {
    assert.ok(androidModels.includes(`routeKey = "${mod.id}"`), `Android missing routeKey ${mod.id}`);
    assert.ok(androidModels.includes(`title = "${mod.title}"`), `Android missing module title ${mod.title}`);
  }
  for (const lvl of EDUCATION_LEVEL_OPTIONS) {
    assert.ok(androidModels.includes(`"${lvl.label}"`), `Android missing level ${lvl.label}`);
  }
  for (const brd of EDUCATION_BOARD_OPTIONS) {
    assert.ok(androidModels.includes(`"${brd.label}"`), `Android missing board ${brd.label}`);
  }
  for (const lang of LEARNING_LANGUAGE_OPTIONS) {
    assert.ok(androidModels.includes(`"${lang.label}"`), `Android missing language ${lang.label}`);
  }
  for (const qty of QUIZ_QUESTION_COUNT_OPTIONS) {
    assert.ok(androidModels.includes(`"${qty.label}"`), `Android missing quantity ${qty.label}`);
  }
  for (const diff of QUIZ_DIFFICULTY_OPTIONS) {
    assert.ok(androidModels.includes(`"${diff.label}"`), `Android missing difficulty ${diff.label}`);
  }
  for (const qt of QUIZ_QUESTION_TYPE_OPTIONS) {
    assert.ok(androidModels.includes(`"${qt.label}"`), `Android missing question type ${qt.label}`);
  }
  for (const tl of QUIZ_TIME_LIMIT_OPTIONS) {
    assert.ok(androidModels.includes(`"${tl.label}"`), `Android missing time limit ${tl.label}`);
  }

  // Responsive & accessible touch targets check across new Web components
  const dashSrc = readFile('src/components/StudentLearningZoneDashboard.tsx');
  const modSrc = readFile('src/components/StudentLearningZoneModuleScreens.tsx');
  assert.ok(dashSrc.includes('min-h-[44px] min-w-[44px]') && dashSrc.includes('pb-safe'));
  assert.ok(modSrc.includes('min-h-[44px] min-w-[44px]') && modSrc.includes('pb-safe'));
});
