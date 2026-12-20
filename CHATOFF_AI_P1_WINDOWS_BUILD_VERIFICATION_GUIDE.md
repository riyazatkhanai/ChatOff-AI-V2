# CHATOFF AI — Phase P1 Native Android Build Readiness & Windows Verification Guide

**Target Project:** `D:\chatoff-ai\android` (Native Android — Kotlin, Jetpack Compose, MVVM, Room v5, KSP)  
**Phase Scope:** Phase P1 Final Build Readiness & Windows Verification Preparation ONLY  
**Verification Standard:** Evidence-based static source inspection + honest environment status + sequential Windows PowerShell execution protocol

---

## 1. Final Source Audit Findings

### 1.1 Phase A — Independent Disk Verification of Previous P1 Repairs

Every previously reported P1 repair was re-verified directly against the current files on disk (without relying on earlier reports):

1. **Negative Marking Input, Validation, and Evaluation Flow — `SOURCE INSPECTED` (Clean, no regressions)**
   - `android/app/src/main/java/com/chatoff/ai/domain/model/StudentLearningZoneModels.kt`: `QuizTestFormState` defines `negativeMarkingEnabled: Boolean = false` and `negativeMarkPenaltyInput: String = "0.25"` with no duplicate state. `StudentLearningZoneValidator.validateQuizTest` validates positive finite penalty `<= marksPerQuestionValue` when enabled (resolving `0.0` when disabled) and populates `QuizTestValidationResult.negativeMarkPenaltyError` and `ValidatedQuizTestConfig.negativeMarkPenalty`.
   - `android/app/src/main/java/com/chatoff/ai/ui/viewmodel/StudentLearningZoneViewModel.kt`: `updateQuizNegativeMarking` and `updateQuizNegativePenalty` sanitize decimal input cleanly (max 5 chars, single `.`).
   - `android/app/src/main/java/com/chatoff/ai/ui/screens/StudentQuizTestScreens.kt` (lines 511–558): `Switch`, `OutlinedTextField`, and inline error text bind directly to `form.negativeMarkPenaltyInput` and `validation.negativeMarkPenaltyError`.
   - `android/app/src/main/java/com/chatoff/ai/ai/StudentQuizTestEngine.kt`: `evaluateTestAttempt` deducts `-negativePenalty` strictly on incorrect answers and never on unanswered or partial/pending short-answer items.
   - `android/app/src/test/java/com/chatoff/ai/StudentLearningZoneFullTest.kt`: Unit tests assert both negative-marking validation and scoring math.

2. **`ValidatedQuizTestConfig` Constructor Arguments & Enum References — `SOURCE INSPECTED` (Clean)**
   - `android/app/src/main/java/com/chatoff/ai/ai/StudentPracticeAndCompanionEngine.kt` (lines 53–71): Uses `QuizQuestionTypeOption.MIXED_OBJECTIVE`, `QuizTimeLimitOption.NO_LIMIT`, `StudentLearningZoneValidator.formatMarksPerQuestion(...)`, and supplies every required constructor parameter (`marksPerQuestionDisplay`, `timeLimitDisplay`, `negativeMarkingEnabled`, `negativeMarkPenalty`, `educationLevel`, `educationBoard`).

3. **`ExportedDocumentResult` Property Usage — `SOURCE INSPECTED` (Clean)**
   - `android/app/src/main/java/com/chatoff/ai/export/DocumentExporter.kt` (lines 35–43), `StudentQuizTestScreens.kt` (lines 1656–1707), and `StudentLearningZoneFullTest.kt` (lines 388–394) all use the exact declared properties (`file`, `fileName`, `format`, `shareUri`, `savedDisplayLocation`).

4. **Additional Production Kotlin Repairs — `SOURCE INSPECTED` (Clean)**
   - `StudentLearningZoneViewModel.kt` (lines 2816–2830): Calls `ChatoffErrorMapper.mapStatusAndMessage(statusCode, rawMessage)` and `ChatoffErrorMapper.mapThrowable(t)`, matching `ChatoffBranding.kt`.
   - `MathLatexParser.kt` (lines 20–23, 187–259): Defines `internal sealed interface LineMathPart` and `MathLatexParser.splitLineDisplayMath(line: String)`, matching `MarkdownText.kt` (lines 2153–2179).
   - `StudentLearningZoneRepository.kt` (lines 50–90): `StudentStudyNotesStore` provides default implementations for quiz/practice/companion methods so Phase 1 fakes in `StudentStudyNotesP1Test.kt` and `StudentStudyNotesUiTest.kt` implement the interface cleanly.

