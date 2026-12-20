package com.chatoff.ai.data.repository

import com.chatoff.ai.data.local.db.TeacherToolkitDao
import com.chatoff.ai.data.local.db.TeacherToolkitItemEntity
import com.chatoff.ai.domain.model.TeacherToolkitModule
import com.chatoff.ai.domain.model.TeacherToolkitSavedItem
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.util.UUID

class TeacherToolkitRepository(
    private val dao: TeacherToolkitDao
) {

    fun observeAllItems(): Flow<List<TeacherToolkitSavedItem>> =
        dao.observeAll().map { entities -> entities.mapNotNull { it.toDomain() } }

    fun observeItemsForModule(module: TeacherToolkitModule): Flow<List<TeacherToolkitSavedItem>> =
        dao.observeByModule(module.routeKey).map { entities -> entities.mapNotNull { it.toDomain() } }

    suspend fun saveItem(
        id: String?,
        module: TeacherToolkitModule,
        title: String,
        subtitle: String,
        inputsJson: String,
        content: String
    ): TeacherToolkitSavedItem {
        val cleanedContent = content.trim()
        require(cleanedContent.isNotEmpty()) { "Cannot save empty content." }
        val now = System.currentTimeMillis()
        val resolvedId = id?.trim().takeUnless { it.isNullOrEmpty() } ?: UUID.randomUUID().toString()
        val existing = dao.getById(resolvedId)
        val entity = TeacherToolkitItemEntity(
            id = resolvedId,
            moduleId = module.routeKey,
            title = title.trim().ifEmpty { module.title },
            subtitle = subtitle.trim(),
            inputsJson = inputsJson.ifBlank { "{}" },
            content = cleanedContent,
            createdAt = existing?.createdAt ?: now,
            updatedAt = now
        )
        dao.upsert(entity)
        return entity.toDomain() ?: TeacherToolkitSavedItem(
            id = entity.id,
            module = module,
            title = entity.title,
            subtitle = entity.subtitle,
            inputsJson = entity.inputsJson,
            content = entity.content,
            createdAt = entity.createdAt,
            updatedAt = entity.updatedAt
        )
    }

    suspend fun deleteItem(id: String) {
        if (id.isNotBlank()) {
            dao.deleteById(id)
        }
    }

    private fun TeacherToolkitItemEntity.toDomain(): TeacherToolkitSavedItem? {
        val resolvedModule = TeacherToolkitModule.fromRouteKey(moduleId) ?: return null
        return TeacherToolkitSavedItem(
            id = id,
            module = resolvedModule,
            title = title,
            subtitle = subtitle,
            inputsJson = inputsJson,
            content = content,
            createdAt = createdAt,
            updatedAt = updatedAt
        )
    }
}
