package com.chatoff.ai

import android.app.Application
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.chatoff.ai.data.local.db.ChatoffDatabase
import com.chatoff.ai.data.repository.ChatRepository
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class ChatoffRoomDatabaseJvmTest {

    private lateinit var context: Context
    private lateinit var dbName: String
    private lateinit var database: ChatoffDatabase
    private lateinit var repository: ChatRepository

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        dbName = "chatoff_test_${System.nanoTime()}.db"
        database = openFileBackedDb(dbName)
        repository = ChatRepository(database.chatDao())
    }

    private fun openFileBackedDb(
        name: String,
        attachProductionOpenCallback: Boolean = true
    ): ChatoffDatabase {
        val builder = Room.databaseBuilder(context, ChatoffDatabase::class.java, name)
            .allowMainThreadQueries()
        if (attachProductionOpenCallback) {
            builder.addCallback(ChatoffDatabase.createOpenCallback())
        }
        return builder.build()
    }

    @After
    fun tearDown() {
        database.close()
        context.deleteDatabase(dbName)
    }

    @Test
    fun conversationCreationAndImmediateUserAndAiPersistence() = runTest {
        val conv = repository.createConversation(Subject.MATHEMATICS)
        assertEquals(Subject.MATHEMATICS, conv.subject)

        val userMsg = repository.appendUserMessage(conv.id, "Solve 3x + 7 = 22 step by step.")
        assertEquals(MessageRole.USER, userMsg.role)
        assertEquals(MessageStatus.COMPLETE, userMsg.status)

        val aiPlaceholder = repository.createStreamingAssistantMessage(conv.id)
        repository.updateAssistantMessage(
            conversationId = conv.id,
            messageId = aiPlaceholder.id,
            content = "Step 1: Subtract 7 from both sides -> 3x = 15. Step 2: Divide by 3 -> x = 5.",
            status = MessageStatus.COMPLETE
        )

        val messages = repository.getMessagesOnce(conv.id)
        assertEquals(2, messages.size)
        assertEquals("Solve 3x + 7 = 22 step by step.", messages[0].content)
        assertTrue(messages[1].content.contains("x = 5"))
        assertEquals(MessageStatus.COMPLETE, messages[1].status)
    }

    @Test
    fun subjectAndStartNewChatSeparationIsStrictlyEnforcedAcrossConversations() = runTest {
        val mathConv = repository.createConversation(Subject.MATHEMATICS)
        val gkConv = repository.createConversation(Subject.GENERAL_KNOWLEDGE)
        val startChatConv = repository.createConversation(Subject.START_NEW_CHAT)

        repository.appendUserMessage(mathConv.id, "Solve 3x + 7 = 22")
        repository.appendUserMessage(gkConv.id, "Why do stars twinkle?")
        repository.appendUserMessage(startChatConv.id, "Give me five practical ideas for improving my daily productivity.")

        val restoredMath = repository.getConversation(mathConv.id)
        val restoredGk = repository.getConversation(gkConv.id)
        val restoredStartChat = repository.getConversation(startChatConv.id)

        assertEquals(Subject.MATHEMATICS, restoredMath?.subject)
        assertEquals(Subject.GENERAL_KNOWLEDGE, restoredGk?.subject)
        assertEquals(Subject.START_NEW_CHAT, restoredStartChat?.subject)
        assertEquals(1, repository.getMessagesOnce(mathConv.id).size)
        assertEquals(1, repository.getMessagesOnce(gkConv.id).size)
        assertEquals(1, repository.getMessagesOnce(startChatConv.id).size)
        assertTrue(restoredStartChat?.title?.startsWith("Give me five practical ideas") == true)
    }

    @Test
    fun renameSearchAndCascadeDeleteWorkCorrectly() = runTest {
        val conv = repository.createConversation(Subject.COMPUTER_BASICS)
        repository.appendUserMessage(conv.id, "Explain hardware and software.")
        repository.renameConversation(conv.id, "Hardware & Software Notes")

        val byTitle = repository.searchConversations("Hardware").first()
        assertEquals(1, byTitle.size)
        assertEquals("Hardware & Software Notes", byTitle.first().title)

        val byBody = repository.searchConversations("software").first()
        assertEquals(1, byBody.size)
        assertEquals(conv.id, byBody.first().id)

        repository.deleteConversation(conv.id)
        assertNull(repository.getConversation(conv.id))
        assertTrue(repository.getMessagesOnce(conv.id).isEmpty())
    }

    @Test
    fun persistenceAndInterruptedRecoverySurviveSimulatedAppRestart() = runTest {
        val conv = repository.createConversation(Subject.START_NEW_CHAT)
        repository.appendUserMessage(conv.id, "Give me five productivity ideas")
        val partialAi = repository.createStreamingAssistantMessage(conv.id)
        repository.updateAssistantMessage(
            conversationId = conv.id,
            messageId = partialAi.id,
            content = "1. Time-block your top three tasks...",
            status = MessageStatus.STREAMING
        )

        // Simulate app process termination & cold restart by closing and reopening the SQLite file
        database.close()
        database = openFileBackedDb(dbName)
        repository = ChatRepository(database.chatDao())

        val recovered = repository.recoverInterruptedGenerations()
        assertEquals(1, recovered)

        val restoredConv = repository.getConversation(conv.id)
        assertNotNull(restoredConv)
        assertEquals(Subject.START_NEW_CHAT, restoredConv?.subject)

        val restoredMsgs = repository.getMessagesOnce(conv.id)
        assertEquals(2, restoredMsgs.size)
        assertEquals(MessageStatus.INTERRUPTED, restoredMsgs[1].status)
        assertEquals("1. Time-block your top three tasks...", restoredMsgs[1].content)
    }

    @Test
    fun legacyEnglishAndBlankChatHistoryMigratesSafelyWithoutLosingMessages() = runTest {
        val legacyCreated = 1_700_000_000_000L
        val legacyUpdated = 1_700_000_050_000L
        val msgTimestamp = 1_700_000_025_000L

        // Step 1: Open the SQLite file WITHOUT the new open callback to simulate a pre-update v1.0/v1.1 database
        database.close()
        val legacyDb = openFileBackedDb(dbName, attachProductionOpenCallback = false)
        val rawSqlite = legacyDb.openHelper.writableDatabase
        rawSqlite.execSQL(
            "INSERT INTO conversations (id, subject_id, title, created_at, updated_at, last_message_preview) " +
                "VALUES ('legacy-grammar', 'english_grammar', 'Nouns Practice', $legacyCreated, $legacyUpdated, 'Explain nouns')"
        )
        rawSqlite.execSQL(
            "INSERT INTO conversations (id, subject_id, title, created_at, updated_at, last_message_preview) " +
                "VALUES ('legacy-speaking', 'english_speaking', 'Daily Conversation', $legacyCreated, $legacyUpdated, 'Practice speaking')"
        )
        rawSqlite.execSQL(
            "INSERT INTO conversations (id, subject_id, title, created_at, updated_at, last_message_preview) " +
                "VALUES ('legacy-blank', 'blank_chat', 'Blank Chat', $legacyCreated, $legacyUpdated, 'Hello')"
        )
        rawSqlite.execSQL(
            "INSERT INTO messages (id, conversation_id, role, content, timestamp, status) " +
                "VALUES ('m-g1', 'legacy-grammar', 'USER', 'Explain nouns', $msgTimestamp, 'COMPLETE')"
        )
        rawSqlite.execSQL(
            "INSERT INTO messages (id, conversation_id, role, content, timestamp, status) " +
                "VALUES ('m-s1', 'legacy-speaking', 'USER', 'Practice speaking', $msgTimestamp, 'COMPLETE')"
        )
        rawSqlite.execSQL(
            "INSERT INTO messages (id, conversation_id, role, content, timestamp, status) " +
                "VALUES ('m-b1', 'legacy-blank', 'USER', 'Hello', $msgTimestamp, 'COMPLETE')"
        )
        legacyDb.close()

        // Step 2: Reopen the exact SQLite file using the production ChatoffDatabase.createOpenCallback()
        // (do NOT call normalizeLegacySubjectIds directly — verify onOpen triggers automatically!)
        database = openFileBackedDb(dbName, attachProductionOpenCallback = true)
        repository = ChatRepository(database.chatDao())

        // Verify persisted raw SQLite subject_id values were normalized by onOpen
        val migratedRawIds = mutableMapOf<String, String>()
        database.openHelper.readableDatabase.query(
            "SELECT id, subject_id FROM conversations"
        ).use { cursor ->
            while (cursor.moveToNext()) {
                migratedRawIds[cursor.getString(0)] = cursor.getString(1)
            }
        }
        assertEquals("english", migratedRawIds["legacy-grammar"])
        assertEquals("english", migratedRawIds["legacy-speaking"])
        assertEquals("start_new_chat", migratedRawIds["legacy-blank"])

        // Verify domain conversations, timestamps, titles, previews, and linked messages remain 100% intact
        val grammarConv = repository.getConversation("legacy-grammar")
        val speakingConv = repository.getConversation("legacy-speaking")
        val blankConv = repository.getConversation("legacy-blank")

        assertEquals(Subject.ENGLISH, grammarConv?.subject)
        assertEquals("Nouns Practice", grammarConv?.title)
        assertEquals(legacyCreated, grammarConv?.createdAt)
        assertEquals(legacyUpdated, grammarConv?.updatedAt)

        assertEquals(Subject.ENGLISH, speakingConv?.subject)
        assertEquals("Daily Conversation", speakingConv?.title)
        assertEquals(legacyCreated, speakingConv?.createdAt)
        assertEquals(legacyUpdated, speakingConv?.updatedAt)

        assertEquals(Subject.START_NEW_CHAT, blankConv?.subject)
        assertEquals("Blank Chat", blankConv?.title)
        assertEquals(legacyCreated, blankConv?.createdAt)
        assertEquals(legacyUpdated, blankConv?.updatedAt)

        val grammarMsgs = repository.getMessagesOnce("legacy-grammar")
        val speakingMsgs = repository.getMessagesOnce("legacy-speaking")
        val blankMsgs = repository.getMessagesOnce("legacy-blank")
        assertEquals(1, grammarMsgs.size)
        assertEquals("m-g1", grammarMsgs.first().id)
        assertEquals("Explain nouns", grammarMsgs.first().content)
        assertEquals(msgTimestamp, grammarMsgs.first().timestamp)
        assertEquals(1, speakingMsgs.size)
        assertEquals("m-s1", speakingMsgs.first().id)
        assertEquals("Practice speaking", speakingMsgs.first().content)
        assertEquals(msgTimestamp, speakingMsgs.first().timestamp)
        assertEquals(1, blankMsgs.size)
        assertEquals("m-b1", blankMsgs.first().id)
        assertEquals("Hello", blankMsgs.first().content)
        assertEquals(msgTimestamp, blankMsgs.first().timestamp)

        // Step 3: Reopen a second time to verify onOpen migration is idempotent with zero duplicates/loss
        database.close()
        database = openFileBackedDb(dbName, attachProductionOpenCallback = true)
        repository = ChatRepository(database.chatDao())

        val allAfterSecondOpen = repository.observeConversations().first()
        assertEquals(3, allAfterSecondOpen.size)
        assertEquals(Subject.ENGLISH, repository.getConversation("legacy-grammar")?.subject)
        assertEquals(Subject.ENGLISH, repository.getConversation("legacy-speaking")?.subject)
        assertEquals(Subject.START_NEW_CHAT, repository.getConversation("legacy-blank")?.subject)
        assertEquals(1, repository.getMessagesOnce("legacy-grammar").size)
        assertEquals(1, repository.getMessagesOnce("legacy-speaking").size)
        assertEquals(1, repository.getMessagesOnce("legacy-blank").size)
    }
}
