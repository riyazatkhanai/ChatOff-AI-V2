package com.chatoff.ai.data.local.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface TeacherToolkitDao {

    @Query("SELECT * FROM teacher_toolkit_items ORDER BY updated_at DESC")
    fun observeAll(): Flow<List<TeacherToolkitItemEntity>>

    @Query("SELECT * FROM teacher_toolkit_items WHERE module_id = :moduleId ORDER BY updated_at DESC")
    fun observeByModule(moduleId: String): Flow<List<TeacherToolkitItemEntity>>

    @Query("SELECT * FROM teacher_toolkit_items WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): TeacherToolkitItemEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: TeacherToolkitItemEntity)

    @Query("DELETE FROM teacher_toolkit_items WHERE id = :id")
    suspend fun deleteById(id: String)
}
