package com.chatoff.ai

import com.chatoff.ai.ui.components.DetectedTextDirection
import com.chatoff.ai.ui.components.TextDirectionUtils
import org.junit.Assert.assertEquals
import org.junit.Test

class TextDirectionUtilsTest {

    @Test
    fun urduTextDetectsRtl() {
        assertEquals(
            DetectedTextDirection.RTL,
            TextDirectionUtils.detectDirection("ریاضی سیکھنے کا آسان طریقہ یہ ہے کہ ہر مرحلہ واضح طور پر حل کیا جائے۔")
        )
    }

    @Test
    fun arabicTextDetectsRtl() {
        assertEquals(
            DetectedTextDirection.RTL,
            TextDirectionUtils.detectDirection("مرحبا بك في تطبيق التعليم الذكي.")
        )
    }

    @Test
    fun englishTextDetectsLtr() {
        assertEquals(
            DetectedTextDirection.LTR,
            TextDirectionUtils.detectDirection("Solve 2x + 5 = 15 step by step.")
        )
    }

    @Test
    fun hindiDevanagariTextDetectsLtr() {
        assertEquals(
            DetectedTextDirection.LTR,
            TextDirectionUtils.detectDirection("नमस्ते, कृपया प्रकाश संश्लेषण को सरल भाषा में समझाइए।")
        )
    }

    @Test
    fun urduNumberedAndBulletListsDetectRtl() {
        assertEquals(
            DetectedTextDirection.RTL,
            TextDirectionUtils.detectDirection("1. پہلے دونوں طرف سے 5 منفی کریں۔")
        )
        assertEquals(
            DetectedTextDirection.RTL,
            TextDirectionUtils.detectDirection("• دوسرا قدم: دونوں طرف کو 2 سے تقسیم کریں۔")
        )
    }

    @Test
    fun mixedUrduWithMathAndEnglishDetectsRtl() {
        assertEquals(
            DetectedTextDirection.RTL,
            TextDirectionUtils.detectDirection("پہلے equation 2x + 5 = 15 کو آسان طریقے سے حل کریں۔")
        )
    }

    @Test
    fun mixedEnglishDominantWithUrduWordDetectsLtr() {
        assertEquals(
            DetectedTextDirection.LTR,
            TextDirectionUtils.detectDirection("The Urdu word for book is کتاب and it is written right to left.")
        )
    }

    @Test
    fun splitsMixedMultilineParagraphsIntoSeparateDirectionalGroups() {
        val lines = listOf(
            "Step 1: Solve the equation",
            "پہلے دونوں طرف سے 5 گھٹائیں۔",
            "دوسرا مرحلہ: x کی قیمت معلوم کریں۔",
            "Final Answer: x = 5"
        )
        val groups = TextDirectionUtils.splitLinesByDirection(lines)
        assertEquals(3, groups.size)
        assertEquals(DetectedTextDirection.LTR, groups[0].first)
        assertEquals(DetectedTextDirection.RTL, groups[1].first)
        assertEquals(DetectedTextDirection.LTR, groups[2].first)
    }
}
