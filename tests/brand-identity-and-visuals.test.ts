import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  ARE_YOU_GEMINI_RESPONSE,
  BRAND_IDENTITY_AND_INTRODUCTION_RULES,
  CHATOFF_BRAND,
  CHATOFF_ERROR_MESSAGES,
  OFFICIAL_ENGLISH_INTRODUCTION,
  WHO_CREATED_YOU_RESPONSE,
  mapChatoffError,
  sanitizeDeveloperErrorDetail,
  sanitizeStudentFacingError,
} from '../src/services/chatoffBranding.ts';
import {
  evaluateMathExpression,
  extractChartDataPairs,
  parseEducationalVisual,
  sanitizeVisualResponse,
} from '../src/services/educationalVisualEngine.ts';
import {
  INLINE_VISUAL_LEARNING_RULES,
  composeSystemInstruction,
} from '../src/services/promptCompositionEngine.ts';
import { parseMarkdownBlocks } from '../src/components/MarkdownContent.tsx';
import { parseMarkdownToStructuredDocument } from '../src/services/structuredDocument.ts';
import { APPROVED_CHAT_OPTIONS } from '../src/data/subjects.ts';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// ============================================================================
// 1. BRANDING AUDIT (Android + Web)
// ============================================================================

describe('Part 1: Complete CHATOFF AI Brand Identity Audit', () => {
  it('defines exact official CHATOFF AI product identity, tagline, and developer credit', () => {
    assert.equal(CHATOFF_BRAND.appName, 'CHATOFF AI');
    assert.equal(CHATOFF_BRAND.tagline, 'Your Personal AI Education Assistant.');
    assert.equal(CHATOFF_BRAND.developerName, 'Riyazat Khan Shaukat Khan');
    assert.equal(CHATOFF_BRAND.developerDesignation, 'Full Stack Developer');
    assert.equal(CHATOFF_BRAND.developerCredit, 'Developed by Riyazat Khan Shaukat Khan');
    assert.equal(CHATOFF_BRAND.statusOnlineDetail, 'CHATOFF AI Online');
    assert.equal(CHATOFF_BRAND.loadingThinking, 'CHATOFF AI is thinking...');
    assert.equal(CHATOFF_BRAND.loadingVisual, 'CHATOFF AI is creating your visual...');
  });

  it('removes forbidden provider wording from student-facing Web & Android UI files', () => {
    const studentFacingFiles = [
      'src/App.tsx',
      'src/components/HomeScreen.tsx',
      'src/components/ChatView.tsx',
      'src/components/SettingsView.tsx',
      'src/components/LiveVoiceModal.tsx',
      'src/components/DocumentPreviewModal.tsx',
      'src/components/EducationalVisualCard.tsx',
      'src/services/geminiClient.ts',
      'src/services/liveVoiceClient.ts',
      'index.html',
      'metadata.json',
      'android/app/src/main/res/values/strings.xml',
      'android/app/src/main/java/com/chatoff/ai/brand/ChatoffBranding.kt',
      'android/app/src/main/java/com/chatoff/ai/ui/screens/HomeScreen.kt',
      'android/app/src/main/java/com/chatoff/ai/ui/screens/ChatScreen.kt',
      'android/app/src/main/java/com/chatoff/ai/ui/screens/SettingsAndModelScreens.kt',
      'android/app/src/main/java/com/chatoff/ai/ui/components/LiveVoiceSheet.kt',
      'android/app/src/main/java/com/chatoff/ai/visuals/EducationalVisualCard.kt',
      'android/app/src/main/java/com/chatoff/ai/ui/viewmodel/ChatoffViewModel.kt',
      'android/app/src/main/java/com/chatoff/ai/ai/FirebaseAiLogicClient.kt',
      'android/app/src/main/java/com/chatoff/ai/ai/GeminiBackendClient.kt',
    ];

    const forbiddenPhrases = [
      'Gemini AI Online',
      'Google is busy',
      'No response from Gemini',
      'No response was received from Gemini',
      'Gemini API Error',
      'Gemini is thinking',
      'Powered by Gemini',
      'Gemini usage limit reached',
      'Unable to connect to Google Gemini',
      'Unable to complete the Gemini request',
    ];

    const violations: string[] = [];
    for (const rel of studentFacingFiles) {
      const content = readRepoFile(rel);
      for (const phrase of forbiddenPhrases) {
        if (content.includes(phrase)) {
          violations.push(`${rel}: contains forbidden phrase "${phrase}"`);
        }
      }
    }
    assert.deepEqual(violations, [], `Found forbidden provider wording:\n${violations.join('\n')}`);
  });

  it('keeps Android ChatoffBranding.kt and Settings disclosure synced with official credits', () => {
    const androidBrand = readRepoFile(
      'android/app/src/main/java/com/chatoff/ai/brand/ChatoffBranding.kt'
    );
    const androidSettings = readRepoFile(
      'android/app/src/main/java/com/chatoff/ai/ui/screens/SettingsAndModelScreens.kt'
    );
    const webSettings = readRepoFile('src/components/SettingsView.tsx');

    assert.ok(androidBrand.includes('const val APP_NAME = "CHATOFF AI"'));
    assert.ok(androidBrand.includes('const val TAGLINE = "Your Personal AI Education Assistant."'));
    assert.ok(androidBrand.includes('const val DEVELOPER_NAME = "Riyazat Khan Shaukat Khan"'));
    assert.ok(androidSettings.includes('ChatoffBranding.DEVELOPER_NAME'));
    assert.ok(androidSettings.includes('Google Gemini'));
    assert.ok(webSettings.includes('CHATOFF_BRAND.developerName'));
    assert.ok(webSettings.includes('Google Gemini'));
  });
});