5. **Regression Check — `SOURCE INSPECTED` (Clean)**
   - Confirmed no duplicate form state, no broken validation rules, no removed Student Learning Zone functionality, no weakened assertions, no unsafe casts introduced, no fake implementations replacing real logic, and no destructive Room migrations (`fallbackToDestructiveMigration` is absent).

### 1.2 Phase B — Full Native Android Project Static Audit (96 Kotlin Files + Resources + Manifest + Gradle)

Automated and manual static inspection across all source sets (`76 main`, `1 debug`, `1 release`, `15 test`, `3 androidTest` = **96 Kotlin files**), `AndroidManifest.xml`, `res/`, and Gradle configs verified:

| Static Audit Check | Scope | Result |
| :--- | :--- | :--- |
| Internal `com.chatoff.ai.*` imports | All 96 `.kt` files | **0 unresolved imports** |
| Material `Icons.*` references | All 96 `.kt` files | **19 distinct icons — all in core `material-icons-core`** (no missing `material-icons-extended` dependency) |
| Android `R.*` resource references | All 96 `.kt` files vs `src/main/res/` | **33 distinct `R.*` usages — 0 missing resources** |
| `BuildConfig.*` field references | All 96 `.kt` files vs `app/build.gradle.kts` | **0 missing `BuildConfig` fields** |
| Duplicate top-level type declarations | All source sets & packages | **0 duplicates** |
| Interface `override` completeness | All 7 interfaces & implementations | **0 missing overrides** |
| Compose `@OptIn` (`ExperimentalLayoutApi`, `ExperimentalMaterial3Api`) | All Compose screen & component files | **All `FlowRow` and experimental Material3 usages enclosed in matching `@OptIn`** |
| ViewModel member calls (`ChatoffViewModel`, `StudentLearningZoneViewModel`) | All screens & `ChatoffNavigation.kt` | **0 unresolved calls** |
| Room `@Dao` `@Query` tables & `:param` bindings | All 5 DAOs | **0 table or bind-parameter mismatches** |
| Room `MIGRATION_1_2` → `MIGRATION_4_5` SQL vs all 11 `@Entity` classes | Live SQLite replay from `1.json` | **0 column, type, nullability, index, or FK mismatches** |
| Data-class & object constructor/method argument matching | All 96 `.kt` files | **2 confirmed test-source compilation blockers found & repaired (see Section 2)** |

---

## 2. Every Modified File and Exact Repair

### 2.1 Repairs Applied in This Final Build Readiness Pass

Two **confirmed Kotlin compilation blockers** were discovered in test source sets where `GeminiHealthInfo` was invoked positionally with 5 arguments, ignoring the 3rd defaulted parameter `apiAuthenticated: Boolean = true` defined in `android/app/src/main/java/com/chatoff/ai/ai/GeminiBackendClient.kt` (lines 25–33). Passing `modelId: String` positionally into `apiAuthenticated: Boolean` would have failed both `:app:compileDebugUnitTestKotlin` and `:app:compileDebugAndroidTestKotlin`.

1. **`android/app/src/test/java/com/chatoff/ai/StudentLearningZoneFullTest.kt` (lines 97–106)**
   - **Defect:** `Result.success(GeminiHealthInfo(true, true, modelId, providerLabel, 60))` caused positional type mismatch (`String` passed to `apiAuthenticated: Boolean`, `Int` passed to `provider: String`, missing `rateLimitPerMinute`).
   - **Exact Repair:** Replaced with named arguments matching the actual `GeminiHealthInfo` signature:
     ```kotlin
     Result.success(
         GeminiHealthInfo(
             isOnline = true,
             apiConfigured = true,
             modelId = modelId,
             provider = providerLabel,
             rateLimitPerMinute = 60
         )
     )
     ```

2. **`android/app/src/androidTest/java/com/chatoff/ai/StudentQuizAndModulesUiTest.kt` (lines 110–119)**
   - **Defect:** Identical broken positional call `Result.success(GeminiHealthInfo(true, true, modelId, providerLabel, 60))`.
   - **Exact Repair:** Replaced with the exact same named-argument constructor call:
     ```kotlin
     Result.success(
         GeminiHealthInfo(
             isOnline = true,
             apiConfigured = true,
             modelId = modelId,
             provider = providerLabel,
             rateLimitPerMinute = 60
         )
     )
     ```

