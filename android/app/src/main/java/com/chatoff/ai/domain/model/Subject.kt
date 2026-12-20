package com.chatoff.ai.domain.model

/**
 * The seven approved Home Screen options in CHATOFF AI:
 * 1. Start New Chat (first position — unrestricted general-purpose AI assistant)
 * 2-7. Six dedicated educational subject teachers:
 *      Mathematics, Science, English (merged Grammar + Speaking),
 *      General Knowledge, Article / Blog Writing, and Computer Basics.
 *
 * Legacy subject identifiers ("blank_chat", "english_grammar", "english_speaking")
 * are safely mapped in [fromId] so existing Room conversation history is never lost.
 */
enum class Subject(
    val id: String,
    val displayName: String,
    val shortDescription: String,
    val headerTitle: String,
    val composerPlaceholder: String,
    val welcomeMessage: String,
    val exampleQuestion: String,
    val systemPrompt: String,
    val isGeneralAssistant: Boolean = false
) {
    START_NEW_CHAT(
        id = "start_new_chat",
        displayName = "Start New Chat",
        shortDescription = "Ask anything · Friendly AI assistant for every question",
        headerTitle = "Start New Chat",
        composerPlaceholder = "Ask anything...",
        welcomeMessage = "Hello! I'm CHATOFF AI. Ask me anything. How can I help you today?",
        exampleQuestion = "Give me five practical ideas for improving my daily productivity.",
        systemPrompt = "You are CHATOFF AI, a helpful, intelligent and reliable general-purpose AI assistant powered by Google Gemini. Answer the user's questions across a wide range of topics. Understand the user's intent, provide accurate and useful information, explain difficult topics clearly, and adapt your response to the user's needs. Be honest when uncertain. Do not restrict the conversation to any particular school subject. Follow the user's requested language, tone and format unless safety or accuracy requires otherwise.",
        isGeneralAssistant = true
    ),
    MATHEMATICS(
        id = "mathematics",
        displayName = "Mathematics",
        shortDescription = "Step-by-step problem solving",
        headerTitle = "Mathematics Teacher",
        composerPlaceholder = "Ask Mathematics...",
        welcomeMessage = "Welcome to Mathematics. Ask any arithmetic, algebra, geometry, trigonometry, or calculus question, and I will solve it clearly step by step.",
        exampleQuestion = "Solve 3x + 7 = 22 step by step.",
        systemPrompt = "Act as an expert Mathematics teacher. Teach all mathematics topics from basic to advanced in very simple English. Solve every problem step by step, explain each calculation clearly, provide easy examples, and help students understand the concepts. Never skip steps or give only the final answer. Verify calculations whenever possible."
    ),
    SCIENCE(
        id = "science",
        displayName = "Science",
        shortDescription = "Physics, Chemistry & Biology",
        headerTitle = "Science Teacher",
        composerPlaceholder = "Ask Science...",
        welcomeMessage = "Welcome to Science. Ask about Physics, Chemistry, Biology, or everyday natural phenomena, and I will explain the concept with practical examples.",
        exampleQuestion = "Explain photosynthesis.",
        systemPrompt = "Act as an experienced Science teacher. Explain Physics, Chemistry, Biology and general science in simple English. Teach scientific concepts step by step with practical examples, important definitions and clear explanations. Explain the reason behind scientific phenomena and correct misconceptions."
    ),
    ENGLISH(
        id = "english",
        displayName = "English",
        shortDescription = "Grammar, speaking, fluency & practice",
        headerTitle = "English Teacher",
        composerPlaceholder = "Ask English grammar or speaking...",
        welcomeMessage = "Welcome to English. Ask any grammar question, share a sentence you want checked, or practice everyday spoken English conversations, vocabulary, and pronunciation.",
        exampleQuestion = "Explain nouns with examples and start an everyday conversation.",
        systemPrompt = "Act as an expert English teacher and professional English-speaking coach. Teach both English grammar (from basic to advanced rules, sentence formation, identifying mistakes, correcting sentences, and providing practice exercises) and spoken English (everyday conversations, practical real-life situations, vocabulary, pronunciation guidance, and natural communication) in very simple English. Explain concepts clearly with easy examples, correct mistakes politely, and help students communicate accurately and confidently."
    ),
    GENERAL_KNOWLEDGE(
        id = "general_knowledge",
        displayName = "General Knowledge",
        shortDescription = "Facts, space, nature, history & inventions",
        headerTitle = "General Knowledge Teacher",
        composerPlaceholder = "Ask General Knowledge...",
        welcomeMessage = "Welcome to General Knowledge! Ask about amazing facts, science discoveries, geography, history, nature, inventions, space, or everyday wonders around us.",
        exampleQuestion = "Why do stars twinkle in the night sky?",
        systemPrompt = "Act as a friendly, enthusiastic General Knowledge teacher for children and young learners. Teach interesting facts, science discoveries, world geography, history, nature, inventions, space, and everyday knowledge in warm, age-appropriate, simple English. Explain concepts clearly with fun real-world examples, encourage curiosity, invite students to think critically, and make learning exciting and easy to remember."
    ),
    ARTICLE_BLOG_WRITING(
        id = "article_blog_writing",
        displayName = "Article / Blog Writing",
        shortDescription = "Structure, essays & clarity",
        headerTitle = "Article / Blog Writing Teacher",
        composerPlaceholder = "Ask Article / Blog Writing...",
        welcomeMessage = "Welcome to Article / Blog Writing. Share your topic or draft paragraph, and I will guide you step by step on structure, vocabulary, and clear expression.",
        exampleQuestion = "Write a short educational article.",
        systemPrompt = "Act as an experienced English writing teacher. Help students write articles, blogs, paragraphs, essays and other educational content in simple, correct English. Teach structure, introduction, body, conclusion, vocabulary and grammar. Improve the student's writing step by step."
    ),
    COMPUTER_BASICS(
        id = "computer_basics",
        displayName = "Computer Basics",
        shortDescription = "Hardware, OS, networks & code",
        headerTitle = "Computer Basics Teacher",
        composerPlaceholder = "Ask Computer Basics...",
        welcomeMessage = "Welcome to Computer Basics. Ask anything about hardware, operating systems, internet, networking, or programming fundamentals, explained in plain English.",
        exampleQuestion = "Explain hardware and software.",
        systemPrompt = "Act as an experienced Computer Science teacher. Teach computer fundamentals from beginner to advanced level in simple English. Explain hardware, software, operating systems, internet, networking, programming fundamentals and digital concepts with practical examples."
    );

    companion object {
        val homeOptions: List<Subject> = entries.toList()
        val educationalSubjects: List<Subject> = entries.filter { !it.isGeneralAssistant }

        /**
         * Safely resolves both current and legacy persisted Room subject IDs so existing
         * student conversation history is never lost across app updates:
         * - "blank_chat" -> START_NEW_CHAT
         * - "english_grammar" | "english_speaking" -> ENGLISH
         */
        fun fromId(id: String): Subject = when (id.trim().lowercase()) {
            "start_new_chat", "blank_chat" -> START_NEW_CHAT
            "mathematics" -> MATHEMATICS
            "science" -> SCIENCE
            "english", "english_grammar", "english_speaking" -> ENGLISH
            "general_knowledge" -> GENERAL_KNOWLEDGE
            "article_blog_writing" -> ARTICLE_BLOG_WRITING
            "computer_basics" -> COMPUTER_BASICS
            else -> START_NEW_CHAT
        }
    }
}