// ============================================================================
// 2. OFFICIAL INTRODUCTION & AI RESPONSE IDENTITY CONSISTENCY
// ============================================================================

describe('Parts 2 & 3: Official CHATOFF AI Introduction & Prompt Identity Rules', () => {
  it('includes exact official English introduction and factual answers to identity questions', () => {
    assert.ok(OFFICIAL_ENGLISH_INTRODUCTION.includes('Hello! I am CHATOFF AI, your personal AI education assistant.'));
    assert.ok(OFFICIAL_ENGLISH_INTRODUCTION.includes('Riyazat Khan Shaukat Khan, a Full Stack Developer'));
    assert.ok(OFFICIAL_ENGLISH_INTRODUCTION.includes('powered with the help of Google Gemini technology'));
    assert.ok(OFFICIAL_ENGLISH_INTRODUCTION.includes('I am CHATOFF AI — your educational assistant'));

    assert.ok(ARE_YOU_GEMINI_RESPONSE.startsWith('No. I am CHATOFF AI'));
    assert.ok(ARE_YOU_GEMINI_RESPONSE.includes('Riyazat Khan Shaukat Khan'));
    assert.ok(ARE_YOU_GEMINI_RESPONSE.includes('Google Gemini technology'));

    assert.ok(WHO_CREATED_YOU_RESPONSE.includes('Riyazat Khan Shaukat Khan, a Full Stack Developer'));
  });

  it('layers identity rules across all 7 subjects with English, Hindi, Urdu, and Roman Urdu support without altering Subject.systemPrompt', () => {
    for (const subject of APPROVED_CHAT_OPTIONS) {
      const composed = composeSystemInstruction({ subjectId: subject.id });
      assert.ok(
        composed.startsWith(subject.systemPrompt),
        `Subject "${subject.id}" must preserve its exact systemPrompt at index 0`
      );
      assert.ok(composed.includes(BRAND_IDENTITY_AND_INTRODUCTION_RULES));
      assert.ok(composed.includes('Riyazat Khan Shaukat Khan'));
      assert.ok(composed.includes('Hindi'));
      assert.ok(composed.includes('Urdu'));
      assert.ok(composed.includes('Roman Urdu'));
      assert.ok(composed.includes('NEVER introduce yourself as Google Gemini'));
      assert.ok(composed.includes('NEVER mention internal model names'));
    }
  });
});

// ============================================================================
// 3. CENTRALIZED USER-FRIENDLY ERROR HANDLING (ALL 6 REQUIRED CASES)
// ============================================================================

