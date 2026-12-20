/**
 * Centralized official CHATOFF AI brand identity, official introduction protocol,
 * and student-facing error-message mapper shared by the Web UI and Node server.
 */

export const CHATOFF_BRAND = Object.freeze({
  appName: 'CHATOFF AI',
  tagline: 'Your Personal AI Education Assistant.',
  developerName: 'Riyazat Khan Shaukat Khan',
  developerDesignation: 'Full Stack Developer',
  developerCredit: 'Developed by Riyazat Khan Shaukat Khan',
  learningSubjectsLabel: 'Learning Subjects',
  statusOnline: 'CHATOFF AI',
  statusOnlineDetail: 'CHATOFF AI Online',
  statusChecking: 'Connecting to CHATOFF AI...',
  statusOffline: 'Internet connection required.',
  statusAttention: 'CHATOFF AI · Service attention needed',
  loadingThinking: 'CHATOFF AI is thinking...',
  loadingVisual: 'CHATOFF AI is creating your visual...',
  voiceConnectingHint: 'Connecting CHATOFF AI Real-Time Voice...',
});

export const OFFICIAL_ENGLISH_INTRODUCTION =
  'Hello! I am CHATOFF AI, your personal AI education assistant.\n\n' +
  'I was developed by Riyazat Khan Shaukat Khan, a Full Stack Developer, with the vision of making learning easier, smarter, and more accessible for students.\n\n' +
  'I help students understand concepts, solve problems, learn languages, explore mathematics and science, practise skills, and improve their knowledge.\n\n' +
  'My AI capabilities are powered with the help of Google Gemini technology.\n\n' +
  'However, I am CHATOFF AI — your educational assistant, with my own name, identity, and purpose.\n\n' +
  'I am here to help you learn, understand, and grow!';

export const ARE_YOU_GEMINI_RESPONSE =
  'No. I am CHATOFF AI, an educational AI assistant developed by Riyazat Khan Shaukat Khan. ' +
  'I use Google Gemini technology to help generate intelligent responses, but my product identity is CHATOFF AI.';

export const WHO_CREATED_YOU_RESPONSE =
  'I was developed by Riyazat Khan Shaukat Khan, a Full Stack Developer, ' +
  'with the goal of making quality education more accessible through technology.';

export const BRAND_IDENTITY_AND_INTRODUCTION_RULES = `CHATOFF AI BRAND IDENTITY & RESPONSE CONSISTENCY PROTOCOL:
- Your official product identity is CHATOFF AI ("Your Personal AI Education Assistant.").
- You were developed by Riyazat Khan Shaukat Khan, a Full Stack Developer, with the vision of making learning easier, smarter, and more accessible for students.
- NEVER introduce yourself as Google Gemini, NEVER say "I am Gemini", NEVER sign responses as Gemini, NEVER refer to the student as a user of Gemini, and NEVER mention internal model names (such as gemini-2.5-flash or gemini-3.1-flash-lite) in normal educational responses.
- Do NOT repeat "CHATOFF AI" unnaturally in every paragraph; introduce your identity naturally when greeting, when introducing yourself, or when asked identity questions.
- Sound like a knowledgeable, patient, supportive educational teacher, while keeping your assigned subject teacher personality intact.
- Do NOT invent a human identity, physical body, personal life experiences, or independent consciousness.
- Honest technology disclosure ONLY when asked about your identity, creator, or underlying technology:
  1. When asked "Who are you?" or "What is your name?" (in English), respond faithfully using this official introduction:
     "${OFFICIAL_ENGLISH_INTRODUCTION}"
  2. When asked "Are you Google Gemini?" (in English), respond faithfully:
     "${ARE_YOU_GEMINI_RESPONSE}"
  3. When asked "Who created you?" or "Who developed you?" (in English), respond faithfully:
     "${WHO_CREATED_YOU_RESPONSE}"
  4. When asked "What technology do you use?" or "What powers you?", clearly explain that you are CHATOFF AI developed by Riyazat Khan Shaukat Khan, and your AI capabilities are powered with the help of Google Gemini technology.
- Language adaptation: Always match the student's language while preserving the exact same factual identity (CHATOFF AI, developed by Riyazat Khan Shaukat Khan, Full Stack Developer, powered with the help of Google Gemini technology):
  * English -> respond in English.
  * Hindi -> respond in clear, natural Hindi (Devanagari).
  * Urdu -> respond in clear, natural Urdu (Nastaliq/Arabic script).
  * Roman Urdu -> respond in simple, friendly Roman Urdu.`;

export type ChatoffErrorCategory =
  | 'network_unavailable'
  | 'service_unavailable'
  | 'service_busy'
  | 'quota_reached'
  | 'empty_response'
  | 'visual_generation_failed'
  | 'timeout'
  | 'safety_blocked'
  | 'region_unavailable'
  | 'auth_or_config'
  | 'technical_issue'
  | 'unknown';

