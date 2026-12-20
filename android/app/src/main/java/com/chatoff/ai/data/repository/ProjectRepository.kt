package com.chatoff.ai.data.repository

import com.chatoff.ai.data.local.db.AttachmentDao
import com.chatoff.ai.data.local.db.ChatDao
import com.chatoff.ai.data.local.db.ProjectDao
import com.chatoff.ai.data.local.db.ProjectEntity
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.domain.model.ProjectColorOption
import com.chatoff.ai.domain.model.ProjectIconOption
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import java.util.UUID

/**
 * Local-only repository for Projects Workspaces backed by Room SQLite.
 * Preserves conversations in general history by default when deleting a project.
 */
class ProjectRepository(
    private val projectDao: ProjectDao,
    private val chatDao: ChatDao,
    private val attachmentDao: AttachmentDao
) {

    fun observeProjects(query: String = ""): Flow<List<Project>> {
        val trimmed = query.trim()
        val baseFlow = if (trimmed.isEmpty()) {
            projectDao.observeAllProjects()
        } else {
            projectDao.searchProjects(trimmed)
        }
        return combine(
            baseFlow,
            chatDao.observeAllConversations(),
            attachmentDao.observeAllProjectFiles()
        ) { projects, conversations, files ->
            val chatCounts = conversations
                .filter { it.projectId != null }
                .groupingBy { it.projectId!! }
                .eachCount()
            val fileCounts = files
                .filter { it.projectId != null }
                .groupingBy { it.projectId!! }
                .eachCount()

            projects.map { entity ->
                entity.toDomain(
                    conversationCount = chatCounts[entity.id] ?: 0,
                    fileCount = fileCounts[entity.id] ?: 0
                )
            }
        }
    }

    fun observeProject(projectId: String): Flow<Project?> =
        combine(
            projectDao.observeProjectById(projectId),
            chatDao.observeConversationsForProject(projectId),
            attachmentDao.observeProjectFiles(projectId)
        ) { entity, convs, files ->
            entity?.toDomain(conversationCount = convs.size, fileCount = files.size)
        }

    suspend fun getProject(projectId: String): Project? =
        projectDao.getProjectById(projectId)?.toDomain()

    suspend fun createProject(
        name: String,
        description: String = "",
        instructions: String = "",
        iconKey: String = ProjectIconOption.FOLDER.key,
        colorKey: String = ProjectColorOption.EMERALD.key
    ): Project {
        val cleanedName = name.trim().ifBlank { "Untitled Project" }
        val now = System.currentTimeMillis()
        val entity = ProjectEntity(
            id = UUID.randomUUID().toString(),
            name = cleanedName,
            description = description.trim(),
            instructions = instructions.trim(),
            iconKey = ProjectIconOption.fromKey(iconKey).key,
            colorKey = ProjectColorOption.fromKey(colorKey).key,
            createdAt = now,
            updatedAt = now
        )
        projectDao.insertProject(entity)
        return entity.toDomain()
    }

    suspend fun updateProject(
        projectId: String,
        name: String,
        description: String,
        instructions: String,
        iconKey: String,
        colorKey: String
    ) {
        val cleanedName = name.trim()
        if (cleanedName.isEmpty()) return
        projectDao.updateProject(
            projectId = projectId,
            name = cleanedName,
            description = description.trim(),
            instructions = instructions.trim(),
            iconKey = ProjectIconOption.fromKey(iconKey).key,
            colorKey = ProjectColorOption.fromKey(colorKey).key,
            updatedAt = System.currentTimeMillis()
        )
    }

    suspend fun renameProject(projectId: String, newName: String) {
        val cleaned = newName.trim()
        if (cleaned.isNotEmpty()) {
            projectDao.renameProject(projectId, cleaned, System.currentTimeMillis())
        }
    }

    suspend fun updateProjectInstructions(projectId: String, instructions: String) {
        projectDao.updateProjectInstructions(projectId, instructions.trim(), System.currentTimeMillis())
    }

    suspend fun deleteProject(projectId: String, deleteConversations: Boolean = false) {
        projectDao.deleteProjectSafely(projectId, deleteConversations)
    }

    private fun ProjectEntity.toDomain(
        conversationCount: Int = 0,
        fileCount: Int = 0
    ): Project = Project(
        id = id,
        name = name,
        description = description,
        instructions = instructions,
        iconKey = iconKey,
        colorKey = colorKey,
        createdAt = createdAt,
        updatedAt = updatedAt,
        conversationCount = conversationCount,
        fileCount = fileCount
    )
}