describe('Part 1.3 & 7.3: Centralized CHATOFF AI Error Handling & Secret Redaction', () => {
  it('maps network failure cleanly', () => {
    const mapped = mapChatoffError({ rawMessage: 'Failed to fetch: ENOTFOUND generativelanguage.googleapis.com' });
    assert.equal(mapped.category, 'network_unavailable');
    assert.equal(mapped.userMessage, CHATOFF_ERROR_MESSAGES.network_unavailable);
    assert.ok(!/gemini|google|enotfound/i.test(mapped.userMessage));
  });

  it('maps temporary outage / service busy (503 / UNAVAILABLE) cleanly', () => {
    const busy = mapChatoffError({
      statusCode: 503,
      rawMessage: '503 UNAVAILABLE: Google Gemini backend overloaded',
    });
    assert.equal(busy.category, 'service_busy');
    assert.equal(busy.userMessage, CHATOFF_ERROR_MESSAGES.service_busy);
    assert.ok(!/gemini|google|503/i.test(busy.userMessage));

    const outage = mapChatoffError({
      statusCode: 503,
      rawMessage: '503 SERVICE_UNAVAILABLE',
    });
    assert.equal(outage.category, 'service_unavailable');
    assert.equal(outage.userMessage, CHATOFF_ERROR_MESSAGES.service_unavailable);
  });

  it('maps quota / rate limit (429 / RESOURCE_EXHAUSTED) cleanly', () => {
    const mapped = mapChatoffError({
      statusCode: 429,
      rawMessage: 'RESOURCE_EXHAUSTED: Gemini API quota exceeded for key AIzaSySecretKey1234567890abcdef',
    });
    assert.equal(mapped.category, 'quota_reached');
    assert.equal(mapped.userMessage, CHATOFF_ERROR_MESSAGES.quota_reached);
    assert.ok(!mapped.userMessage.includes('AIza'));
    assert.ok(!mapped.developerDetail.includes('AIzaSySecretKey1234567890abcdef'));
    assert.ok(mapped.developerDetail.includes('[REDACTED_API_KEY]'));
  });

  it('maps empty response cleanly', () => {
    const mapped = mapChatoffError({ explicitCategory: 'empty_response' });
    assert.equal(mapped.category, 'empty_response');
    assert.equal(mapped.userMessage, CHATOFF_ERROR_MESSAGES.empty_response);
    assert.ok(!/gemini/i.test(mapped.userMessage));
  });

  it('maps visual/image generation failure cleanly', () => {
    const mapped = mapChatoffError({ explicitCategory: 'visual_generation_failed' });
    assert.equal(mapped.category, 'visual_generation_failed');
    assert.equal(mapped.userMessage, CHATOFF_ERROR_MESSAGES.visual_generation_failed);
  });

  it('maps unknown internal/stack-trace errors without leaking keys, URLs, or provider strings', () => {
    const rawLeak = new Error(
      'TypeError: Cannot read properties of undefined at https://generativelanguage.googleapis.com/v1beta?key=AIzaSy123456789012345678901234567890'
    );
    const studentSafe = sanitizeStudentFacingError(rawLeak);
    assert.equal(studentSafe, CHATOFF_ERROR_MESSAGES.technical_issue);
    assert.ok(!studentSafe.includes('TypeError'));
    assert.ok(!studentSafe.includes('AIza'));
    assert.ok(!studentSafe.includes('googleapis'));

    const devRedacted = sanitizeDeveloperErrorDetail(rawLeak.message);
    assert.ok(!devRedacted.includes('AIzaSy123456789012345678901234567890'));
  });
});

// ============================================================================
// 4. GRAPH GENERATION, TOOL-CALL LEAKAGE ELIMINATION & VISUAL RENDERING
// ============================================================================

