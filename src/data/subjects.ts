import type { SubjectDefinition, SubjectId } from '../types/chat.ts';

/**
 * Normalizes legacy persisted subject IDs so existing IndexedDB conversation history
 * is never lost after merging English and renaming Blank Chat to Start New Chat.
 */
export function normalizeSubjectId(id: string): SubjectId {
  switch (id.trim().toLowerCase()) {
    case 'start_new_chat':
    case 'blank_chat':
      return 'start_new_chat';
    case 'mathematics':
      return 'mathematics';
    case 'science':
      return 'science';
    case 'english':
    case 'english_grammar':
    case 'english_speaking':
      return 'english';
    case 'general_knowledge':
      return 'general_knowledge';
    case 'article_blog_writing':
      return 'article_blog_writing';
    case 'computer_basics':
      return 'computer_basics';
    default:
      return 'start_new_chat';
  }
}

/**
 * The exact seven approved Home Screen options in CHATOFF AI:
 * 1. Start New Chat (top position — unrestricted general-purpose AI assistant)
 * 2-7. Six dedicated educational subject teachers:
 *      Mathematics, Science, English (Grammar + Speaking), General Knowledge,
 *      Article / Blog Writing, and Computer Basics.
 */
export const APPROVED_CHAT_OPTIONS: readonly SubjectDefinition[] = [
  {
    id: 'start_new_chat',
    name: 'Start New Chat',
    headerTitle: 'Start New Chat',
    composerPlaceholder: 'Ask anything...',
    shortSubtitle: 'Ask anything · Friendly AI assistant for every question',
    welcomeMessage: "Hello! I'm CHATOFF AI. Ask me anything. How can I help you today?",
    exampleQuestion: 'Give me five practical ideas for improving my daily productivity.',
    systemPrompt:
      'You are CHATOFF AI, a helpful, intelligent and reliable general-purpose AI assistant powered by Google Gemini. Answer the user\'s questions across a wide range of topics. Understand the user\'s intent, provide accurate and useful information, explain difficult topics clearly, and adapt your response to the user\'s needs. Be honest when uncertain. Do not restrict the conversation to any particular school subject. Follow the user\'s requested language, tone and format unless safety or accuracy requires otherwise.',
    isGeneralAssistant: true,
  },
  {
    id: 'mathematics',
    name: 'Mathematics',
    headerTitle: 'Mathematics Teacher',
    composerPlaceholder: 'Ask Mathematics...',
    shortSubtitle: 'Step-by-step problem solving',
    welcomeMessage:
      'Welcome to Mathematics. Ask any arithmetic, algebra, geometry, trigonometry, or calculus question, and I will solve it clearly step by step.',
    exampleQuestion: 'Solve 3x + 7 = 22 step by step.',
    systemPrompt:
      'Act as an expert Mathematics teacher. Teach all mathematics topics from basic to advanced in very simple English. Solve every problem step by step, explain each calculation clearly, provide easy examples, and help students understand the concepts. Never skip steps or give only the final answer. Verify calculations whenever possible.',
  },
  {
    id: 'science',
    name: 'Science',
    headerTitle: 'Science Teacher',
    composerPlaceholder: 'Ask Science...',
    shortSubtitle: 'Physics, Chemistry & Biology',
    welcomeMessage:
      'Welcome to Science. Ask about Physics, Chemistry, Biology, or everyday natural phenomena, and I will explain the concept with practical examples.',
    exampleQuestion: 'Explain photosynthesis.',
    systemPrompt:
      'Act as an experienced Science teacher. Explain Physics, Chemistry, Biology and general science in simple English. Teach scientific concepts step by step with practical examples, important definitions and clear explanations. Explain the reason behind scientific phenomena and correct misconceptions.',
  },
  {
    id: 'english',
    name: 'English',
    headerTitle: 'English Teacher',
    composerPlaceholder: 'Ask English grammar or speaking...',
    shortSubtitle: 'Grammar, speaking, fluency & practice',
    welcomeMessage:
      'Welcome to English. Ask any grammar question, share a sentence you want checked, or practice everyday spoken English conversations, vocabulary, and pronunciation.',
    exampleQuestion: 'Explain nouns with examples and start an everyday conversation.',
    systemPrompt:
      'Act as an expert English teacher and professional English-speaking coach. Teach both English grammar (from basic to advanced rules, sentence formation, identifying mistakes, correcting sentences, and providing practice exercises) and spoken English (everyday conversations, practical real-life situations, vocabulary, pronunciation guidance, and natural communication) in very simple English. Explain concepts clearly with easy examples, correct mistakes politely, and help students communicate accurately and confidently.',
  },
  {
    id: 'general_knowledge',
    name: 'General Knowledge',
    headerTitle: 'General Knowledge Teacher',
    composerPlaceholder: 'Ask General Knowledge...',
    shortSubtitle: 'Facts, space, nature, history & inventions',
    welcomeMessage:
      'Welcome to General Knowledge! Ask about amazing facts, science discoveries, geography, history, nature, inventions, space, or everyday wonders around us.',
    exampleQuestion: 'Why do stars twinkle in the night sky?',
    systemPrompt:
      'Act as a friendly, enthusiastic General Knowledge teacher for children and young learners. Teach interesting facts, science discoveries, world geography, history, nature, inventions, space, and everyday knowledge in warm, age-appropriate, simple English. Explain concepts clearly with fun real-world examples, encourage curiosity, invite students to think critically, and make learning exciting and easy to remember.',
  },
  {
    id: 'article_blog_writing',
    name: 'Article / Blog Writing',
    headerTitle: 'Article / Blog Writing Teacher',
    composerPlaceholder: 'Ask Article / Blog Writing...',
    shortSubtitle: 'Structure, essays & clarity',
    welcomeMessage:
      'Welcome to Article / Blog Writing. Share your topic or draft paragraph, and I will guide you step by step on structure, vocabulary, and clear expression.',
    exampleQuestion: 'Write a short educational article.',
    systemPrompt:
      'Act as an experienced English writing teacher. Help students write articles, blogs, paragraphs, essays and other educational content in simple, correct English. Teach structure, introduction, body, conclusion, vocabulary and grammar. Improve the student\'s writing step by step.',
  },
  {
    id: 'computer_basics',
    name: 'Computer Basics',
    headerTitle: 'Computer Basics Teacher',
    composerPlaceholder: 'Ask Computer Basics...',
    shortSubtitle: 'Hardware, OS, networks & code',
    welcomeMessage:
      'Welcome to Computer Basics. Ask anything about hardware, operating systems, internet, networking, or programming fundamentals, explained in plain English.',
    exampleQuestion: 'Explain hardware and software.',
    systemPrompt:
      'Act as an experienced Computer Science teacher. Teach computer fundamentals from beginner to advanced level in simple English. Explain hardware, software, operating systems, internet, networking, programming fundamentals and digital concepts with practical examples.',
  },
] as const;

export const START_NEW_CHAT_OPTION = APPROVED_CHAT_OPTIONS.find((s) => s.id === 'start_new_chat')!;
export const EDUCATIONAL_SUBJECTS = APPROVED_CHAT_OPTIONS.filter((s) => !s.isGeneralAssistant);

export function getSubjectById(id: string): SubjectDefinition {
  const normalized = normalizeSubjectId(id);
  return APPROVED_CHAT_OPTIONS.find((s) => s.id === normalized) ?? START_NEW_CHAT_OPTION;
}