### 2.2 Previously Repaired Files Verified Intact on Disk (Not Modified in This Pass)

- `android/app/src/main/java/com/chatoff/ai/domain/model/StudentLearningZoneModels.kt`
- `android/app/src/main/java/com/chatoff/ai/ai/StudentPracticeAndCompanionEngine.kt`
- `android/app/src/main/java/com/chatoff/ai/ai/StudentQuizTestEngine.kt`
- `android/app/src/main/java/com/chatoff/ai/ui/screens/StudentQuizTestScreens.kt`
- `android/app/src/main/java/com/chatoff/ai/ui/viewmodel/StudentLearningZoneViewModel.kt`
- `android/app/src/main/java/com/chatoff/ai/ui/components/MathLatexParser.kt`
- `android/app/src/main/java/com/chatoff/ai/data/local/db/ChatoffDatabase.kt`
- `android/app/src/test/java/com/chatoff/ai/ChatoffRoomDatabaseJvmTest.kt`
- `android/app/src/test/java/com/chatoff/ai/BrandIdentityAndVisualRemediationTest.kt`
- `android/app/src/test/java/com/chatoff/ai/StudentStudyNotesP1Test.kt`
- `android/app/src/androidTest/java/com/chatoff/ai/StudentStudyNotesUiTest.kt`

---

## 3. Remaining Source-Level Concerns (Honest Static-Audit Boundaries)

Static inspection cannot replace real `kotlinc`, KSP, Gradle dependency resolution, or Robolectric execution. The following items remain to be confirmed by Windows Gradle execution:

1. **Gradle / Kotlin / KSP / Firebase BOM Plugin Resolution (`android/gradle/libs.versions.toml`):**
   - Configured versions: `gradle-8.14.4`, `agp = "8.13.2"`, `kotlin = "2.4.0"`, `ksp = "2.3.14"`, `room = "2.7.1"`, `composeBom = "2025.05.00"`, `firebaseBom = "35.2.0"`, `googleServices = "4.6.0"`, `compileSdk = 36`.
   - These versions were intentionally left untouched to match the developer's Windows toolchain (`android/BUILD_AND_INSTALL.md` specifies Gradle 8.14.4 + Android SDK Platform 36). If Maven resolution or KSP-to-Kotlin compatibility reports an error on Windows, Step 5 will surface the exact message immediately.
2. **Windows-Local Configuration Files (`local.properties` & `google-services.json`):**
   - Neither file exists in this cloud container (expected; both are local/untracked). On Windows, `D:\chatoff-ai\android\local.properties` must point to a valid Android SDK installation containing `platforms\android-36`.
   - `android/app/build.gradle.kts` conditionally applies `com.google.gms.google-services` only when `app/google-services.json` is present, so Kotlin compilation and JVM unit tests do not require `google-services.json`.
3. **Robolectric 4.14.1 with `compileSdk = 36` / `targetSdk = 35`:**
   - `ChatoffRoomDatabaseJvmTest` and `StudentLearningZoneFullTest` use `RobolectricTestRunner`. If Robolectric 4.14.1 rejects SDK 36 as default test SDK on Windows without an explicit `@Config(sdk = [34])` or `@Config(sdk = [35])`, Steps 8c/8d will show that clearly and it can be fixed in one line.
4. **Non-Blocking Deprecation Warning:**
   - `StudentLearningZoneFullTest.kt:398` uses `getParcelableExtra<android.net.Uri>(Intent.EXTRA_STREAM)`. On `compileSdk = 36` this emits a deprecation warning, not an error (`-Werror` is not enabled).
5. **Compose UI Instrumentation Runtime (`androidTest`):**
   - Step 7 verifies `androidTest` Kotlin compilation (`:app:compileDebugAndroidTestKotlin`), not on-device Compose test execution. Executing `StudentStudyNotesUiTest` and `StudentQuizAndModulesUiTest` requires an emulator or physical device in a later step.
6. **Full Kotlin Type Checking & KSP Code Generation:**
   - Only real `kotlinc` + Room KSP on Windows can confirm 100% absence of subtle type-inference, Compose compiler plugin, or Room generated-DAO issues.

