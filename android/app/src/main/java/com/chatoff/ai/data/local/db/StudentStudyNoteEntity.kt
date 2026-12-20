package com.chatoff.ai.data.local.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "student_study_notes",
    indices = [
        Index(value = ["updated_at"]),
        Index(value = ["subject"])
    ]
)
data class StudentStudyNoteEntity(
    @PrimaryKey
    @ColumnInfo(name = "id")
    val id: String,
    @ColumnInfo(name = "title")
    val title: String,
    @ColumnInfo(name = "education_level")
    val educationLevel: String,
    @ColumnInfo(name = "education_board")
    val educationBoard: String,
    @ColumnInfo(name = "subject")
    val subject: String,
    @ColumnInfo(name = "topic")
    val topic: String,
    @ColumnInfo(name = "language")
    val language: String,
    @ColumnInfo(name = "content")
    val content: String,
    @ColumnInfo(name = "notes_section")
    val notesSection: String = "",
    @ColumnInfo(name = "exercises_section")
    val exercisesSection: String = "",
    @ColumnInfo(name = "solutions_section")
    val solutionsSection: String = "",
    @ColumnInfo(name = "model_id")
    val modelId: String = "",
    @ColumnInfo(name = "created_at")
    val createdAt: Long,
    @ColumnInfo(name = "updated_at")
    val updatedAt: Long
)