describe('Part 4 & 7.4: Inline Graph Generation & Tool-Call Leakage Elimination', () => {
  it('prompt rules explicitly forbid dalle.text2im, action_input, and fake placeholders', () => {
    assert.ok(INLINE_VISUAL_LEARNING_RULES.includes('dalle.text2im'));
    assert.ok(INLINE_VISUAL_LEARNING_RULES.includes('action_input'));
    assert.ok(INLINE_VISUAL_LEARNING_RULES.includes('The graph is generated above.'));
    assert.ok(INLINE_VISUAL_LEARNING_RULES.includes('```chatoff-visual'));
  });

  it('parses the exact test prompt bar graph (A=20, B=35, C=25, D=40, E=30) into a valid inline bar_chart block', () => {
    const aiResponse = [
      'Here is the bar graph representing your data:',
      '',
      '```chatoff-visual',
      JSON.stringify({
        visualType: 'bar_chart',
        title: 'Bar Graph of Categories A to E',
        description: 'Comparison of values for categories A through E.',
        data: {
          xLabel: 'Category',
          yLabel: 'Value',
          items: [
            { label: 'A', value: 20 },
            { label: 'B', value: 35 },
            { label: 'C', value: 25 },
            { label: 'D', value: 40 },
            { label: 'E', value: 30 },
          ],
        },
      }),
      '```',
      '',
      '- **Highest value:** D (40)',
      '- **Lowest value:** A (20)',
    ].join('\n');

    const blocks = parseMarkdownBlocks(aiResponse);
    const visualBlocks = blocks.filter((b) => b.type === 'visual');
    assert.equal(visualBlocks.length, 1, 'Expected exactly 1 inline visual block');
    const visual = visualBlocks[0];
    assert.equal(visual.type, 'visual');
    if (visual.type === 'visual') {
      assert.equal(visual.spec.payload.kind, 'bar_chart');
      if (visual.spec.payload.kind === 'bar_chart') {
        assert.deepEqual(visual.spec.payload.items, [
          { label: 'A', value: 20 },
          { label: 'B', value: 35 },
          { label: 'C', value: 25 },
          { label: 'D', value: 40 },
          { label: 'E', value: 30 },
        ]);
      }
    }
  });

  it('intercepts and recovers leaked dalle.text2im / action_input JSON and strips fake placeholder "The graph is generated above."', () => {
    // Exact failure screenshot pattern reported by the user!
    const brokenLeakResponse = [
      '{',
      '  "action": "dalle.text2im",',
      '  "action_input": "{\\"prompt\\": \\"Create a clean educational bar graph with clear axis labels, gridlines, and values: A = 20, B = 35, C = 25, D = 40, E = 30\\"}"',
      '}',
      '',
      'The graph is generated above.',
      '',
      'Key observations:',
      '- Category D has the highest value (40).',
      '- Category A has the lowest value (20).',
    ].join('\n');

    const sanitized = sanitizeVisualResponse(brokenLeakResponse, false);

    // Zero raw tool-call JSON or fake placeholder may survive!
    assert.ok(!sanitized.includes('dalle.text2im'), 'Must strip dalle.text2im');
    assert.ok(!sanitized.includes('action_input'), 'Must strip action_input');
    assert.ok(!sanitized.includes('The graph is generated above.'), 'Must strip fake placeholder');
    assert.ok(sanitized.includes('```chatoff-visual'), 'Must recover a real inline chatoff-visual block');

    // Parse through MarkdownContent block parser and verify actual inline chart data
    const blocks = parseMarkdownBlocks(brokenLeakResponse, true, false);
    const visualBlock = blocks.find((b) => b.type === 'visual');
    assert.ok(visualBlock, 'Markdown parser must yield a rendered visual block');
    if (visualBlock && visualBlock.type === 'visual' && visualBlock.spec.payload.kind === 'bar_chart') {
      assert.deepEqual(visualBlock.spec.payload.items, [
        { label: 'A', value: 20 },
        { label: 'B', value: 35 },
        { label: 'C', value: 25 },
        { label: 'D', value: 40 },
        { label: 'E', value: 30 },
      ]);
    } else {
      assert.fail('Recovered block must be a bar_chart with A=20..E=30');
    }

    // Export parser must also contain zero leaked tool JSON
    const exportedDoc = parseMarkdownToStructuredDocument({
      title: 'Bar Graph Notes',
      markdown: brokenLeakResponse,
    });
    const serializedExport = JSON.stringify(exportedDoc);
    assert.ok(!serializedExport.includes('dalle.text2im'));
    assert.ok(!serializedExport.includes('action_input'));
    assert.ok(serializedExport.includes('A = 20'));
    assert.ok(serializedExport.includes('D = 40'));
  });

  it('prevents partial tool-call JSON leakage during streaming and shows loading placeholder instead', () => {
    const partialStream = 'Sure! Here is your bar graph:\n\n{"action": "dalle.text2im", "action_input": "{\\"prompt\\": \\"Bar graph for A=20';
    const blocks = parseMarkdownBlocks(partialStream, true, true);
    const serialized = JSON.stringify(blocks);
    assert.ok(!serialized.includes('dalle.text2im'), 'Streaming must never render raw dalle.text2im');
    assert.ok(!serialized.includes('action_input'), 'Streaming must never render raw action_input');
    assert.ok(
      blocks.some((b) => b.type === 'visual-streaming'),
      'Streaming partial tool call must render a visual-streaming placeholder'
    );
  });

  it('shows honest CHATOFF AI fallback when a visual fails without fake success wording', () => {
    const unrecoverableFake = 'The graph is generated above.\n\nNo numbers were provided.';
    const sanitized = sanitizeVisualResponse(unrecoverableFake, false);
    assert.ok(!sanitized.includes('The graph is generated above.'));
    assert.ok(sanitized.includes(CHATOFF_ERROR_MESSAGES.visual_generation_failed));

    const brokenFence = '```chatoff-visual\n{not valid json}\n```';
    const blocks = parseMarkdownBlocks(brokenFence);
    assert.ok(blocks.some((b) => b.type === 'visual-invalid'));
  });

  it('supports all required visual types (bar, histogram, line, pie, function/quadratic, number line, geometry, science, flowchart)', () => {
    const specs = [
      {
        visualType: 'histogram',
        title: 'Marks Distribution',
        data: { items: [{ label: '0-20', value: 5 }, { label: '20-40', value: 12 }] },
      },
      {
        visualType: 'line_chart',
        title: 'Temperature Over Time',
        data: {
          xLabel: 'Day',
          yLabel: '°C',
          series: [{ name: 'Temp', points: [{ x: 1, y: 24, label: 'Mon' }, { x: 2, y: 28, label: 'Tue' }] }],
        },
      },
      {
        visualType: 'pie_chart',
        title: 'Composition of Air',
        data: { slices: [{ label: 'Nitrogen', value: 78 }, { label: 'Oxygen', value: 21 }, { label: 'Other', value: 1 }] },
      },
      {
        visualType: 'quadratic_graph',
        title: 'Graph of y = x^2 - 4',
        data: { functions: [{ expression: 'x^2 - 4', label: 'y = x² - 4' }], points: [{ x: 2, y: 0, label: '(2, 0)' }] },
      },
      {
        visualType: 'number_line',
        title: 'Integers from -5 to 5',
        data: { min: -5, max: 5, step: 1, markers: [{ value: -2, label: '-2', filled: true }] },
      },
      {
        visualType: 'right_triangle',
        title: 'Pythagorean Triangle',
        data: { sideA: 3, sideB: 4, sideC: 5, unit: 'cm' },
      },
      {
        visualType: 'plant_cell',
        title: 'Plant Cell Structure',
        description: 'Key organelles in a plant cell',
      },
      {
        visualType: 'flowchart',
        title: 'Water Cycle Steps',
        data: {
          nodes: [
            { id: '1', label: 'Evaporation', shape: 'start_end' },
            { id: '2', label: 'Condensation', shape: 'process' },
            { id: '3', label: 'Precipitation', shape: 'start_end' },
          ],
          edges: [{ from: '1', to: '2' }, { from: '2', to: '3' }],
        },
      },
    ];

    for (const s of specs) {
      const parsed = parseEducationalVisual(JSON.stringify(s));
      assert.equal(parsed.ok, true, `Visual type "${s.visualType}" must parse cleanly`);
    }

    // Verify safe pure-TS expression evaluator
    assert.equal(evaluateMathExpression('2x + 1', 3), 7);
    assert.equal(evaluateMathExpression('x^2 - 4', 3), 5);
    assert.deepEqual(extractChartDataPairs('A = 20, B = 35, C = 25, D = 40, E = 30'), [
      { label: 'A', value: 20 },
      { label: 'B', value: 35 },
      { label: 'C', value: 25 },
      { label: 'D', value: 40 },
      { label: 'E', value: 30 },
    ]);
  });
});
