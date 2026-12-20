import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MarkdownContent,
  parseMarkdownBlocks,
  sanitizeHrefUrl,
} from '../src/components/MarkdownContent';
import { tokenizeCode, formatCodeLanguageLabel } from '../src/services/codeHighlighter';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log('\nCHATOFF AI — Phase 10 Educational Formatting Test Suite\n');

test('1. Semantic typography hierarchy renders H1–H4 with distinct classes and responsive CSS scale', () => {
  const md = [
    '# Photosynthesis in Green Plants',
    '',
    '## How Light Energy Works ##',
    '',
    '### Role of Chlorophyll',
    '',
    '#### Chloroplast Structure',
    '',
    '##### Deep Heading Clamped Safely',
    '',
    'Green plants convert sunlight into chemical energy.',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('<h1 ') && html.includes('edu-h1'), 'Must render semantic <h1> with .edu-h1');
  assert.ok(html.includes('<h2 ') && html.includes('edu-h2'), 'Must render semantic <h2> with .edu-h2');
  assert.ok(html.includes('<h3 ') && html.includes('edu-h3'), 'Must render semantic <h3> with .edu-h3');
  assert.ok(html.includes('<h4 ') && html.includes('edu-h4'), 'Must render semantic <h4> with .edu-h4');
  assert.ok(!html.includes('## How Light'), 'Raw ## must not appear');
  assert.ok(!html.includes('#### Chloroplast'), 'Raw #### must not appear');
  assert.ok(!html.includes('##### Deep'), 'Raw ##### must not appear');
  assert.ok(!html.includes('Works ##'), 'Trailing closing ## hashes must be stripped');

  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
  assert.ok(css.includes('.edu-h1') && css.includes('1.75rem'), 'Desktop H1 ~28px must exist in index.css');
  assert.ok(css.includes('.edu-h2') && css.includes('1.375rem'), 'Desktop H2 ~22px must exist in index.css');
  assert.ok(css.includes('.edu-h3') && css.includes('1.1875rem'), 'Desktop H3 ~19px must exist in index.css');
  assert.ok(css.includes('.edu-h4') && css.includes('1.0625rem'), 'Desktop H4 ~17px must exist in index.css');
  assert.ok(css.includes('.edu-prose') && css.includes('--chat-text-scale'), 'Typography must scale with --chat-text-scale');
});

test('2. Removes raw Markdown markers while preserving snake_case identifiers and literal code', () => {
  const md = [
    'Use **bold**, __double underscore__, *italic*, _single italic_, ***both***, ~~old value~~, and escaped \\*stars\\*.',
    '',
    'Variable `student_roll_number` and plain snake_case_value remain intact.',
    '',
    '---',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('<strong') && html.includes('bold</strong>'));
  assert.ok(html.includes('double underscore</strong>'));
  assert.ok(html.includes('<em') && html.includes('italic</em>'));
  assert.ok(html.includes('single italic</em>'));
  assert.ok(html.includes('<del') && html.includes('old value</del>'));
  assert.ok(html.includes('*stars*'), 'Escaped punctuation should render cleanly without backslash');
  assert.ok(html.includes('snake_case_value'), 'snake_case_value must not be turned into italics');
  assert.ok(html.includes('<hr'), 'Horizontal rule --- must render semantic <hr>');
  assert.ok(!html.includes('**bold**') && !html.includes('__double') && !html.includes('~~old'));
});

