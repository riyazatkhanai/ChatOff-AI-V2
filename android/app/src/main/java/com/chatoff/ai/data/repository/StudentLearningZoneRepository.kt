package com.chatoff.ai.data.repository

import com.chatoff.ai.ai.StudentStudyNotesPrompts
import com.chatoff.ai.data.local.db.StudentCompanionSessionEntity
import com.chatoff.ai.data.local.db.StudentLearningZoneDao
import com.chatoff.ai.data.local.db.StudentPracticeSessionEntity
import com.chatoff.ai.data.local.db.StudentStudyNoteEntity
import com.chatoff.ai.data.local.db.StudentTestAttemptEntity
import com.chatoff.ai.data.local.db.StudentTestPaperEntity
import com.chatoff.ai.domain.model.CompanionChatMessage
import com.chatoff.ai.domain.model.CompanionStudyMode
import com.chatoff.ai.domain.model.CompletedTestAttempt
import com.chatoff.ai.domain.model.EvaluationStatus
import com.chatoff.ai.domain.model.ExamMatchPair
import com.chatoff.ai.domain.model.ExamQuestion
import com.chatoff.ai.domain.model.ExamQuestionType
import com.chatoff.ai.domain.model.GeneratedTestPaper
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.PracticeAnswerState
import com.chatoff.ai.domain.model.QuestionEvaluation
import com.chatoff.ai.domain.model.SavedCompanionSession
import com.chatoff.ai.domain.model.SavedPracticeSession
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class SavedStudentStudyNote(
    val id: String,
    val title: String,
    val educationLevel: String,
    val educationBoard: String,
    val subject: String,
    val topic: String,
    val language: LearningLanguageOption,
    val content: String,
    val notesSection: String,
    val exercisesSection: String,
    val solutionsSection: String,
    val modelId: String,
    val createdAt: Long,
    val updatedAt: Long
) {
    val subtitle: String
        get() = "$educationLevel · $educationBoard · ${language.displayLabel}"
}

interface StudentStudyNotesStore {
    fun observeAllStudyNotes(): Flow<List<SavedStudentStudyNote>>
    suspend fun getStudyNoteById(id: String): SavedStudentStudyNote?
    suspend fun saveStudyNote(
        id: String?,
        title: String,
        educationLevel: String,
        educationBoard: String,
        subject: String,
        topic: String,
        language: LearningLanguageOption,
        content: String,
        modelId: String = ""
    ): SavedStudentStudyNote

    suspend fun deleteStudyNote(id: String)

    // Quiz & Test Papers (default no-op implementations keep legacy Phase P1 fakes compiling)
    fun observeAllTestPapers(): Flow<List<GeneratedTestPaper>> = flowOf(emptyList())
    suspend fun getTestPaperById(id: String): GeneratedTestPaper? = null
    suspend fun saveTestPaper(paper: GeneratedTestPaper): GeneratedTestPaper = paper
    suspend fun deleteTestPaper(id: String) = Unit

    // Completed Test Attempts
    fun observeAllTestAttempts(): Flow<List<CompletedTestAttempt>> = flowOf(emptyList())
    suspend fun getTestAttemptById(id: String): CompletedTestAttempt? = null
    suspend fun saveTestAttempt(attempt: CompletedTestAttempt): CompletedTestAttempt = attempt
    suspend fun deleteTestAttempt(id: String) = Unit

    // Practice Zone Sessions
    fun observeAllPracticeSessions(): Flow<List<SavedPracticeSession>> = flowOf(emptyList())
    suspend fun getPracticeSessionById(id: String): SavedPracticeSession? = null
    suspend fun savePracticeSession(session: SavedPracticeSession): SavedPracticeSession = session
    suspend fun deletePracticeSession(id: String) = Unit

    // AI Study Companion Sessions
    fun observeAllCompanionSessions(): Flow<List<SavedCompanionSession>> = flowOf(emptyList())
    suspend fun getCompanionSessionById(id: String): SavedCompanionSession? = null
    suspend fun saveCompanionSession(session: SavedCompanionSession): SavedCompanionSession = session
    suspend fun deleteCompanionSession(id: String) = Unit
}