---

## 4. Room Migration and Schema Status

- **Database Class:** `com.chatoff.ai.data.local.db.ChatoffDatabase` (`version = 5`, `exportSchema = true`, 11 entities, 5 DAOs, `MIGRATION_1_2` through `MIGRATION_4_5` registered in `ALL_MIGRATIONS`, zero destructive migration fallbacks).
- **KSP Schema Configuration (`android/app/build.gradle.kts`, lines 112–116):**
  ```kotlin
  ksp {
      arg("room.schemaLocation", "$projectDir/schemas")
      arg("room.incremental", "true")
      arg("room.generateKotlin", "true")
  }
  ```
- **Current Files in `android/app/schemas/com.chatoff.ai.data.local.db.ChatoffDatabase/`:**
  - `1.json` — **Present** (4,749 bytes)
  - `2.json` — **Present** (14,218 bytes)
  - `3.json` — **Absent** (not fabricated)
  - `4.json` — **Absent** (not fabricated)
  - `5.json` — **Absent** (not fabricated; will be generated automatically by Room KSP during Step 5 on Windows)
- **Live SQLite Migration Replay (`SOURCE INSPECTED`):**
  - Replaying `1.json` + all 30 SQL statements across `MIGRATION_1_2` (11), `MIGRATION_2_3` (3), `MIGRATION_3_4` (3), and `MIGRATION_4_5` (13) inside real SQLite produced all 11 tables (`projects`, `conversations`, `messages`, `attachments`, `document_chunks`, `teacher_toolkit_items`, `student_study_notes`, `student_test_papers`, `student_test_attempts`, `student_practice_sessions`, `student_companion_sessions`) with **0 column, type, nullability, index, or foreign-key mismatches** against the Kotlin `@Entity` definitions.
- **Expected Windows Behavior:**
  - Running `.\gradlew.bat :app:compileDebugKotlin --no-daemon` runs `:app:kspDebugKotlin`, which writes `5.json` automatically into `D:\chatoff-ai\android\app\schemas\com.chatoff.ai.data.local.db.ChatoffDatabase\5.json`.
  - Room only exports the active `@Database(version = 5)` schema (`5.json`) and does not retroactively recreate `3.json` or `4.json`. That is standard Room behavior and does not affect `ChatoffRoomDatabaseJvmTest`, which constructs v1/v3/v4 tables directly via SQLite DDL and runs `ALL_MIGRATIONS`.

---

## 5. Environment Verification Status (AI Studio Container)

Direct commands executed in this container:

- `JAVA_HOME`: `<unset>`
- `ANDROID_HOME`: `<unset>`
- `ANDROID_SDK_ROOT`: `<unset>`
- `java -version`: `/usr/bin/sh: java: not found`
- `javac -version`: `/usr/bin/sh: javac: not found`
- `which gradle adb`: neither binary exists
- `cd android && ./gradlew --version`:
  ```text
  ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH.
  Please set the JAVA_HOME variable in your environment to match the
  location of your Java installation.
  ```
- Wrapper files verified present on disk: `android/gradlew`, `android/gradlew.bat`, `android/gradle/wrapper/gradle-wrapper.jar`, `android/gradle/wrapper/gradle-wrapper.properties` (`gradle-8.14.4-bin.zip`).

**Conclusion:** All Gradle compilation, KSP schema export, and JVM unit-test tasks are **`BLOCKED`** in this container and must be executed on the Windows PC.

---

## 6. Exact Windows PowerShell Commands (Run Sequentially — One Command Per Step)

Open **Windows PowerShell** and run each command **one at a time**, waiting for it to finish before running the next. Do **not** combine them into a single command.

### Step 1 — Navigate to the Android Project Directory
```powershell
Set-Location "D:\chatoff-ai\android"
```

### Step 2a — Verify Java Runtime (JDK 17)
```powershell
java -version
```

### Step 2b — Verify Java Compiler (JDK 17)
```powershell
javac -version
```

### Step 2c — Verify `JAVA_HOME` Environment Variable
```powershell
echo $env:JAVA_HOME
```

### Step 3a — Verify `local.properties` (Android SDK Path)
```powershell
Get-Content .\local.properties
```