test('3. Intelligent list formatting uses semantic <ul>/<ol>, supports nesting, and avoids 1-item bullet lists', () => {
  const md = [
    '- Only one lonely bullet should become a normal paragraph.',
    '',
    '- Sunlight',
    '- Water',
    '  - Absorbed through roots',
    '- Carbon dioxide',
    '',
    '1. First observe the equation',
    '2. Isolate the variable',
    '3. Verify the solution',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'paragraph', 'Single-item bullet list must normalize to a normal paragraph');
  assert.equal(blocks[1].type, 'list', 'Multi-item bullets must render as a semantic list');
  assert.equal(blocks[1].type === 'list' && blocks[1].ordered, false);
  assert.equal(blocks[1].type === 'list' && blocks[1].items[1].subItems?.length, 1);
  assert.equal(blocks[2].type, 'list', 'Numbered sequence must render as an ordered list');
  assert.equal(blocks[2].type === 'list' && blocks[2].ordered, true);

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('<ul ') && html.includes('<ol ') && html.includes('<li '));
});

test('4. Definitions render cleanly with distinguishable term and explanation', () => {
  const md = [
    '**Photosynthesis**',
    'Photosynthesis is the process by which green plants prepare their own food using sunlight, water, and carbon dioxide.',
    '',
    '**Definition — Prime Number:** A whole number greater than $1$ that has only two factors: $1$ and itself.',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.filter((b) => b.type === 'definition').length, 2);

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.equal((html.match(/data-edu-block="definition"/g) || []).length, 2);
  assert.ok(html.includes('Photosynthesis'));
  assert.ok(html.includes('Prime Number'));
  assert.ok(html.includes('data-mathjax-rendered="true"'), 'MathJax inside definition must render');
});

test('5. Worked Examples group problem, solution (with MathJax), and answer cleanly', () => {
  const md = [
    '**Example**',
    'Find the value of \\(12 \\times 8\\).',
    '',
    '**Solution**',
    '\\[',
    '12 \\times 8 = (10 \\times 8) + (2 \\times 8) = 80 + 16 = 96',
    '\\]',
    '',
    '**Answer:** 96',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'example');
  if (blocks[0].type === 'example') {
    assert.equal(blocks[0].sections.length, 3);
    assert.deepEqual(
      blocks[0].sections.map((s) => s.kind),
      ['problem', 'solution', 'answer']
    );
  }

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('data-edu-block="example"'));
  assert.ok(html.includes('Solution'));
  assert.ok(html.includes('Answer:'));
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 2);
});

test('6. Step-by-step explanations group sequential steps with clear step labels', () => {
  const md = [
    '**Step 1: Find a common denominator**',
    'Convert \\(\\frac{1}{2}\\) to \\(\\frac{2}{4}\\).',
    '',
    '**Step 2: Add the numerators**',
    '\\[',
    '\\frac{3}{4} + \\frac{2}{4} = \\frac{5}{4}',
    '\\]',
    '',
    '**Step 3: Write the final answer**',
    'The sum is \\(\\frac{5}{4}\\).',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'steps');
  if (blocks[0].type === 'steps') {
    assert.equal(blocks[0].items.length, 3);
  }

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('data-edu-block="steps"'));
  assert.ok(html.includes('Find a common denominator'));
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 4);
});

test('7. Semantic callouts distinguish important notes, tips, warnings, and summaries', () => {
  const md = [
    '**Important:** Always check the units before multiplying.',
    '',
    '**Learning Tip:** Break large multiplications into tens and ones.',
    '',
    '**Common Mistake:** Do not add denominators when adding fractions.',
    '',
    '**Summary:**',
    '- Find the LCM of denominators',
    '- Add the numerators only',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 4);
  assert.deepEqual(
    blocks.map((b) => (b.type === 'callout' ? b.variant : b.type)),
    ['important', 'tip', 'warning', 'summary']
  );

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('data-edu-block="callout-important"'));
  assert.ok(html.includes('data-edu-block="callout-tip"'));
  assert.ok(html.includes('data-edu-block="callout-warning"'));
  assert.ok(html.includes('data-edu-block="callout-summary"'));
  assert.ok(html.includes('<ul '), 'Summary revision list must render cleanly inside summary block');
});

