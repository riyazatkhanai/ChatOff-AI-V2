import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_SRC = path.join(ROOT, 'android/app/src/main/java/com/chatoff/ai');
const ANDROID_RES = path.join(ROOT, 'android/app/src/main/res/drawable');
const ANDROID_TEST = path.join(ROOT, 'android/app/src/test/java/com/chatoff/ai');

function read(filePath: string): string {
  return fs.readFileSync(filePath, 'utf8');
}

function checkBalancedDelimiters(content: string, label: string) {
  let braces = 0;
  let parens = 0;
  let brackets = 0;
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') braces++;
    if (ch === '}') braces--;
    if (ch === '(') parens++;
    if (ch === ')') parens--;
    if (ch === '[') brackets++;
    if (ch === ']') brackets--;
    assert.ok(braces >= 0, `${label}: unexpected closing brace at index ${i}`);
    assert.ok(parens >= 0, `${label}: unexpected closing paren at index ${i}`);
    assert.ok(brackets >= 0, `${label}: unexpected closing bracket at index ${i}`);
  }
  assert.equal(braces, 0, `${label}: unbalanced curly braces (${braces})`);
  assert.equal(parens, 0, `${label}: unbalanced parentheses (${parens})`);
  assert.equal(brackets, 0, `${label}: unbalanced square brackets (${brackets})`);
}

const studentFiles = [
  path.join(ANDROID_SRC, 'domain/model/StudentLearningZoneModels.kt'),
  path.join(ANDROID_SRC, 'ui/viewmodel/StudentLearningZoneViewModel.kt'),
  path.join(ANDROID_SRC, 'ui/components/StudentLearningZoneComponents.kt'),
  path.join(ANDROID_SRC, 'ui/screens/StudentLearningZoneScreens.kt'),
  path.join(ANDROID_SRC, 'ui/screens/HomeScreen.kt'),
  path.join(ANDROID_SRC, 'ui/navigation/ChatoffNavigation.kt'),
  path.join(ANDROID_TEST, 'AppRoutePersistenceTest.kt'),
  path.join(ANDROID_TEST, 'StudentLearningZonePhase1Test.kt'),
];

test('All Student Learning Zone Kotlin files exist and have balanced delimiters', () => {
  for (const file of studentFiles) {
    assert.ok(fs.existsSync(file), `Missing expected file: ${file}`);
    checkBalancedDelimiters(read(file), path.relative(ROOT, file));
  }
});

test('All referenced ic_student_* drawables exist and are valid Android VectorDrawables', () => {
  const referenced = new Set<string>();
  for (const file of studentFiles) {
    const content = read(file);
    for (const match of content.matchAll(/R\.drawable\.(ic_student_[a-z0-9_]+)/g)) {
      referenced.add(match[1]);
    }
  }
  assert.ok(referenced.size >= 7, `Expected at least 7 student drawable icons, got ${referenced.size}`);
  for (const name of referenced) {
    const xmlPath = path.join(ANDROID_RES, `${name}.xml`);
    assert.ok(fs.existsSync(xmlPath), `Missing drawable XML: ${xmlPath}`);
    const xml = read(xmlPath);
    assert.match(xml, /<vector[\s\S]*android:viewportWidth="24"[\s\S]*<\/vector>/);
  }
});

test('Student Learning Zone files use only core Material Icons proven in build.gradle.kts', () => {
  const allowedCoreIcons = new Set([
    'androidx.compose.material.icons.Icons',
    'androidx.compose.material.icons.automirrored.outlined.ArrowBack',
    'androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight',
    'androidx.compose.material.icons.outlined.Check',
    'androidx.compose.material.icons.outlined.CheckCircle',
    'androidx.compose.material.icons.outlined.Close',
    'androidx.compose.material.icons.outlined.Info',
    'androidx.compose.material.icons.outlined.KeyboardArrowDown',
    'androidx.compose.material.icons.outlined.Refresh',
    'androidx.compose.material.icons.outlined.Settings',
    'androidx.compose.material.icons.outlined.Warning',
  ]);

  const newUiFiles = [
    path.join(ANDROID_SRC, 'ui/components/StudentLearningZoneComponents.kt'),
    path.join(ANDROID_SRC, 'ui/screens/StudentLearningZoneScreens.kt'),
  ];
  for (const file of newUiFiles) {
    const content = read(file);
    for (const match of content.matchAll(/^import (androidx\.compose\.material\.icons\.[^\s]+)$/gm)) {
      assert.ok(
        allowedCoreIcons.has(match[1]),
        `Unverified Material icon import in ${path.basename(file)}: ${match[1]}`
      );
    }
  }
});

test('HomeScreen places Student Learning Zone immediately below Start New Chat and above Learning Subjects while preserving Teacher Toolkit', () => {
  const home = read(path.join(ANDROID_SRC, 'ui/screens/HomeScreen.kt'));
  const startNewChatIdx = home.indexOf('StartNewChatTileCard(');
  const studentZoneIdx = home.indexOf('StudentLearningZoneHomeCard(');
  const teacherToolkitIdx = home.indexOf('TeacherToolkitEntryCard(');
  const learningSubjectsIdx = home.indexOf('HomeScreenBranding.LEARNING_SUBJECTS_LABEL');

  assert.ok(startNewChatIdx > 0, 'StartNewChatTileCard missing');
  assert.ok(studentZoneIdx > startNewChatIdx, 'StudentLearningZoneHomeCard must be below StartNewChatTileCard');
  assert.ok(teacherToolkitIdx > studentZoneIdx, 'TeacherToolkitEntryCard must remain preserved');
  assert.ok(learningSubjectsIdx > teacherToolkitIdx, 'Learning Subjects must be below workspace cards');
});