### Step 3b — Verify Android SDK Platform 36 Exists
```powershell
Test-Path "$env:ANDROID_HOME\platforms\android-36"
```
*(If `$env:ANDROID_HOME` is empty on your machine, check the `sdk.dir` path shown by Step 3a instead, e.g., `Test-Path "C:\Users\<YourUser>\AppData\Local\Android\Sdk\platforms\android-36"`.)*

### Step 4 — Verify Gradle Wrapper (`8.14.4`) & JVM Binding
```powershell
.\gradlew.bat --version
```

### Step 5 — Compile Production Kotlin & Run KSP (Generates Room `5.json`)
```powershell
.\gradlew.bat :app:compileDebugKotlin --no-daemon
```

### Step 6 — Compile JVM Unit-Test Kotlin Sources
```powershell
.\gradlew.bat :app:compileDebugUnitTestKotlin --no-daemon
```

### Step 7 — Compile Instrumentation-Test (`androidTest`) Kotlin Sources
```powershell
.\gradlew.bat :app:compileDebugAndroidTestKotlin --no-daemon
```

### Step 8a — Run Student Learning Zone Phase 1 Unit Tests
```powershell
.\gradlew.bat :app:testDebugUnitTest --tests "com.chatoff.ai.StudentLearningZonePhase1Test" --no-daemon
```

### Step 8b — Run Study Notes P1 Unit Tests
```powershell
.\gradlew.bat :app:testDebugUnitTest --tests "com.chatoff.ai.StudentStudyNotesP1Test" --no-daemon
```

### Step 8c — Run Full Student Learning Zone Unit Tests (Quiz, Negative Marking, Export, Modules)
```powershell
.\gradlew.bat :app:testDebugUnitTest --tests "com.chatoff.ai.StudentLearningZoneFullTest" --no-daemon
```

### Step 8d — Run Room Database & Migration (v1→v5) JVM Tests
```powershell
.\gradlew.bat :app:testDebugUnitTest --tests "com.chatoff.ai.ChatoffRoomDatabaseJvmTest" --no-daemon
```

### Step 8e — Run Brand Identity & Visual Remediation Unit Tests
```powershell
.\gradlew.bat :app:testDebugUnitTest --tests "com.chatoff.ai.BrandIdentityAndVisualRemediationTest" --no-daemon
```

### Step 8f — Run Advanced Upgrade Feature Unit Tests
```powershell
.\gradlew.bat :app:testDebugUnitTest --tests "com.chatoff.ai.AdvancedUpgradeFeatureTest" --no-daemon
```

### Step 9 — Confirm Room Schema `5.json` Was Generated by KSP
```powershell
Get-ChildItem .\app\schemas\com.chatoff.ai.data.local.db.ChatoffDatabase
```

*(Note: No APK generation command such as `assembleDebug` or `assembleRelease` is included — APK builds are explicitly excluded from this P1 verification phase.)*

---

## 7. Expected Output and Pass/Fail Interpretation for Each Command