test('8. Syntax-highlighted code blocks preserve exact source, show Copy button, and keep LaTeX literal', () => {
  const pyCode = '# Area of a rectangle\ndef area(w, h):\n    return w * h + 42  # offset';
  const tokens = tokenizeCode(pyCode, 'python');
  assert.equal(tokens.map((t) => t.value).join(''), pyCode, 'Tokenizer must reproduce source verbatim');
  assert.ok(tokens.some((t) => t.kind === 'keyword' && t.value === 'def'));
  assert.ok(tokens.some((t) => t.kind === 'comment'));
  assert.ok(tokens.some((t) => t.kind === 'number' && t.value === '42'));
  assert.equal(formatCodeLanguageLabel('py'), 'Python');

  const md = [
    '```python',
    pyCode,
    '```',
    '',
    '```latex',
    '\\frac{a}{b} + \\mathbb{R}^n',
    '```',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.equal((html.match(/data-edu-block="code"/g) || []).length, 2);
  assert.ok(html.includes('Python') && html.includes('LaTeX'));
  assert.ok(html.includes('aria-label="Copy code"'));
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 0, 'Code blocks must never invoke MathJax');
  assert.ok(html.includes('\\frac{a}{b}'), 'LaTeX code block must remain literal');
});

test('9. Safe Markdown links allow https/http/mailto and neutralize javascript:/data: schemes', () => {
  assert.equal(sanitizeHrefUrl('https://khanacademy.org/math'), 'https://khanacademy.org/math');
  assert.equal(sanitizeHrefUrl('mailto:teacher@school.edu'), 'mailto:teacher@school.edu');
  assert.equal(sanitizeHrefUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHrefUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeHrefUrl('vbscript:msgbox(1)'), null);

  const md =
    'Read [Khan Academy](https://khanacademy.org/math) and ignore [bad link](javascript:alert(1)).';
  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('href="https://khanacademy.org/math"'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
  assert.ok(!html.includes('javascript:alert'));
  assert.ok(html.includes('bad link'), 'Unsafe link label should degrade safely to plain text');
});

test('10. Tables preserve alignments, tabular-nums, and embedded MathJax', () => {
  const md = [
    '| Shape | Formula | Area |',
    '| :--- | :---: | ---: |',
    '| Square | \\(A = s^2\\) | 25 |',
    '| Circle | \\(A = \\pi r^2\\) | 78.5 |',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('tabular-nums'));
  assert.ok(html.includes('text-center') && html.includes('text-right'));
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 2);
});

test('11. Urdu and Arabic RTL content preserves RTL headings/lists/definitions with LTR math isolation', () => {
  const md = [
    '# ضیائی تالیف (Photosynthesis)',
    '',
    'تعریف: ضیائی تالیف وہ عمل ہے جس میں پودے سورج کی روشنی سے خوراک بناتے ہیں۔',
    '',
    '- سورج کی روشنی',
    '- پانی اور کاربن ڈائی آکسائیڈ',
    '',
    'فیثاغورث کا قانون \\(a^2 + b^2 = c^2\\) ہے۔',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('<h1 dir="rtl"'), 'Urdu H1 must be dir="rtl"');
  assert.ok(html.includes('data-edu-block="definition"'), 'Urdu definition must render cleanly');
  assert.ok(html.includes('<ul dir="rtl"'), 'Urdu list must be dir="rtl"');
  assert.ok(html.includes('<p dir="rtl"'), 'Urdu paragraph with math must stay dir="rtl"');
  assert.ok(html.includes('<span dir="ltr" role="math"'), 'Math inside Urdu must stay dir="ltr"');
});

test('12. Plain conversational replies stay natural paragraphs without forced headings or cards', () => {
  const md = 'Sure! The sky looks blue because Earth’s atmosphere scatters shorter blue wavelengths of sunlight more than longer red wavelengths.';
  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'paragraph');
  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(!html.includes('data-edu-block='), 'Plain conversational reply must not be forced into cards');
  assert.ok(!html.includes('<h1') && !html.includes('<ul'));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
