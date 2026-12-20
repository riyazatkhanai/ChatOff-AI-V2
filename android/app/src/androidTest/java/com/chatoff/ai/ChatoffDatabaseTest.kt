package com.chatoff.ai

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.chatoff.ai.data.local.db.ChatoffDatabase
import com.chatoff.ai.data.repository.ChatRepository
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ChatoffDatabaseTest {

    private lateinit var database: ChatoffDatabase
    private lateinit var repository: ChatRepository

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(context, ChatoffDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        repository = ChatRepository(database.chatDao())
    }

    @After
    fun tearDown() {
        database.close()
    }

    @Test
    fun saveRestoreRenameSearchDeleteAndInterruptRecoveryWorkEndToEnd() = runTest {
        val mathConv = repository.createConversation(Subject.MATHEMATICS)
        val sciConv = repository.createConversation(Subject.SCIENCE)

        repository.appendUserMessage(mathConv.id, "Solve 2x + 4 = 10")
        val streaming = repository.createStreamingAssistantMessage(mathConv.id)
        repository.updateAssistantMessage(mathConv.id, streaming.id, "Step 1: Subtract 4", MessageStatus.STREAMING)

        // Simulate app restart recovery of interrupted generation
        val recoveredCount = repository.recoverInterruptedGenerations()
        assertEquals(1, recoveredCount)
        val restoredMessages = repository.getMessagesOnce(mathConv.id)
        assertEquals(2, restoredMessages.size)
        assertEquals(MessageStatus.INTERRUPTED, restoredMessages.last().status)
        assertEquals("Step 1: Subtract 4", restoredMessages.last().content)

        // Subject separation check
        assertEquals(Subject.MATHEMATICS, repository.getConversation(mathConv.id)?.subject)
        assertEquals(Subject.SCIENCE, repository.getConversation(sciConv.id)?.subject)
        assertTrue(repository.getMessagesOnce(sciConv.id).isEmpty())

        // Rename & search check
        repository.renameConversation(mathConv.id, "Linear Equations Practice")
        val searchHits = repository.searchConversations("Linear").first()
        assertEquals(1, searchHits.size)
        assertEquals(mathConv.id, searchHits.first().id)

        // Delete cascade check
        repository.deleteConversation(mathConv.id)
        assertTrue(repository.getMessagesOnce(mathConv.id).isEmpty())
    }
}