| Step | Expected Passing Output | Fail Condition & Meaning |
| :--- | :--- | :--- |
| **1** | Prompt changes to `PS D:\chatoff-ai\android>` with no error. | `Cannot find path`: verify repo folder location on `D:\`. |
| **2a / 2b** | `openjdk version "17.x.x"` (or Temurin/Oracle 17) and `javac 17.x.x`. | `not recognized` or version ≠ 17: install/point `JAVA_HOME` to JDK 17 before running Gradle. |
| **2c** | Non-empty path pointing to your JDK 17 directory. | Empty or points to JRE / JDK 8/11/21+: set `$env:JAVA_HOME` to JDK 17 for this session. |
| **3a** | Shows `sdk.dir=...` pointing to your Android SDK folder. | File missing: create `local.properties` with `sdk.dir=C\:\\Users\\<User>\\AppData\\Local\\Android\\Sdk`. |
| **3b** | Returns `True`. | Returns `False`: install **Android SDK Platform 36** in Android Studio SDK Manager (`compileSdk = 36`). |
| **4** | Displays `Gradle 8.14.4` and `JVM: 17.x.x`. | Network/SSL error downloading wrapper or wrong JVM version. |
| **5** | Ends with `BUILD SUCCESSFUL` after executing `:app:kspDebugKotlin` and `:app:compileDebugKotlin`. | `BUILD FAILED`: plugin resolution error, KSP Room annotation error, or production Kotlin compile error. |
| **6** | Ends with `BUILD SUCCESSFUL`. | `BUILD FAILED`: compilation error inside `app/src/test/`. |
| **7** | Ends with `BUILD SUCCESSFUL`. | `BUILD FAILED`: compilation error inside `app/src/androidTest/`. |
| **8a–8f** | Each test class prints `PASSED` for every `@Test` method and ends with `BUILD SUCCESSFUL` (0 failed, 0 skipped). | `BUILD FAILED` or any `FAILED` test line: logic regression, Robolectric SDK mismatch, or Room migration failure. |
| **9** | Directory listing shows `1.json`, `2.json`, and a newly generated non-empty **`5.json`**. | `5.json` missing: KSP did not run or `room.schemaLocation` did not write to `app/schemas/...`. |

---

## 8. Verification Status Matrix

| Area / Task | Status | Evidence Basis |
| :--- | :--- | :--- |
| Phase A verification of previous P1 production & test repairs | **`SOURCE INSPECTED`** | Direct file inspection of all repaired Kotlin & Room files on disk |
| Phase B static audit across all 96 Kotlin files, `res/`, `AndroidManifest.xml`, Gradle | **`SOURCE INSPECTED`** | Automated symbol/import/resource/constructor/DAO/migration checks |
| Repair of positional `GeminiHealthInfo` calls in `StudentLearningZoneFullTest.kt` & `StudentQuizAndModulesUiTest.kt` | **`SOURCE INSPECTED`** | Confirmed fixed on disk; awaiting Windows `kotlinc` verification |
| Room `MIGRATION_1_2`..`MIGRATION_4_5` SQL vs 11 `@Entity` schemas | **`SOURCE INSPECTED`** | Replayed all 30 SQL statements on SQLite starting from `1.json` (0 mismatches) |
| AI Studio container JDK / Android SDK / Gradle availability check | **`VERIFIED`** (Absent) | Live shell check confirmed `java`/`javac`/`ANDROID_HOME` absent |
| `:app:compileDebugKotlin` & Room KSP `5.json` generation | **`BLOCKED`** | Cannot run in AI Studio container (no JDK 17 / Android SDK); pending Windows Step 5 |
| `:app:compileDebugUnitTestKotlin` | **`BLOCKED`** | Pending Windows Step 6 |
| `:app:compileDebugAndroidTestKotlin` | **`BLOCKED`** | Pending Windows Step 7 |
| Targeted JVM & Room migration unit tests (`testDebugUnitTest`) | **`BLOCKED`** | Pending Windows Steps 8a–8f |
| On-device Compose UI instrumentation tests (`connectedDebugAndroidTest`) | **`NOT EXECUTED`** | Requires physical device/emulator after JVM verification |
| Debug or Release APK generation (`assembleDebug` / `assembleRelease`) | **`NOT EXECUTED`** | Explicitly out of scope for Phase P1 verification |

*(No item has `FAILED` at the source level after applying the two Section 2.1 test-source repairs.)*

---

## 9. Exact Stop-and-Share Diagnostic Protocol

1. **Stop immediately at the FIRST step that fails.** Do **not** continue running later steps if an earlier step (especially Steps 4, 5, 6, or 7) returns `BUILD FAILED`.
2. Copy the **complete PowerShell terminal output** from that failing command (from the command line itself down to `BUILD FAILED` and any `e: file:///...` compiler lines or stack traces).
3. If Gradle prints `Run with --stacktrace option to get the stack trace` without showing a Kotlin/KSP line number, re-run **only that one failing command** with `--stacktrace` appended and share that output.
4. **If ALL steps (1 through 9) succeed:** stop after Step 9 and paste:
   - The `BUILD SUCCESSFUL` summaries from Steps 5, 6, 7, and 8a–8f, and
   - The `Get-ChildItem` output from Step 9 confirming `5.json` exists.
   Only after those Windows outputs are reviewed will Phase P1 be formally marked **`VERIFIED`** and Phase P2 considered.

---

## 10. Explicit Scope Confirmation

- **Phase P2 has NOT started.**
- **No APK was generated** (neither here nor in the PowerShell verification sequence).
- **Untouched systems confirmed:** Firebase AI Logic, Gemini prompts, JSON response architecture, Firebase App Check, Web Preview (`src/`), Express backend (`server.ts`), Teacher Toolkit, and existing CHATOFF AI branding/navigation were **not modified**.