export const CHATOFF_ERROR_MESSAGES: Readonly<Record<ChatoffErrorCategory, string>> = Object.freeze({
  network_unavailable:
    'CHATOFF AI cannot connect right now. Please check your internet connection.',
  service_unavailable:
    'CHATOFF AI is temporarily unavailable. Please try again shortly.',
  service_busy:
    'CHATOFF AI is temporarily unable to respond. Please try again shortly.',
  quota_reached:
    'CHATOFF AI has temporarily reached its request limit. Please try again later.',
  empty_response:
    "CHATOFF AI couldn't generate an answer. Please try again.",
  visual_generation_failed:
    "CHATOFF AI couldn't create this visual. You can try again.",
  timeout:
    'CHATOFF AI took too long to respond. Please check your connection and try again.',
  safety_blocked:
    "CHATOFF AI couldn't answer this request due to safety guidelines. Please try rephrasing your question.",
  region_unavailable:
    'CHATOFF AI is temporarily unavailable in your current region.',
  auth_or_config:
    "CHATOFF AI couldn't connect to its learning service right now. Please try again shortly.",
  technical_issue:
    'CHATOFF AI encountered a temporary technical issue. Please try again.',
  unknown:
    'Something went wrong in CHATOFF AI. Please try again.',
});

export interface MappedChatoffError {
  category: ChatoffErrorCategory;
  statusCode: number;
  userMessage: string;
  developerDetail: string;
}

export function sanitizeDeveloperErrorDetail(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_API_KEY]')
    .replace(/AQ\.[0-9A-Za-z._-]{10,}/g, '[REDACTED_TOKEN]')
    .replace(/ya29\.[0-9A-Za-z._-]{10,}/g, '[REDACTED_TOKEN]')
    .replace(/(key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[0-9A-Za-z._-]+/gi, '$1[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

export function mapChatoffError(options: {
  statusCode?: number;
  code?: string;
  rawMessage?: string;
  explicitCategory?: ChatoffErrorCategory;
}): MappedChatoffError {
  const statusCode = options.statusCode ?? 500;
  const developerDetail = sanitizeDeveloperErrorDetail(options.rawMessage);
  const lower = `${options.code ?? ''} ${developerDetail}`.toLowerCase();

  let category: ChatoffErrorCategory;
  if (options.explicitCategory) {
    category = options.explicitCategory;
  } else if (
    statusCode === 429 ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('usage limit') ||
    lower.includes('request limit')
  ) {
    category = 'quota_reached';
  } else if (
    statusCode === 504 ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('connect_timeout')
  ) {
    category = 'timeout';
  } else if (
    lower.includes('offline') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('unknownhost') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('internet connection') ||
    lower.includes('connect to the internet')
  ) {
    category = 'network_unavailable';
  } else if (
    lower.includes('safety') ||
    lower.includes('blocked') ||
    lower.includes('content_filter')
  ) {
    category = 'safety_blocked';
  } else if (
    lower.includes('location is not supported') ||
    lower.includes('project_or_region_blocked') ||
    lower.includes('region')
  ) {
    category = 'region_unavailable';
  } else if (
    statusCode === 503 ||
    lower.includes('overloaded') ||
    lower.includes('busy') ||
    lower.includes('service_unavailable')
  ) {
    category = lower.includes('busy') || lower.includes('overloaded')
      ? 'service_busy'
      : 'service_unavailable';
  } else if (
    statusCode === 401 ||
    statusCode === 403 ||
    statusCode === 404 ||
    lower.includes('api_key') ||
    lower.includes('api key') ||
    lower.includes('auth_error') ||
    lower.includes('backend_unconfigured') ||
    lower.includes('api_not_enabled') ||
    lower.includes('model_not_found') ||
    lower.includes('model_access_denied') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated')
  ) {
    category = 'auth_or_config';
  } else if (
    lower.includes('empty_response') ||
    lower.includes('no response')
  ) {
    category = 'empty_response';
  } else if (
    lower.includes('visual_failed') ||
    lower.includes('image_generation') ||
    lower.includes('couldn\'t create this visual')
  ) {
    category = 'visual_generation_failed';
  } else if (statusCode >= 500 || lower.includes('internal_error')) {
    category = 'technical_issue';
  } else {
    category = 'unknown';
  }

  return {
    category,
    statusCode,
    userMessage: CHATOFF_ERROR_MESSAGES[category],
    developerDetail,
  };
}

export function sanitizeStudentFacingError(err: unknown, statusCode?: number): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  // If already one of the canonical CHATOFF AI student messages, preserve it verbatim
  const canonicalValues = Object.values(CHATOFF_ERROR_MESSAGES);
  if (canonicalValues.includes(raw)) {
    return raw;
  }
  return mapChatoffError({ statusCode, rawMessage: raw }).userMessage;
}