test('ChatoffNavigation registers StudentLearningZone routes, persistence, and BackHandler cleanly', () => {
  const nav = read(path.join(ANDROID_SRC, 'ui/navigation/ChatoffNavigation.kt'));
  assert.match(nav, /data object StudentLearningZone : AppRoute/);
  assert.match(nav, /data class StudentLearningZoneModuleRoute\(val module: StudentLearningZoneModule\) : AppRoute/);
  assert.match(nav, /TYPE_STUDENT_LEARNING_ZONE = "STUDENT_LEARNING_ZONE"/);
  assert.match(nav, /TYPE_STUDENT_LEARNING_ZONE_MODULE = "STUDENT_LEARNING_ZONE_MODULE"/);
  assert.match(nav, /onOpenStudentLearningZone = \{ currentRoute = AppRoute\.StudentLearningZone \}/);
  assert.match(nav, /StudentLearningZoneDashboardScreen\(/);
  assert.match(nav, /StudentLearningZoneModuleScreen\(/);
});

test('Phase 1 domain models include all required modules, education levels, boards, languages, quiz options, and future-ready contracts', () => {
  const models = read(path.join(ANDROID_SRC, 'domain/model/StudentLearningZoneModels.kt'));

  // Home card copy
  assert.ok(models.includes('TITLE = "Student Learning Zone"'));
  assert.ok(models.includes('HOME_SUBTITLE = "Your AI-Powered Learning Workspace"'));
  assert.ok(models.includes('HOME_TAGLINE = "Learn · Understand · Practice · Evaluate · Improve"'));

  // 6 modules
  for (const mod of [
    'STUDY_NOTES(',
    'QUIZ_AND_TEST(',
    'PRACTICE_ZONE(',
    'MY_PROGRESS(',
    'AI_STUDY_COMPANION(',
    'MY_LEARNING_HISTORY(',
  ]) {
    assert.ok(models.includes(mod), `Missing module enum entry ${mod}`);
  }

  // Class 1..12 + higher ed + custom
  for (let i = 1; i <= 12; i++) {
    assert.ok(models.includes(`CLASS_${i}("Class ${i}")`), `Missing Class ${i}`);
  }
  for (const level of ['Diploma', 'Undergraduate', 'Postgraduate', 'College / University', 'Other / Custom']) {
    assert.ok(models.includes(`"${level}"`), `Missing level ${level}`);
  }

  // 7 boards
  for (const board of [
    'CBSE',
    'ICSE',
    'Maharashtra State Board',
    'Other State Board',
    'Other National / International Board',
    'University / College Curriculum',
    'Custom',
  ]) {
    assert.ok(models.includes(`"${board}"`), `Missing board ${board}`);
  }

  // Languages
  for (const lang of ['English', 'Hindi', 'Urdu']) {
    assert.ok(models.includes(`"${lang}"`), `Missing language ${lang}`);
  }

  // Quiz options
  for (const qty of ['Q10("10", 10)', 'Q20("20", 20)', 'Q30("30", 30)', 'Q40("40", 40)', 'Q50("50", 50)', 'Q100("100", 100)', 'CUSTOM("Custom Quantity", null)']) {
    assert.ok(models.includes(qty), `Missing question count option ${qty}`);
  }
  for (const diff of ['Easy', 'Medium', 'Hard', 'Olympiad Level', 'Competitive Examination Level']) {
    assert.ok(models.includes(`"${diff}"`), `Missing difficulty ${diff}`);
  }
  for (const qType of ['MCQ', 'True / False', 'Fill in the Blanks', 'Mixed Objective Questions']) {
    assert.ok(models.includes(`"${qType}"`), `Missing question type ${qType}`);
  }
  for (const time of ['No Time Limit', '15 Minutes', '30 Minutes', '45 Minutes', '60 Minutes', 'Custom Duration']) {
    assert.ok(models.includes(`"${time}"`), `Missing time limit ${time}`);
  }

  // Study notes 17 sections + 10 board-aligned exercise types
  assert.ok(models.includes('StudyNotesArchitectureSpec'));
  assert.ok(models.includes('Topic Introduction'));
  assert.ok(models.includes('Important Examination Points'));
  assert.ok(models.includes('Higher Order Thinking Skills (HOTS)'));
  assert.ok(models.includes('Application / Competency-Based Questions'));
  assert.ok(models.includes('Answer Key / Solutions'));

  // Phase 3 interactive test contracts + shared export target
  assert.ok(models.includes('data class InteractiveTestQuestion'));
  assert.ok(models.includes('data class IncorrectAnswerReview'));
  assert.ok(models.includes('data class InteractiveTestResultSummary'));
  assert.ok(models.includes('enum class StudentExportTargetType'));
});
