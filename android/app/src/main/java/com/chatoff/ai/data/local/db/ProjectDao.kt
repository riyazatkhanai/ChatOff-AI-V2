package com.chatoff.ai.data.local.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface ProjectDao {

    @Query("SELECT * FROM projects ORDER BY updated_at DESC")
    fun observeAllProjects(): Flow<List<ProjectEntity>>

    @Query(
        """
        SELECT * FROM projects
        WHERE name LIKE '%' || :query || '%'
           OR description LIKE '%' || :query || '%'
           OR instructions LIKE '%' || :query || '%'
        ORDER BY updated_at DESC
        """
    )
    fun searchProjects(query: String): Flow<List<ProjectEntity>>

    @Query("SELECT * FROM projects WHERE id = :projectId LIMIT 1")
    fun observeProjectById(projectId: String): Flow<ProjectEntity?>

    @Query("SELECT * FROM projects WHERE id = :projectId LIMIT 1")
    suspend fun getProjectById(projectId: String): ProjectEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertProject(project: ProjectEntity)

    @Query(
        """
        UPDATE projects
        SET name = :name,
            description = :description,
            instructions = :instructions,
            icon_key = :iconKey,
            color_key = :colorKey,
            updated_at = :updatedAt
        WHERE id = :projectId
        """
    )
    suspend fun updateProject(
        projectId: String,
        name: String,
        description: String,
        instructions: String,
        iconKey: String,
        colorKey: String,
        updatedAt: Long
    )

    @Query("UPDATE projects SET instructions = :instructions, updated_at = :updatedAt WHERE id = :projectId")
    suspend fun updateProjectInstructions(projectId: String, instructions: String, updatedAt: Long)

    @Query("UPDATE projects SET name = :name, updated_at = :updatedAt WHERE id = :projectId")
    suspend fun renameProject(projectId: String, name: String, updatedAt: Long)

    @Query("DELETE FROM projects WHERE id = :projectId")
    suspend fun deleteProjectById(projectId: String)

    @Query("UPDATE conversations SET project_id = NULL WHERE project_id = :projectId")
    suspend fun detachConversations(projectId: String)

    @Query("DELETE FROM conversations WHERE project_id = :projectId")
    suspend fun deleteConversationsInProject(projectId: String)

    @Query("DELETE FROM attachments WHERE project_id = :projectId AND conversation_id IS NULL")
    suspend fun deleteProjectReferenceAttachments(projectId: String)

    /**
     * Atomically deletes a project while preserving all conversations in general chat history
     * unless [deleteConversations] is explicitly requested by the user.
     */
    @Transaction
    suspend fun deleteProjectSafely(projectId: String, deleteConversations: Boolean) {
        if (deleteConversations) {
            deleteConversationsInProject(projectId)
        } else {
            detachConversations(projectId)
        }
        deleteProjectReferenceAttachments(projectId)
        deleteProjectById(projectId)
    }
}
