package com.chatoff.ai

import android.app.Application
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.chatoff.ai.ai.PromptCompositionEngine
import com.chatoff.ai.data.local.db.ChatoffDatabase
import com.chatoff.ai.data.repository.ChatRepository
import com.chatoff.ai.data.repository.ProjectRepository
import com.chatoff.ai.documents.DocumentSecurityGuard
import com.chatoff.ai.documents.DocxParser
import com.chatoff.ai.documents.PdfIntelligenceEngine
import com.chatoff.ai.documents.ProjectContextRetriever
import com.chatoff.ai.documents.UnsafeDocumentException
import com.chatoff.ai.domain.model.AttachmentType
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.DocumentChunk
import com.chatoff.ai.domain.model.EducationalTool
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.domain.model.ProjectColorOption
import com.chatoff.ai.domain.model.ProjectIconOption
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.DocumentMarkdownParser
import com.chatoff.ai.export.DocxGenerator
import com.chatoff.ai.export.PdfGenerator
import com.chatoff.ai.ui.components.formatLatexMath
import com.chatoff.ai.ui.navigation.AppRoute
import com.chatoff.ai.ui.navigation.AppRoutePersistence
import com.chatoff.ai.ui.navigation.BottomTab
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class AdvancedUpgradeFeatureTest {

    private lateinit var context: Context
    private val createdDbNames = mutableListOf<String>()
    private val tempFiles = mutableListOf<File>()

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
    }

    @After
    fun tearDown() {
        createdDbNames.forEach { context.deleteDatabase(it) }
        tempFiles.forEach { runCatching { it.delete() } }
    }

    private fun newDbName(prefix: String): String =
        "${prefix}_${System.nanoTime()}.db".also { createdDbNames += it }

    private fun newTempFile(name: String): File =
        File(context.cacheDir, "${System.nanoTime()}_$name").also { tempFiles += it }

    // ── 1. Room v1 -> v2 Non-Destructive Migration ─────────────────────────────

    @Test
    fun roomMigrationV1ToV2PreservesAllExistingChatsAndMessagesWithoutDataLoss() = runTest {
        val dbName = newDbName("chatoff_mig_v1_v2")
        val dbFile = context.getDatabasePath(dbName)
        dbFile.parentFile?.mkdirs()

        // Create an authentic v1 SQLite database matching schemas/1.json
        SQLiteDatabase.openOrCreateDatabase(dbFile, null).use { sqlite ->
            sqlite.execSQL(
                """
                CREATE TABLE IF NOT EXISTS `conversations` (
                    `id` TEXT NOT NULL,
                    `subject_id` TEXT NOT NULL,
                    `title` TEXT NOT NULL,
                    `created_at` INTEGER NOT NULL,
                    `updated_at` INTEGER NOT NULL,
                    `last_message_preview` TEXT NOT NULL,
                    PRIMARY KEY(`id`)
                )
                """.trimIndent()
            )
            sqlite.execSQL(
                """
                CREATE TABLE IF NOT EXISTS `messages` (
                    `id` TEXT NOT NULL,
                    `conversation_id` TEXT NOT NULL,
                    `role` TEXT NOT NULL,
                    `content` TEXT NOT NULL,
                    `timestamp` INTEGER NOT NULL,
                    `status` TEXT NOT NULL,
                    PRIMARY KEY(`id`),
                    FOREIGN KEY(`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )
                """.trimIndent()
            )
            sqlite.execSQL(
                "CREATE INDEX IF NOT EXISTS `index_conversations_updated_at` ON `conversations` (`updated_at`)"
            )
            sqlite.execSQL(
                "CREATE INDEX IF NOT EXISTS `index_conversations_subject_id` ON `conversations` (`subject_id`)"
            )
            sqlite.execSQL(
                "CREATE INDEX IF NOT EXISTS `index_messages_conversation_id_timestamp` ON `messages` (`conversation_id`, `timestamp`)"
            )
            sqlite.execSQL(
                "CREATE TABLE IF NOT EXISTS room_master_table (id INTEGER PRIMARY KEY, identity_hash TEXT)"
            )
            sqlite.execSQL(
                "INSERT OR REPLACE INTO room_master_table (id, identity_hash) VALUES(42, 'a097d950d888e94a4c9a9bd546011b47')"
            )
            sqlite.execSQL(
                """
                INSERT INTO conversations (id, subject_id, title, created_at, updated_at, last_message_preview)
                VALUES ('v1-math-1', 'mathematics', 'Algebra Review', 1700000001000, 1700000002000, 'Solve 2x = 10')
                """.trimIndent()
            )
            sqlite.execSQL(
                """
                INSERT INTO messages (id, conversation_id, role, content, timestamp, status)
                VALUES ('v1-msg-1', 'v1-math-1', 'USER', 'Solve 2x = 10', 1700000001500, 'COMPLETE')
                """.trimIndent()
            )
            sqlite.execSQL(
                """
                INSERT INTO messages (id, conversation_id, role, content, timestamp, status)
                VALUES ('v1-msg-2', 'v1-math-1', 'ASSISTANT', 'Divide both sides by 2: x = 5.', 1700000001900, 'COMPLETE')
                """.trimIndent()
            )
            sqlite.version = 1
        }

        // Open with Room v5 + ALL_MIGRATIONS (v1 -> v2 -> v3 -> v4 -> v5)
        val migratedDb = Room.databaseBuilder(context, ChatoffDatabase::class.java, dbName)
            .addMigrations(*ChatoffDatabase.ALL_MIGRATIONS)
            .addCallback(ChatoffDatabase.createOpenCallback())
            .allowMainThreadQueries()
            .build()

        try {
            val chatRepo = ChatRepository(migratedDb.chatDao(), migratedDb.attachmentDao())
            val projectRepo = ProjectRepository(
                migratedDb.projectDao(),
                migratedDb.chatDao(),
                migratedDb.attachmentDao()
            )

            val restored = chatRepo.getConversation("v1-math-1")
            assertNotNull("v1 conversation must survive migration", restored)
            assertEquals("Algebra Review", restored?.title)
            assertEquals(Subject.MATHEMATICS, restored?.subject)
            assertNull("v1 conversation projectId should default to null", restored?.projectId)

            val msgs = chatRepo.getMessagesOnce("v1-math-1")
            assertEquals(2, msgs.size)
            assertEquals("Solve 2x = 10", msgs[0].content)
            assertTrue(msgs[1].content.contains("x = 5"))

            // Verify new v2 Projects table works seamlessly with the migrated v1 chat
            val project = projectRepo.createProject(
                name = "Grade 10 Math",
                description = "Board exam prep",
                instructions = "Show step-by-step algebra."
            )
            chatRepo.moveConversationToProject("v1-math-1", project.id)
            assertEquals(project.id, chatRepo.getConversation("v1-math-1")?.projectId)
        } finally {
            migratedDb.close()
        }
    }

    // ── 2. Projects CRUD, Move/Remove, Safe Deletion, Edit & Resend ───────────

    @Test
    fun projectsWorkspaceCrudMoveAndNonDestructiveDeletionWorkEndToEnd() = runTest {
        val dbName = newDbName("chatoff_projects")
        val db = Room.databaseBuilder(context, ChatoffDatabase::class.java, dbName)
            .allowMainThreadQueries()
            .build()

        try {
            val chatRepo = ChatRepository(db.chatDao(), db.attachmentDao())
            val projectRepo = ProjectRepository(db.projectDao(), db.chatDao(), db.attachmentDao())

            val proj = projectRepo.createProject(
                name = "Physics Chapter 3",
                description = "Motion and Force",
                instructions = "Always include SI units and formula checks.",
                iconKey = ProjectIconOption.SCIENCE.key,
                colorKey = ProjectColorOption.OCEAN.key
            )

            val conv = chatRepo.createConversation(Subject.SCIENCE)
            chatRepo.appendUserMessage(conv.id, "State Newton's second law.")

            // Move into project
            chatRepo.moveConversationToProject(conv.id, proj.id)
            val inProject = chatRepo.observeConversationsForProject(proj.id).first()
            assertEquals(1, inProject.size)
            assertEquals(conv.id, inProject.first().id)

            val observedProj = projectRepo.observeProject(proj.id).first()
            assertEquals(1, observedProj?.conversationCount)

            // Non-destructive delete preserves conversation in general history
            projectRepo.deleteProject(proj.id, deleteConversations = false)
            assertNull(projectRepo.getProject(proj.id))

            val preservedConv = chatRepo.getConversation(conv.id)
            assertNotNull("Conversation must be preserved when deleteConversations=false", preservedConv)
            assertNull("Conversation projectId must be detached to null", preservedConv?.projectId)
            assertEquals(1, chatRepo.getMessagesOnce(conv.id).size)

            // Edit & Resend truncates subsequent turns while keeping earlier turns
            val m1 = chatRepo.getMessagesOnce(conv.id).first()
            val ai1 = chatRepo.createStreamingAssistantMessage(conv.id)
            chatRepo.updateAssistantMessage(conv.id, ai1.id, "F = ma", MessageStatus.COMPLETE)
            chatRepo.appendUserMessage(conv.id, "Follow-up question")
            assertEquals(3, chatRepo.getMessagesOnce(conv.id).size)

            val edited = chatRepo.editUserMessageAndTruncateAfter(
                conversationId = conv.id,
                messageId = m1.id,
                newContent = "Explain Newton's second law with a numerical example."
            )
            assertNotNull(edited)
            val remaining = chatRepo.getMessagesOnce(conv.id)
            assertEquals(1, remaining.size)
            assertEquals("Explain Newton's second law with a numerical example.", remaining.first().content)
        } finally {
            db.close()
        }
    }

    // ── 3. DocumentSecurityGuard Hardening ─────────────────────────────────────

    @Test
    fun documentSecurityGuardValidatesMagicBytesAndBlocksSpoofedOrUnsafeFiles() {
        val validJpeg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(), 0x00)
        val jpegInfo = DocumentSecurityGuard.validateBytes(validJpeg, "geometry.jpg", "image/jpeg")
        assertEquals(AttachmentType.IMAGE, jpegInfo.detectedType)
        assertEquals("image/jpeg", jpegInfo.canonicalMimeType)

        val validPng = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00)
        val pngInfo = DocumentSecurityGuard.validateBytes(validPng, "diagram.png", "image/png")
        assertEquals(AttachmentType.IMAGE, pngInfo.detectedType)

        val validPdf = "%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF".toByteArray(StandardCharsets.ISO_8859_1)
        val pdfInfo = DocumentSecurityGuard.validateBytes(validPdf, "notes.pdf", "application/pdf")
        assertEquals(AttachmentType.PDF, pdfInfo.detectedType)

        // Spoofed extension: plain text disguised as PDF must be rejected
        var spoofBlocked = false
        try {
            DocumentSecurityGuard.validateBytes("not a real pdf".toByteArray(), "fake.pdf", "application/pdf")
        } catch (_: UnsafeDocumentException) {
            spoofBlocked = true
        }
        assertTrue("Spoofed PDF file must be rejected", spoofBlocked)

        // Macro-enabled .docm must be blocked
        var docmBlocked = false
        try {
            DocumentSecurityGuard.validateBytes(buildZipWithEntries("word/document.xml" to "<w:document/>"), "evil.docm", null)
        } catch (_: UnsafeDocumentException) {
            docmBlocked = true
        }
        assertTrue(".docm macro file must be blocked", docmBlocked)

        // .docx containing vbaProject.bin must be blocked
        var vbaBlocked = false
        try {
            val macroZip = buildZipWithEntries(
                "word/document.xml" to "<w:document/>",
                "word/vbaProject.bin" to "macro-payload"
            )
            DocumentSecurityGuard.validateBytes(macroZip, "homework.docx", null)
        } catch (_: UnsafeDocumentException) {
            vbaBlocked = true
        }
        assertTrue("DOCX containing vbaProject.bin must be blocked", vbaBlocked)

        // Zip-slip path traversal entry inside DOCX must be blocked
        var zipSlipBlocked = false
        try {
            val traversalZip = buildZipWithEntries(
                "word/document.xml" to "<w:document/>",
                "../../outside.txt" to "escaped"
            )
            DocumentSecurityGuard.validateBytes(traversalZip, "slip.docx", null)
        } catch (_: UnsafeDocumentException) {
            zipSlipBlocked = true
        }
        assertTrue("Zip-slip entry must be blocked", zipSlipBlocked)

        // Safe hyperlink allowlist
        assertTrue(DocumentSecurityGuard.isSafeHyperlink("https://example.org/lesson"))
        assertFalse(DocumentSecurityGuard.isSafeHyperlink("javascript:alert(1)"))
        assertFalse(DocumentSecurityGuard.isSafeHyperlink("file:///etc/passwd"))
    }

    // ── 4. Professional DOCX Generation + Parsing Round-Trip (English + Urdu) ─

    @Test
    fun docxGeneratorProducesValidOpenXmlWithTablesMathAndUrduRtlAndParsesBackCleanly() {
        val sampleMarkdown = """
            # Photosynthesis & Algebra Summary

            Photosynthesis converts **sunlight** into *chemical energy*.

            ## Key Formula
            $$6CO_2 + 6H_2O \rightarrow C_6H_{12}O_6 + 6O_2$$

            ## Comparison Table
            | Stage | Location | Main Output |
            | --- | --- | --- |
            | Light Reactions | Thylakoid | ATP & NADPH |
            | Calvin Cycle | Stroma | Glucose |

            ## Steps
            1. Light absorption by chlorophyll
            2. Water splitting and oxygen release
            3. Carbon fixation into sugar

            ## Urdu Summary
            پودے سورج کی روشنی کی مدد سے اپنی خوراک تیار کرتے ہیں۔
        """.trimIndent()

        val structured = DocumentMarkdownParser.parse(
            title = "Science & Urdu Study Guide",
            subtitle = "Science Teacher · CHATOFF AI",
            markdown = sampleMarkdown,
            pageSize = DocPageSize.A4
        )
        val outFile = newTempFile("study_guide.docx")
        val generated = DocxGenerator.generate(structured, outFile)

        assertTrue("Generated DOCX must exist and be non-empty", generated.exists() && generated.length() > 1000L)
        DocxGenerator.validateDocx(generated)

        // Parse the generated DOCX right back through DocxParser
        val parsed = DocxParser.parse(generated.readBytes())
        assertTrue("Extracted text should contain heading", parsed.extractedMarkdown.contains("Photosynthesis"))
        assertTrue("Extracted text should contain table rows", parsed.extractedMarkdown.contains("Thylakoid"))
        assertTrue("Extracted text should contain Calvin Cycle", parsed.extractedMarkdown.contains("Calvin Cycle"))
        assertTrue("Extracted text should preserve Urdu RTL text", parsed.extractedMarkdown.contains("پودے سورج کی روشنی"))
        assertTrue("Document should produce indexed sections", parsed.sections.isNotEmpty())
    }

    // ── 5. PDF Generation & PDF Text Intelligence ─────────────────────────────

    @Test
    fun pdfGeneratorCreatesValidPdfAndPdfIntelligenceExtractsTextAndDetectsScans() {
        val structured = DocumentMarkdownParser.parse(
            title = "Quadratic Equations Notes",
            subtitle = "Mathematics · CHATOFF AI",
            markdown = """
                ## Standard Form
                A quadratic equation is written as ${'$'}ax^2 + bx + c = 0$.

                - Identify coefficients ${'$'}a, b, c$.
                - Compute discriminant $\Delta = b^2 - 4ac$.
            """.trimIndent(),
            pageSize = DocPageSize.A4
        )
        val outPdf = newTempFile("math_notes.pdf")
        val generatedPdf = PdfGenerator.generate(structured, outPdf)
        assertTrue(generatedPdf.exists() && generatedPdf.length() > 100L)
        PdfGenerator.validatePdf(generatedPdf)

        // Verify PdfIntelligenceEngine text extraction on a real PDF content stream
        val textPdf = """
            %PDF-1.4
            1 0 obj << /Type /Page >> endobj
            2 0 obj << /Length 96 >>
            stream
            BT
            /F1 12 Tf
            (Chapter 1: Pythagorean Theorem states that a^2 + b^2 = c^2 for right triangles.) Tj
            ET
            endstream
            endobj
            %%EOF
        """.trimIndent().toByteArray(StandardCharsets.ISO_8859_1)

        val analyzed = PdfIntelligenceEngine.analyzePdfBytes(textPdf)
        assertEquals(1, analyzed.pageCount)
        assertFalse("Text-rich PDF should not be flagged as scanned", analyzed.isScannedOrVisual)
        assertTrue(analyzed.combinedText.contains("Pythagorean Theorem"))

        // Scanned / image-only PDF detection
        val scannedPdf = "%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF".toByteArray(StandardCharsets.ISO_8859_1)
        val scannedResult = PdfIntelligenceEngine.analyzePdfBytes(scannedPdf)
        assertTrue("Image-only PDF with no text must be detected as scanned", scannedResult.isScannedOrVisual)
    }

    // ── 6. Project Context Retriever, Prompt Composition & Math Formatting ────

    @Test
    fun projectContextRetrieverRanksPageHintsAndKeywordsWithCitations() {
        val file = ChatAttachment(
            id = "att-1",
            projectId = "proj-1",
            fileName = "Physics_Notes.pdf",
            mimeType = "application/pdf",
            type = AttachmentType.PDF,
            fileSizeBytes = 50_000,
            localPath = "/tmp/physics.pdf",
            pageCount = 3
        )
        val chunks = listOf(
            DocumentChunk("c1", "att-1", "proj-1", 1, "Kinematics", "Velocity is displacement divided by time.", 10),
            DocumentChunk("c2", "att-1", "proj-1", 2, "Ohm's Law", "Voltage equals current times resistance: V = IR.", 12),
            DocumentChunk("c3", "att-1", "proj-1", 3, "Optics", "Light bends when moving between glass and air.", 11)
        )

        val retrieved = ProjectContextRetriever.retrieveRelevantContext(
            query = "Explain page 2 Ohm's Law formula",
            projectFiles = listOf(file),
            chunks = chunks
        )
        assertTrue(retrieved.contains("[Source: Physics_Notes.pdf · Page 2"))
        assertTrue(retrieved.contains("V = IR"))
    }

    @Test
    fun promptCompositionPreservesOriginalTeacherPromptsAndLayersAllCapabilities() {
        val mathImg = ChatAttachment(
            id = "img-1",
            fileName = "triangle.png",
            mimeType = "image/png",
            type = AttachmentType.IMAGE,
            fileSizeBytes = 10_000,
            localPath = "/tmp/triangle.png"
        )
        val composed = PromptCompositionEngine.buildSystemInstruction(
            subject = Subject.MATHEMATICS,
            projectInstructions = "Teach for Grade 9 exam preparation.",
            attachments = listOf(mathImg),
            educationalTool = EducationalTool.MATH_SOLVER
        )

        // Exact original Mathematics teacher prompt preserved verbatim
        assertTrue(composed.contains(Subject.MATHEMATICS.systemPrompt))
        // Project instructions layered cleanly
        assertTrue(composed.contains("Teach for Grade 9 exam preparation."))
        // Mathematics Vision Engine protocol included for image attachment
        assertTrue(composed.contains("NEVER invent missing measurements"))
        // Educational tool directive included
        assertTrue(composed.contains(EducationalTool.MATH_SOLVER.label))
        // Verify all 15 educational tools exist
        assertEquals(15, EducationalTool.entries.size)
    }

    @Test
    fun appRoutePersistenceRoundTripsProjectWorkspaceAndFormatsGeometryMathSymbols() {
        val project = Project(
            id = "proj-99",
            name = "Board Prep",
            createdAt = 1000L,
            updatedAt = 2000L
        )
        val encoded = AppRoutePersistence.encode(AppRoute.ProjectWorkspace("proj-99", project))
        val restored = AppRoutePersistence.decode(encoded) as AppRoute.ProjectWorkspace
        assertEquals("proj-99", restored.projectId)
        assertNull(restored.initialProject)

        // Blank project ID safely falls back to Home
        assertEquals(
            AppRoute.MainTab(BottomTab.HOME),
            AppRoutePersistence.decode(listOf("PROJECT_WORKSPACE", "   "))
        )

        val formatted = formatLatexMath("""\triangle ABC \cong \triangle DEF, \angle A = 90^\circ, AB \perp BC""")
        assertTrue(formatted.contains("△"))
        assertTrue(formatted.contains("≅"))
        assertTrue(formatted.contains("∠"))
        assertTrue(formatted.contains("⊥"))
        assertTrue(formatted.contains("°"))
    }

    private fun buildZipWithEntries(vararg entries: Pair<String, String>): ByteArray {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zos ->
            entries.forEach { (name, content) ->
                zos.putNextEntry(ZipEntry(name))
                zos.write(content.toByteArray(StandardCharsets.UTF_8))
                zos.closeEntry()
            }
        }
        return out.toByteArray()
    }
}
