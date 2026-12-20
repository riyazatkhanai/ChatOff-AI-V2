import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeScreen } from '../src/components/HomeScreen.tsx';
import { TeacherToolkitDashboard } from '../src/components/TeacherToolkitDashboard.tsx';
import {
  AcademicPlannerScreen,
  AssessmentEvaluationScreen,
  LessonPlanCreatorScreen,
  QuestionPaperGeneratorScreen,
  TeacherToolkitModuleScreen,
  TeachingAssistantScreen,
  WorksheetGeneratorScreen,
} from '../src/components/TeacherToolkitModuleScreens.tsx';
import {
  getTeacherToolkitModuleById,
  isTeacherToolkitModuleId,
  TEACHER_TOOLKIT_META,
  TEACHER_TOOLKIT_MODULE_IDS,
  TEACHER_TOOLKIT_MODULES,
} from '../src/data/teacherToolkit.ts';
import {
  buildToolkitSuggestedMetadata,
  createDefaultInputs,
  validateAndBuildToolkitPrompt,
} from '../src/services/teacherToolkitPrompts.ts';
import { buildExportedDocument } from '../src/services/documentExporter.ts';
import {
  areScreensEqual,
  extractScreenFromHistoryState,
  parseScreenFromHash,
  parseStoredRoute,
  screenToHash,
  syncScreenToHistory,
  type HistoryLike,
} from '../src/services/navigationHistory.ts';
import type { AppScreen, TeacherToolkitModuleId } from '../src/types/chat.ts';

const ROOT = process.cwd();

function readFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function expandElementTree(node: ReactNode): ReactNode {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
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
// 1. Home Page Integration & Real Click Navigation to Teacher Toolkit
// ============================================================================

test('Home Page places Teacher Toolkit card correctly and clicking it opens Teacher Toolkit dashboard', () => {
  assert.equal(TEACHER_TOOLKIT_META.title, 'Teacher Toolkit');
  assert.equal(TEACHER_TOOLKIT_META.homeSubtitle, 'Your AI-Powered Teaching Workspace');
  assert.equal(TEACHER_TOOLKIT_META.homeSupportingText, 'Plan · Create · Teach · Evaluate');
  assert.equal(
    TEACHER_TOOLKIT_META.dashboardSubtitle,
    'Everything you need to plan, create and teach better.'
  );

  let currentScreen: AppScreen = { type: 'tab', tab: 'home' };
  const tree = expandElementTree(
    React.createElement(HomeScreen, {
      serviceStatus: { kind: 'online', model: 'chatoff', provider: 'chatoff', rateLimitPerMinute: 60 },
      isOnline: true,
      onSelectSubject: () => {},
      onOpenTeacherToolkit: () => {
        currentScreen = { type: 'teacher_toolkit' };
      },
    })
  );

  const toolkitCards = collectElements(
    tree,
    (el) => el.type === 'button' && el.props['data-testid'] === 'home-teacher-toolkit-card'
  );
  assert.equal(toolkitCards.length, 1);
  assert.equal(toolkitCards[0].props.type, 'button');
  assert.equal(typeof toolkitCards[0].props.onClick, 'function');

  (toolkitCards[0].props.onClick as () => void)();
  assert.deepEqual(currentScreen, { type: 'teacher_toolkit' });

  const webHome = readFile('src/components/HomeScreen.tsx');
  const startNewChatIdx = webHome.indexOf('onClick={() => onSelectSubject(START_NEW_CHAT_OPTION)}');
  const teacherToolkitIdx = webHome.indexOf('data-testid="home-teacher-toolkit-card"');
  const learningSubjectsIdx = webHome.indexOf('{EDUCATIONAL_SUBJECTS.map(');
  assert.ok(startNewChatIdx > -1 && teacherToolkitIdx > -1 && learningSubjectsIdx > -1);
  assert.ok(startNewChatIdx < teacherToolkitIdx && teacherToolkitIdx < learningSubjectsIdx);

  const androidHome = readFile('android/app/src/main/java/com/chatoff/ai/ui/screens/HomeScreen.kt');
  const ktStartIdx = androidHome.indexOf('StartNewChatTileCard(');
  const ktToolkitIdx = androidHome.indexOf('TeacherToolkitEntryCard(');
  const ktSubjectsIdx = androidHome.indexOf('HomeScreenBranding.LEARNING_SUBJECTS_LABEL');
  assert.ok(ktStartIdx > -1 && ktToolkitIdx > -1 && ktSubjectsIdx > -1);
  assert.ok(ktStartIdx < ktToolkitIdx && ktToolkitIdx < ktSubjectsIdx);
  assert.ok(!androidHome.includes('onOpenTeacherToolkit: () -> Unit = {}'));
});

// ============================================================================
// 2. Dashboard & All Six Working Module Screens Render Distinct Forms
// ============================================================================

test('All six Teacher Toolkit modules render interactive working forms and Back navigation', () => {
  const renderedHtmlByModule = new Map<TeacherToolkitModuleId, string>();

  const dashHtml = renderToStaticMarkup(
    React.createElement(TeacherToolkitDashboard, {
      onBackToHome: () => {},
      onOpenSettings: () => {},
      onSelectModule: () => {},
    })
  ).replaceAll('&amp;', '&');

  for (const mod of TEACHER_TOOLKIT_MODULES) {
    assert.ok(dashHtml.includes(`data-testid="toolkit-module-card-${mod.id}"`));
    assert.ok(dashHtml.includes(mod.title));

    const html = renderToStaticMarkup(
      React.createElement(TeacherToolkitModuleScreen, {
        moduleId: mod.id,
        isOnline: true,
        onBackToToolkit: () => {},
      })
    ).replaceAll('&amp;', '&');
    renderedHtmlByModule.set(mod.id, html);

    assert.ok(html.includes(`data-testid="toolkit-module-screen-${mod.id}"`));
    assert.ok(html.includes(mod.title));
    assert.ok(html.includes(mod.workspaceTitle));
    assert.ok(html.includes('Back to Teacher Toolkit'));
    assert.ok(html.includes('<form'), `${mod.title} must render an interactive form`);
    assert.ok(html.includes('data-testid="toolkit-generate-btn"'), `${mod.title} must render a Generate button`);
    assert.ok(html.includes('data-testid="back-to-teacher-toolkit-btn"'));
    assert.ok(html.includes('data-testid="back-to-teacher-toolkit-footer-btn"'));
    assert.ok(!html.includes('next phase'), `${mod.title} must not contain dummy next-phase placeholder copy`);
  }

  assert.equal(new Set(renderedHtmlByModule.values()).size, 6);

  // Verify all six dedicated exported components render their tailored inputs
  const pairs: Array<[TeacherToolkitModuleId, React.ComponentType<{ onBackToToolkit: () => void; isOnline?: boolean }>, string]> = [
    ['lesson_plan_creator', LessonPlanCreatorScreen, 'Learning Objectives'],
    ['worksheet_generator', WorksheetGeneratorScreen, 'Question Count'],
    ['question_paper_generator', QuestionPaperGeneratorScreen, 'Total Marks'],
    ['teaching_assistant', TeachingAssistantScreen, 'Teaching Topic or Classroom Problem'],
    ['assessment_evaluation', AssessmentEvaluationScreen, 'Student Answer'],
    ['academic_planner', AcademicPlannerScreen, 'Available Teaching Days'],
  ];

  for (const [id, Component, expectedLabel] of pairs) {
    const def = getTeacherToolkitModuleById(id);
    const html = renderToStaticMarkup(
      React.createElement(Component, { onBackToToolkit: () => {}, isOnline: true })
    ).replaceAll('&amp;', '&');
    assert.ok(html.includes(def.title));
    assert.ok(html.includes(expectedLabel), `${def.title} missing expected input label: ${expectedLabel}`);
  }

  assert.equal(TEACHER_TOOLKIT_MODULES.length, 6);
  for (const id of TEACHER_TOOLKIT_MODULE_IDS) {
    assert.equal(isTeacherToolkitModuleId(id), true);
  }
  assert.equal(isTeacherToolkitModuleId('nonexistent_module'), false);
});

// ============================================================================
// 3. Input Validation, Prompt Construction & PDF / Word Export Engine
// ============================================================================

test('Validation rejects incomplete inputs and builds structured prompts + PDF/Word exports for all 6 modules', async () => {
  // Invalid empty inputs must fail with fieldErrors
  for (const id of TEACHER_TOOLKIT_MODULE_IDS) {
    const defaults = createDefaultInputs(id);
    const res = validateAndBuildToolkitPrompt(id, defaults);
    assert.equal(res.ok, false, `${id} default empty inputs should fail validation`);
    if (!res.ok) {
      assert.ok(res.error.length > 0);
      assert.ok(Object.keys(res.fieldErrors ?? {}).length > 0);
    }
  }

  // Valid inputs for all 6 modules must pass validation and construct system + user prompts
  const validCases: Array<{ id: TeacherToolkitModuleId; inputs: Record<string, unknown>; expectedSnippet: string }> = [
    {
      id: 'lesson_plan_creator',
      inputs: {
        classGrade: 'Grade 8',
        subject: 'Biology',
        topic: 'Photosynthesis',
        duration: '45 minutes',
        learningObjectives: 'Explain light reactions and chlorophyll role.',
        additionalNotes: '',
      },
      expectedSnippet: 'Photosynthesis',
    },
    {
      id: 'worksheet_generator',
      inputs: {
        classGrade: 'Grade 7',
        subject: 'Mathematics',
        topic: 'Linear Equations',
        difficulty: 'Medium',
        questionCount: 8,
        includeAnswerKey: true,
        additionalNotes: '',
      },
      expectedSnippet: 'Exact Number of Questions: 8',
    },
    {
      id: 'question_paper_generator',
      inputs: {
        classGrade: 'Grade 10',
        subject: 'Physics',
        chapters: 'Light, Electricity',
        totalMarks: 50,
        duration: '2 hours',
        questionTypes: ['MCQs', 'Short Answer', 'Long Answer'],
        includeMarkingScheme: true,
      },
      expectedSnippet: 'Total Maximum Marks: 50',
    },
    {
      id: 'teaching_assistant',
      inputs: {
        topicOrProblem: 'Students struggle with fractions division.',
        classGrade: 'Grade 6',
        subject: 'Mathematics',
        supportFocus: 'Complete Teaching Guide',
      },
      expectedSnippet: 'fractions division',
    },
    {
      id: 'assessment_evaluation',
      inputs: {
        subjectAndTopic: 'Science - Osmosis',
        studentName: 'Amina',
        maxMarks: 10,
        answerKeyOrCriteria: 'Definition (4), Example (6)',
        studentAnswer: 'Osmosis is water moving through a semi-permeable membrane.',
      },
      expectedSnippet: 'Maximum Marks: 10',
    },
    {
      id: 'academic_planner',
      inputs: {
        academicYear: '2025-2026',
        classGrade: 'Grade 9',
        subjects: 'Chemistry',
        syllabusTopics: 'Atomic Structure, Periodic Table, Bonding',
        availableTeachingDays: 60,
        planScope: 'Term 1',
      },
      expectedSnippet: 'Available Teaching Days: 60',
    },
  ];

  for (const item of validCases) {
    const res = validateAndBuildToolkitPrompt(item.id, item.inputs);
    assert.equal(res.ok, true, `${item.id} valid inputs should pass validation`);
    if (res.ok) {
      assert.ok(res.value.systemInstruction.includes('CHATOFF AI Teacher Toolkit'));
      assert.ok(res.value.userPrompt.includes(item.expectedSnippet));
    }
    const meta = buildToolkitSuggestedMetadata(item.id, item.inputs as never);
    assert.ok(meta.title.trim().length > 0);
    assert.ok(meta.subtitle.trim().length > 0);
  }

  // Export engine produces valid PDF & DOCX bytes for generated Teacher Toolkit content
  const sampleMarkdown = [
    '# Lesson Plan: Photosynthesis',
    '## Lesson Overview',
    '| Field | Details |',
    '| --- | --- |',
    '| Class | Grade 8 |',
    '| Subject | Biology |',
    '| Duration | 45 minutes |',
    '## Learning Objectives',
    '- Explain the role of chlorophyll and sunlight.',
    '- Write the chemical equation: $6CO_2 + 6H_2O \\rightarrow C_6H_{12}O_6 + 6O_2$.',
  ].join('\n');

  const pdfResult = await buildExportedDocument({
    title: 'Lesson Plan: Photosynthesis',
    subtitle: 'Grade 8 · Biology · 45 minutes',
    markdownContent: sampleMarkdown,
    format: 'pdf',
    pageSize: 'A4',
  });
  assert.equal(new TextDecoder().decode(pdfResult.bytes.slice(0, 5)), '%PDF-');
  assert.ok(pdfResult.byteLength > 500);

  const docxResult = await buildExportedDocument({
    title: 'Lesson Plan: Photosynthesis',
    subtitle: 'Grade 8 · Biology · 45 minutes',
    markdownContent: sampleMarkdown,
    format: 'docx',
    pageSize: 'A4',
  });
  assert.equal(docxResult.bytes[0], 0x50);
  assert.equal(docxResult.bytes[1], 0x4b);
  assert.ok(docxResult.byteLength > 1000);
});

// ============================================================================
// 4. Browser Navigation History, Persistence & Android Native Parity Integrity
// ============================================================================

test('navigationHistory, IndexedDB/Room persistence, and Android Teacher Toolkit files stay in parity', () => {
  const screens: AppScreen[] = [
    { type: 'teacher_toolkit' },
    ...TEACHER_TOOLKIT_MODULE_IDS.map(
      (moduleId): AppScreen => ({ type: 'teacher_toolkit_module', moduleId })
    ),
  ];

  for (const screen of screens) {
    const hash = screenToHash(screen);
    const parsed = parseScreenFromHash(hash);
    assert.ok(parsed);
    assert.ok(areScreensEqual(screen, parsed));
    assert.deepEqual(parseStoredRoute(JSON.stringify(screen)), screen);
  }

  assert.deepEqual(parseScreenFromHash('#teacher-toolkit/unknown-mod'), {
    type: 'teacher_toolkit',
  });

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
  assert.equal(syncScreenToHistory(mockHistory, { type: 'teacher_toolkit' }, 'push'), true);
  assert.equal(
    syncScreenToHistory(
      mockHistory,
      { type: 'teacher_toolkit_module', moduleId: 'academic_planner' },
      'push'
    ),
    true
  );
  assert.deepEqual(extractScreenFromHistoryState(mockHistory.state), {
    type: 'teacher_toolkit_module',
    moduleId: 'academic_planner',
  });
  assert.equal(syncScreenToHistory(mockHistory, { type: 'teacher_toolkit' }, 'push'), true);
  assert.deepEqual(
    calls.map((c) => c.url),
    ['#home', '#teacher-toolkit', '#teacher-toolkit/academic_planner', '#teacher-toolkit']
  );

  // Backend & Web persistence wiring
  const serverSource = readFile('server.ts');
  assert.ok(serverSource.includes("app.post('/api/teacher-toolkit/generate'"));
  const localDbSource = readFile('src/services/localDb.ts');
  assert.ok(localDbSource.includes('teacher_toolkit_items'));
  assert.ok(localDbSource.includes('async saveTeacherToolkitItem'));

  // Android Room v3+ migration, prompts, ViewModel, Navigation, and Screens parity
  const androidDb = readFile('android/app/src/main/java/com/chatoff/ai/data/local/db/ChatoffDatabase.kt');
  const dbVersionMatch = androidDb.match(/version\s*=\s*(\d+)/);
  assert.ok(dbVersionMatch && Number(dbVersionMatch[1]) >= 3, 'ChatoffDatabase version must be >= 3');
  assert.ok(androidDb.includes('MIGRATION_2_3'));
  assert.ok(androidDb.includes('teacher_toolkit_items'));

  const androidModel = readFile('android/app/src/main/java/com/chatoff/ai/domain/model/TeacherToolkitModule.kt');
  const androidScreens = readFile('android/app/src/main/java/com/chatoff/ai/ui/screens/TeacherToolkitScreens.kt');
  const androidNav = readFile('android/app/src/main/java/com/chatoff/ai/ui/navigation/ChatoffNavigation.kt');
  const androidVm = readFile('android/app/src/main/java/com/chatoff/ai/ui/viewmodel/ChatoffViewModel.kt');

  for (const mod of TEACHER_TOOLKIT_MODULES) {
    assert.ok(androidModel.includes(mod.title), `Android model missing ${mod.title}`);
    assert.ok(androidModel.includes(mod.workspaceTitle), `Android model missing ${mod.workspaceTitle}`);
  }
  assert.ok(androidScreens.includes('MarkdownMessageText('));
  assert.ok(androidScreens.includes('Export PDF'));
  assert.ok(androidScreens.includes('Export Word'));
  assert.ok(androidScreens.includes('Back to Teacher Toolkit'));
  assert.ok(androidVm.includes('fun generateTeacherToolkit('));
  assert.ok(androidVm.includes('fun saveCurrentTeacherToolkitItem('));
  assert.ok(androidNav.includes('onExportPdf ='));
  assert.ok(androidNav.includes('onExportDocx ='));

  // Brace/paren balance check across all new & modified Kotlin files
  for (const ktRelPath of [
    'android/app/src/main/java/com/chatoff/ai/domain/model/TeacherToolkitModule.kt',
    'android/app/src/main/java/com/chatoff/ai/ai/TeacherToolkitPrompts.kt',
    'android/app/src/main/java/com/chatoff/ai/data/local/db/Entities.kt',
    'android/app/src/main/java/com/chatoff/ai/data/local/db/TeacherToolkitDao.kt',
    'android/app/src/main/java/com/chatoff/ai/data/local/db/ChatoffDatabase.kt',
    'android/app/src/main/java/com/chatoff/ai/data/repository/TeacherToolkitRepository.kt',
    'android/app/src/main/java/com/chatoff/ai/ChatoffApplication.kt',
    'android/app/src/main/java/com/chatoff/ai/ui/viewmodel/ChatoffViewModel.kt',
    'android/app/src/main/java/com/chatoff/ai/ui/navigation/ChatoffNavigation.kt',
    'android/app/src/main/java/com/chatoff/ai/ui/screens/TeacherToolkitScreens.kt',
  ]) {
    const content = readFile(ktRelPath);
    const openBraces = (content.match(/\{/g) ?? []).length;
    const closeBraces = (content.match(/\}/g) ?? []).length;
    assert.equal(openBraces, closeBraces, `Unbalanced braces in ${ktRelPath}`);
    const openParens = (content.match(/\(/g) ?? []).length;
    const closeParens = (content.match(/\)/g) ?? []).length;
    assert.equal(openParens, closeParens, `Unbalanced parens in ${ktRelPath}`);
  }
});