class StudentLearningZoneRepository(
    private val dao: StudentLearningZoneDao
) : StudentStudyNotesStore {

    // -------------------------------------------------------------------------
    // Study Notes
    // -------------------------------------------------------------------------

    override fun observeAllStudyNotes(): Flow<List<SavedStudentStudyNote>> =
        dao.observeAllStudyNotes().map { entities -> entities.map { it.toDomain() } }

    override suspend fun getStudyNoteById(id: String): SavedStudentStudyNote? =
        if (id.isBlank()) null else dao.getStudyNoteById(id)?.toDomain()

    override suspend fun saveStudyNote(
        id: String?,
        title: String,
        educationLevel: String,
        educationBoard: String,
        subject: String,
        topic: String,
        language: LearningLanguageOption,
        content: String,
        modelId: String
    ): SavedStudentStudyNote {
        val cleanedContent = content.trim()
        require(cleanedContent.isNotEmpty()) { "Cannot save empty study notes." }

        val now = System.currentTimeMillis()
        val resolvedId = id?.trim().takeUnless { it.isNullOrEmpty() } ?: UUID.randomUUID().toString()
        val existing = dao.getStudyNoteById(resolvedId)
        val split = StudentStudyNotesPrompts.splitDocument(cleanedContent)

        val resolvedTopic = topic.trim().ifEmpty { "Study Notes" }
        val resolvedSubject = subject.trim().ifEmpty { "General" }
        val resolvedTitle = title.trim().ifEmpty { "$resolvedTopic — $resolvedSubject Study Notes" }

        val entity = StudentStudyNoteEntity(
            id = resolvedId,
            title = resolvedTitle,
            educationLevel = educationLevel.trim(),
            educationBoard = educationBoard.trim(),
            subject = resolvedSubject,
            topic = resolvedTopic,
            language = language.name,
            content = split.fullMarkdown,
            notesSection = split.notesMarkdown,
            exercisesSection = split.exercisesMarkdown,
            solutionsSection = split.solutionsMarkdown,
            modelId = modelId.trim(),
            createdAt = existing?.createdAt ?: now,
            updatedAt = now
        )
        dao.upsertStudyNote(entity)
        return entity.toDomain()
    }

    override suspend fun deleteStudyNote(id: String) {
        if (id.isNotBlank()) dao.deleteStudyNoteById(id)
    }

    // -------------------------------------------------------------------------
    // Quiz & Test Papers
    // -------------------------------------------------------------------------

    override fun observeAllTestPapers(): Flow<List<GeneratedTestPaper>> =
        dao.observeAllTestPapers().map { list -> list.map { it.toDomain() } }

    override suspend fun getTestPaperById(id: String): GeneratedTestPaper? =
        if (id.isBlank()) null else dao.getTestPaperById(id)?.toDomain()

    override suspend fun saveTestPaper(paper: GeneratedTestPaper): GeneratedTestPaper {
        val entity = StudentTestPaperEntity(
            id = paper.id.ifBlank { UUID.randomUUID().toString() },
            title = paper.title,
            educationLevel = paper.educationLevel,
            educationBoard = paper.educationBoard,
            subject = paper.subject,
            topic = paper.topic,
            language = paper.language.name,
            difficulty = paper.difficulty,
            questionTypeLabel = paper.questionTypeLabel,
            totalMarks = paper.totalMarks,
            marksPerQuestion = paper.marksPerQuestion,
            negativeMarkingEnabled = if (paper.negativeMarkingEnabled) 1 else 0,
            negativeMarkPenalty = paper.negativeMarkPenalty,
            timeLimitMinutes = paper.timeLimitMinutes,
            questionsJson = encodeQuestions(paper.questions),
            modelId = paper.modelId,
            createdAt = paper.createdAt
        )
        dao.upsertTestPaper(entity)
        return entity.toDomain()
    }

    override suspend fun deleteTestPaper(id: String) {
        if (id.isNotBlank()) dao.deleteTestPaperById(id)
    }

    // -------------------------------------------------------------------------
    // Completed Test Attempts
    // -------------------------------------------------------------------------

    override fun observeAllTestAttempts(): Flow<List<CompletedTestAttempt>> =
        dao.observeAllTestAttempts().map { list -> list.map { it.toDomain() } }

    override suspend fun getTestAttemptById(id: String): CompletedTestAttempt? =
        if (id.isBlank()) null else dao.getTestAttemptById(id)?.toDomain()

    override suspend fun saveTestAttempt(attempt: CompletedTestAttempt): CompletedTestAttempt {
        val entity = StudentTestAttemptEntity(
            id = attempt.id.ifBlank { UUID.randomUUID().toString() },
            testPaperId = attempt.testPaperId,
            title = attempt.title,
            educationLevel = attempt.educationLevel,
            educationBoard = attempt.educationBoard,
            subject = attempt.subject,
            topic = attempt.topic,
            language = attempt.language.name,
            difficulty = attempt.difficulty,
            totalQuestions = attempt.totalQuestions,
            correctCount = attempt.correctCount,
            incorrectCount = attempt.incorrectCount,
            unansweredCount = attempt.unansweredCount,
            pendingEvaluationCount = attempt.pendingEvaluationCount,
            marksObtained = attempt.marksObtained,
            totalMarks = attempt.totalMarks,
            percentage = attempt.percentage,
            accuracyPercentage = attempt.accuracyPercentage,
            timeTakenSeconds = attempt.timeTakenSeconds,
            negativeMarkingApplied = if (attempt.negativeMarkingApplied) 1 else 0,
            evaluationsJson = encodeEvaluations(attempt.evaluations),
            completedAt = attempt.completedAt
        )
        dao.upsertTestAttempt(entity)
        return entity.toDomain()
    }

    override suspend fun deleteTestAttempt(id: String) {
        if (id.isNotBlank()) dao.deleteTestAttemptById(id)
    }

    // -------------------------------------------------------------------------
    // Practice Zone Sessions
    // -------------------------------------------------------------------------

    override fun observeAllPracticeSessions(): Flow<List<SavedPracticeSession>> =
        dao.observeAllPracticeSessions().map { list -> list.map { it.toDomain() } }

    override suspend fun getPracticeSessionById(id: String): SavedPracticeSession? =
        if (id.isBlank()) null else dao.getPracticeSessionById(id)?.toDomain()

    override suspend fun savePracticeSession(session: SavedPracticeSession): SavedPracticeSession {
        val now = System.currentTimeMillis()
        val resolvedId = session.id.ifBlank { UUID.randomUUID().toString() }
        val existing = dao.getPracticeSessionById(resolvedId)
        val entity = StudentPracticeSessionEntity(
            id = resolvedId,
            title = session.title,
            educationLevel = session.educationLevel,
            educationBoard = session.educationBoard,
            subject = session.subject,
            topic = session.topic,
            difficulty = session.difficulty,
            language = session.language.name,
            questionsJson = encodeQuestions(session.questions),
            answersJson = encodePracticeAnswers(session.answersByQuestionId),
            attemptedCount = session.attemptedCount,
            correctCount = session.correctCount,
            incorrectCount = session.incorrectCount,
            accuracyPercentage = session.accuracyPercentage,
            createdAt = existing?.createdAt ?: session.createdAt,
            updatedAt = now
        )
        dao.upsertPracticeSession(entity)
        return entity.toDomain()
    }

    override suspend fun deletePracticeSession(id: String) {
        if (id.isNotBlank()) dao.deletePracticeSessionById(id)
    }

    // -------------------------------------------------------------------------
    // AI Study Companion Sessions
    // -------------------------------------------------------------------------

    override fun observeAllCompanionSessions(): Flow<List<SavedCompanionSession>> =
        dao.observeAllCompanionSessions().map { list -> list.map { it.toDomain() } }

    override suspend fun getCompanionSessionById(id: String): SavedCompanionSession? =
        if (id.isBlank()) null else dao.getCompanionSessionById(id)?.toDomain()

    override suspend fun saveCompanionSession(session: SavedCompanionSession): SavedCompanionSession {
        val now = System.currentTimeMillis()
        val resolvedId = session.id.ifBlank { UUID.randomUUID().toString() }
        val existing = dao.getCompanionSessionById(resolvedId)
        val entity = StudentCompanionSessionEntity(
            id = resolvedId,
            title = session.title,
            educationLevel = session.educationLevel,
            educationBoard = session.educationBoard,
            subject = session.subject,
            language = session.language.name,
            mode = session.mode.name,
            messagesJson = encodeCompanionMessages(session.messages),
            createdAt = existing?.createdAt ?: session.createdAt,
            updatedAt = now
        )
        dao.upsertCompanionSession(entity)
        return entity.toDomain()
    }

    override suspend fun deleteCompanionSession(id: String) {
        if (id.isNotBlank()) dao.deleteCompanionSessionById(id)
    }

    // -------------------------------------------------------------------------
    // Entity <-> Domain & JSON Codecs
    // -------------------------------------------------------------------------

    private fun parseLanguage(raw: String): LearningLanguageOption =
        LearningLanguageOption.entries.firstOrNull {
            it.name.equals(raw, ignoreCase = true) ||
                it.displayLabel.equals(raw, ignoreCase = true)
        } ?: LearningLanguageOption.ENGLISH

    private fun StudentStudyNoteEntity.toDomain(): SavedStudentStudyNote = SavedStudentStudyNote(
        id = id,
        title = title,
        educationLevel = educationLevel,
        educationBoard = educationBoard,
        subject = subject,
        topic = topic,
        language = parseLanguage(language),
        content = content,
        notesSection = notesSection,
        exercisesSection = exercisesSection,
        solutionsSection = solutionsSection,
        modelId = modelId,
        createdAt = createdAt,
        updatedAt = updatedAt
    )

    private fun StudentTestPaperEntity.toDomain(): GeneratedTestPaper = GeneratedTestPaper(
        id = id,
        title = title,
        educationLevel = educationLevel,
        educationBoard = educationBoard,
        subject = subject,
        topic = topic,
        language = parseLanguage(language),
        difficulty = difficulty,
        questionTypeLabel = questionTypeLabel,
        totalMarks = totalMarks,
        marksPerQuestion = marksPerQuestion,
        negativeMarkingEnabled = negativeMarkingEnabled != 0,
        negativeMarkPenalty = negativeMarkPenalty,
        timeLimitMinutes = timeLimitMinutes,
        questions = decodeQuestions(questionsJson),
        modelId = modelId,
        createdAt = createdAt
    )

    private fun StudentTestAttemptEntity.toDomain(): CompletedTestAttempt = CompletedTestAttempt(
        id = id,
        testPaperId = testPaperId,
        title = title,
        educationLevel = educationLevel,
        educationBoard = educationBoard,
        subject = subject,
        topic = topic,
        language = parseLanguage(language),
        difficulty = difficulty,
        totalQuestions = totalQuestions,
        correctCount = correctCount,
        incorrectCount = incorrectCount,
        unansweredCount = unansweredCount,
        pendingEvaluationCount = pendingEvaluationCount,
        marksObtained = marksObtained,
        totalMarks = totalMarks,
        percentage = percentage,
        accuracyPercentage = accuracyPercentage,
        timeTakenSeconds = timeTakenSeconds,
        negativeMarkingApplied = negativeMarkingApplied != 0,
        evaluations = decodeEvaluations(evaluationsJson),
        completedAt = completedAt
    )

    private fun StudentPracticeSessionEntity.toDomain(): SavedPracticeSession = SavedPracticeSession(
        id = id,
        title = title,
        educationLevel = educationLevel,
        educationBoard = educationBoard,
        subject = subject,
        topic = topic,
        difficulty = difficulty,
        language = parseLanguage(language),
        questions = decodeQuestions(questionsJson),
        answersByQuestionId = decodePracticeAnswers(answersJson),
        attemptedCount = attemptedCount,
        correctCount = correctCount,
        incorrectCount = incorrectCount,
        accuracyPercentage = accuracyPercentage,
        createdAt = createdAt,
        updatedAt = updatedAt
    )

    private fun StudentCompanionSessionEntity.toDomain(): SavedCompanionSession {
        val resolvedMode = CompanionStudyMode.entries.firstOrNull {
            it.name.equals(mode, ignoreCase = true)
        } ?: CompanionStudyMode.DOUBT_SOLVING
        return SavedCompanionSession(
            id = id,
            title = title,
            educationLevel = educationLevel,
            educationBoard = educationBoard,
            subject = subject,
            language = parseLanguage(language),
            mode = resolvedMode,
            messages = decodeCompanionMessages(messagesJson),
            createdAt = createdAt,
            updatedAt = updatedAt
        )
    }

    private fun encodeQuestions(questions: List<ExamQuestion>): String {
        val arr = JSONArray()
        questions.forEach { q ->
            val obj = JSONObject()
            obj.put("id", q.id)
            obj.put("number", q.number)
            obj.put("text", q.text)
            obj.put("type", q.type.name)
            obj.put("options", JSONArray(q.options))
            val pairsArr = JSONArray()
            q.matchPairs.forEach { pair ->
                pairsArr.put(JSONObject().put("left", pair.left).put("right", pair.right))
            }
            obj.put("matchPairs", pairsArr)
            obj.put("matchRightChoices", JSONArray(q.matchRightChoices))
            obj.put("correctAnswer", q.correctAnswer)
            obj.put("acceptableAnswers", JSONArray(q.acceptableAnswers))
            obj.put("marks", q.marks)
            obj.put("explanation", q.explanation)
            obj.put("difficulty", q.difficulty)
            obj.put("topic", q.topic)
            arr.put(obj)
        }
        return arr.toString()
    }

    private fun decodeQuestions(raw: String): List<ExamQuestion> = runCatching {
        val arr = JSONArray(raw)
        buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val opts = buildList {
                    val optArr = obj.optJSONArray("options")
                    if (optArr != null) {
                        for (j in 0 until optArr.length()) add(optArr.optString(j))
                    }
                }
                val pairs = buildList {
                    val pArr = obj.optJSONArray("matchPairs")
                    if (pArr != null) {
                        for (j in 0 until pArr.length()) {
                            val p = pArr.getJSONObject(j)
                            add(ExamMatchPair(p.optString("left"), p.optString("right")))
                        }
                    }
                }
                val rightChoices = buildList {
                    val rArr = obj.optJSONArray("matchRightChoices")
                    if (rArr != null) {
                        for (j in 0 until rArr.length()) add(rArr.optString(j))
                    }
                }
                val acceptable = buildList {
                    val aArr = obj.optJSONArray("acceptableAnswers")
                    if (aArr != null) {
                        for (j in 0 until aArr.length()) add(aArr.optString(j))
                    }
                }
                add(
                    ExamQuestion(
                        id = obj.optString("id", "q_${i + 1}"),
                        number = obj.optInt("number", i + 1),
                        text = obj.optString("text"),
                        type = ExamQuestionType.fromRaw(obj.optString("type")),
                        options = opts,
                        matchPairs = pairs,
                        matchRightChoices = rightChoices.ifEmpty { pairs.map { it.right } },
                        correctAnswer = obj.optString("correctAnswer"),
                        acceptableAnswers = acceptable,
                        marks = obj.optDouble("marks", 1.0),
                        explanation = obj.optString("explanation"),
                        difficulty = obj.optString("difficulty", "Medium"),
                        topic = obj.optString("topic")
                    )
                )
            }
        }
    }.getOrDefault(emptyList())

    private fun encodeEvaluations(evaluations: List<QuestionEvaluation>): String {
        val arr = JSONArray()
        evaluations.forEach { ev ->
            arr.put(
                JSONObject()
                    .put("questionId", ev.questionId)
                    .put("questionNumber", ev.questionNumber)
                    .put("questionText", ev.questionText)
                    .put("questionType", ev.questionType.name)
                    .put("studentAnswerDisplay", ev.studentAnswerDisplay)
                    .put("correctAnswerDisplay", ev.correctAnswerDisplay)
                    .put("status", ev.status.name)
                    .put("marksAwarded", ev.marksAwarded)
                    .put("maxMarks", ev.maxMarks)
                    .put("explanation", ev.explanation)
                    .put("evaluationNote", ev.evaluationNote)
            )
        }
        return arr.toString()
    }

    private fun decodeEvaluations(raw: String): List<QuestionEvaluation> = runCatching {
        val arr = JSONArray(raw)
        buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val status = EvaluationStatus.entries.firstOrNull {
                    it.name == obj.optString("status")
                } ?: EvaluationStatus.UNANSWERED
                add(
                    QuestionEvaluation(
                        questionId = obj.optString("questionId"),
                        questionNumber = obj.optInt("questionNumber", i + 1),
                        questionText = obj.optString("questionText"),
                        questionType = ExamQuestionType.fromRaw(obj.optString("questionType")),
                        studentAnswerDisplay = obj.optString("studentAnswerDisplay"),
                        correctAnswerDisplay = obj.optString("correctAnswerDisplay"),
                        status = status,
                        marksAwarded = obj.optDouble("marksAwarded", 0.0),
                        maxMarks = obj.optDouble("maxMarks", 1.0),
                        explanation = obj.optString("explanation"),
                        evaluationNote = obj.optString("evaluationNote")
                    )
                )
            }
        }
    }.getOrDefault(emptyList())

    private fun encodePracticeAnswers(answers: Map<String, PracticeAnswerState>): String {
        val root = JSONObject()
        answers.forEach { (qId, state) ->
            root.put(
                qId,
                JSONObject()
                    .put("selectedAnswer", state.selectedAnswer)
                    .put("isChecked", state.isChecked)
                    .put("isCorrect", state.isCorrect)
                    .put("feedbackNote", state.feedbackNote)
            )
        }
        return root.toString()
    }

    private fun decodePracticeAnswers(raw: String): Map<String, PracticeAnswerState> = runCatching {
        val root = JSONObject(raw)
        val result = LinkedHashMap<String, PracticeAnswerState>()
        val keys = root.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val obj = root.getJSONObject(k)
            result[k] = PracticeAnswerState(
                selectedAnswer = obj.optString("selectedAnswer"),
                isChecked = obj.optBoolean("isChecked", false),
                isCorrect = obj.optBoolean("isCorrect", false),
                feedbackNote = obj.optString("feedbackNote")
            )
        }
        result
    }.getOrDefault(emptyMap())

    private fun encodeCompanionMessages(messages: List<CompanionChatMessage>): String {
        val arr = JSONArray()
        messages.forEach { msg ->
            arr.put(
                JSONObject()
                    .put("id", msg.id)
                    .put("isUser", msg.isUser)
                    .put("content", msg.content)
                    .put("timestamp", msg.timestamp)
            )
        }
        return arr.toString()
    }

    private fun decodeCompanionMessages(raw: String): List<CompanionChatMessage> = runCatching {
        val arr = JSONArray(raw)
        buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                add(
                    CompanionChatMessage(
                        id = obj.optString("id", UUID.randomUUID().toString()),
                        isUser = obj.optBoolean("isUser", false),
                        content = obj.optString("content"),
                        timestamp = obj.optLong("timestamp", System.currentTimeMillis())
                    )
                )
            }
        }
    }.getOrDefault(emptyList())
}
