import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import {
  parseInlineMathSegments,
  sanitizeLatexForMathJax,
  stripMathForDirectionDetection,
  hasBalancedBracesAndEnvironments,
} from '../src/services/mathLatexParser';
import {
  renderLatexToSvgAst,
  getMathJaxRenderStats,
  getSafeMathJaxPackages,
  setMathJaxFailureSimulationForTest,
  resetMathJaxEngineStatsForTest,
} from '../src/services/mathJaxEngine';
import { MathFormula } from '../src/components/MathFormula';
import {
  MarkdownContent,
  detectTextDirection,
  parseMarkdownBlocks,
} from '../src/components/MarkdownContent';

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

console.log('\nCHATOFF AI — Web Preview MathJax 3 Regression Suite\n');

// 1. Inline equations & currency safety
test('1. Inline equations (\\(...\\) and $...$) render SVG while currency $5 and $10 stay literal', () => {
  resetMathJaxEngineStatsForTest();
  const input =
    'Pythagoras: \\(x^2 + y^2 = z^2\\), sequence $a_1 + a_2 = 10$, and prices $5 and $10 stay literal.';
  const segs = parseInlineMathSegments(input);
  const mathSegs = segs.filter((s) => s.type === 'math');
  assert.equal(mathSegs.length, 2, 'Expected exactly 2 inline math segments');
  assert.equal(mathSegs[0].type === 'math' && mathSegs[0].latex, 'x^2 + y^2 = z^2');
  assert.equal(mathSegs[1].type === 'math' && mathSegs[1].latex, 'a_1 + a_2 = 10');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: input }));
  const renderedCount = (html.match(/data-mathjax-rendered="true"/g) || []).length;
  assert.equal(renderedCount, 2, 'Expected 2 rendered MathJax SVG spans');
  assert.ok(html.includes('<svg'), 'Expected actual <svg> output');
  assert.ok(html.includes('$5 and $10'), 'Currency must remain literal text');
  assert.ok(!html.includes('\\(x^2'), 'Raw LaTeX delimiters must not appear');
});

// 2. Display equations (\[ ... \] and $$ ... $$, single-line & multi-line)
test('2. Display equations (\\[...\\] and $$...$$, single-line & multi-line) render scrollable display SVG blocks', () => {
  const input = [
    'Before equation:',
    '\\[',
    'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    '\\]',
    'And double dollar:',
    '$$E = mc^2$$',
  ].join('\n');

  const blocks = parseMarkdownBlocks(input);
  const mathBlocks = blocks.filter((b) => b.type === 'math');
  assert.equal(mathBlocks.length, 2, 'Expected 2 display math blocks');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: input }));
  assert.equal(
    (html.match(/data-math-display="true"/g) || []).length,
    2,
    'Expected 2 display math elements'
  );
  assert.ok(html.includes('chatoff-math-block'), 'Expected scrollable math block wrapper');
  assert.ok(!html.includes('\\frac{-b'), 'Raw \\frac command must not leak into HTML text');
});

// 3. Fractions and roots
test('3. Fractions, nested roots, and nth-roots render cleanly as MathJax SVG', () => {
  const formulas = [
    '\\frac{3}{4} + \\frac{1}{2} = \\frac{5}{4}',
    '\\sqrt{144} = 12',
    '\\sqrt[3]{27} = 3',
    '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
  ];

  for (const expr of formulas) {
    const ast = renderLatexToSvgAst(expr, true);
    assert.ok(ast !== null, `Failed to render formula: ${expr}`);
    assert.equal(ast.svg.tag, 'svg');
    const html = renderToStaticMarkup(
      React.createElement(MathFormula, { latex: expr, display: true, fallbackText: expr })
    );
    assert.ok(html.includes('data-mathjax-rendered="true"'), `Expected SVG for ${expr}`);
    assert.ok(html.includes('<path') || html.includes('<use') || html.includes('<rect'));
  }
});

// 4. Matrices and aligned equations
test('4. Matrices (bmatrix) and aligned multi-line equations render via MathJax ams package', () => {
  const matrix = '\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}';
  const aligned = '\\begin{aligned} f(x) &= x^2 + 2x + 1 \\\\ &= (x + 1)^2 \\end{aligned}';

  const mAst = renderLatexToSvgAst(matrix, true);
  const aAst = renderLatexToSvgAst(aligned, true);
  assert.ok(mAst !== null, 'bmatrix must render to SVG AST');
  assert.ok(aAst !== null, 'aligned environment must render to SVG AST');

  const md = `\\[\n${matrix}\n\\]\n\n\\[\n${aligned}\n\\]`;
  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 2);
  assert.ok(!html.includes('\\begin{bmatrix}'), 'Raw bmatrix command must not appear');
  assert.ok(!html.includes('\\begin{aligned}'), 'Raw aligned command must not appear');
});

// 5. Greek symbols, blackboard bold (\mathbb{R}), integrals, sums, limits, derivatives
test('5. Greek symbols, \\mathbb{R}^n, integrals, summations, limits, and derivatives render SVG', () => {
  const expressions = [
    '\\mathbb{R}^n \\supset \\mathbb{Z}',
    '\\int_0^1 x^2\\,dx = \\frac{1}{3}',
    '\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}',
    '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1',
    '\\frac{d}{dx}(\\alpha \\theta + \\beta \\gamma) = \\alpha',
  ];

  for (const expr of expressions) {
    const ast = renderLatexToSvgAst(expr, true);
    assert.ok(ast !== null, `Failed to render: ${expr}`);
    assert.ok(ast.svg.children.length > 0, `SVG has no children for: ${expr}`);
  }

  const md = expressions.map((e) => `\\(${e}\\)`).join(' ');
  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, expressions.length);
  assert.ok(!html.includes('\\mathbb'), 'Raw \\mathbb must not appear in rendered HTML');
  assert.ok(!html.includes('\\int_0^1'), 'Raw \\int must not appear in rendered HTML');
});

// 6. Mathematics inside Markdown (headings, paragraphs, blockquotes, bold, italic, underline)
test('6. Mathematics inside Markdown headings, blockquotes, bold, italic, and underline', () => {
  const md = [
    '## Theorem on \\(\\mathbb{R}^2\\)',
    '',
    'Here is **bold \\(x^2 + y^2 = z^2\\) result** and *italic \\(\\alpha + \\beta\\) angle* and <u>underlined \\(\\frac{1}{2}\\)</u>.',
    '',
    '> Quote with integral \\(\\int_0^1 x^2\\,dx = \\frac{1}{3}\\) inside.',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('<h2'), 'Heading ## must render as semantic <h2>');
  assert.ok(html.includes('<strong'), 'Bold wrapper must render around equation');
  assert.ok(html.includes('<em'), 'Italic wrapper must render around equation');
  assert.ok(html.includes('<u'), 'Underline wrapper must render around equation');
  assert.ok(html.includes('<blockquote'), 'Blockquote must render');
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 5);
});

// 7. Mathematics inside Markdown tables
test('7. Mathematics inside Markdown table headers and cells renders SVG', () => {
  const md = [
    '| Concept | Formula \\(f(x)\\) | Value |',
    '| --- | --- | --- |',
    '| Fraction | \\(\\frac{3}{4} + \\frac{1}{2}\\) | \\(\\frac{5}{4}\\) |',
    '| Square Root | \\(\\sqrt{144}\\) | $12$ |',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.ok(html.includes('<table'), 'Table element must render');
  assert.ok(html.includes('<th'), 'Table header cells must render');
  assert.ok(html.includes('<td'), 'Table body cells must render');
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 5);
  assert.ok(!html.includes('\\frac{3}{4}'), 'Raw \\frac must not appear in table cell');
});

// 8. Literal LaTeX inside fenced code blocks and inline code spans
test('8. Literal LaTeX inside fenced code blocks and inline code spans is NEVER converted', () => {
  const md = [
    'Inline code `\\(\\frac{1}{2}\\)` and `$x^2$` stay literal.',
    '',
    '```latex',
    '\\mathbb{R}^n',
    '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    '\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}',
    '```',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
  assert.equal(
    (html.match(/data-mathjax-rendered="true"/g) || []).length,
    0,
    'Code blocks & inline code must produce zero MathJax SVGs'
  );
  assert.ok(html.includes('\\(\\frac{1}{2}\\)'), 'Inline code LaTeX must remain literal');
  assert.ok(html.includes('\\mathbb{R}^n'), 'Fenced code LaTeX must remain literal');
  assert.ok(html.includes('\\begin{bmatrix}'), 'Fenced matrix code must remain literal');
});

// 9. Incomplete streaming expressions
test('9. Incomplete streaming expressions degrade safely without crashing or broken SVGs', () => {
  const streamingChunks = [
    'Solving step: \\(\\frac{1}{2',
    '\\[\n\\frac{-b \\pm \\sqrt{b^2 - 4ac',
    '$$\n\\begin{bmatrix} 1 & 2 \\\\ 3',
    'Inline partial $x^2 +',
  ];

  for (const chunk of streamingChunks) {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { text: chunk, isStreaming: true })
    );
    assert.ok(html.length > 0, 'Streaming chunk must still render safely');
    assert.equal(
      (html.match(/data-mathjax-rendered="true"/g) || []).length,
      0,
      `Unclosed chunk should not invoke MathJax SVG: ${chunk}`
    );
  }

  // Unclosed display block specifically gets streaming-math container
  const unclosedDisplayHtml = renderToStaticMarkup(
    React.createElement(MarkdownContent, {
      text: '\\[\n\\frac{-b \\pm \\sqrt{b^2 - 4ac',
      isStreaming: true,
    })
  );
  assert.ok(unclosedDisplayHtml.includes('data-mathjax-streaming="true"'));
});

// 10. Re-rendering after message updates (streaming -> complete)
test('10. Re-rendering from incomplete streaming message to complete message upgrades to SVG', () => {
  const partial = 'Answer:\n\\[\nx = \\frac{-b \\pm \\sqrt{b^2 - 4ac}';
  const complete = 'Answer:\n\\[\nx = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\n\\]';

  const htmlPartial = renderToStaticMarkup(
    React.createElement(MarkdownContent, { text: partial, isStreaming: true })
  );
  assert.ok(htmlPartial.includes('data-mathjax-streaming="true"'));
  assert.equal((htmlPartial.match(/data-mathjax-rendered="true"/g) || []).length, 0);

  const htmlComplete = renderToStaticMarkup(
    React.createElement(MarkdownContent, { text: complete, isStreaming: false })
  );
  assert.ok(!htmlComplete.includes('data-mathjax-streaming="true"'));
  assert.equal((htmlComplete.match(/data-mathjax-rendered="true"/g) || []).length, 1);
  assert.ok(htmlComplete.includes('<svg'));
});

// 11. RTL mixed-language content (Urdu & Arabic + math)
test('11. RTL mixed-language content (Urdu & Arabic + LaTeX) keeps paragraph dir="rtl" and math dir="ltr"', () => {
  const urduLine =
    'فیثاغورث کے قانون کے مطابق \\(x^2 + y^2 = z^2\\) اور \\(\\mathbb{R}\\) میں کسر \\(\\frac{3}{4}\\) درست ہے۔';
  const arabicLine =
    'المعادلة التربيعية هي \\(\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\\) في مجموعة الأعداد الحقيقية \\(\\mathbb{R}\\).';

  assert.equal(detectTextDirection(urduLine), 'rtl', 'Urdu + math must detect RTL');
  assert.equal(detectTextDirection(arabicLine), 'rtl', 'Arabic + math must detect RTL');
  assert.ok(!stripMathForDirectionDetection(urduLine).includes('frac'));

  const html = renderToStaticMarkup(
    React.createElement(MarkdownContent, { text: `${urduLine}\n\n${arabicLine}` })
  );
  assert.ok(html.includes('<p dir="rtl"'), 'RTL paragraph must carry dir="rtl"');
  assert.ok(
    html.includes('<span dir="ltr" role="math"'),
    'Embedded math spans must stay dir="ltr"'
  );
  assert.equal((html.match(/data-mathjax-rendered="true"/g) || []).length, 5);
});

// 12. Light and Dark theme compatibility (currentColor SVG inheritance, zero hardcoded black/white)
test('12. Light and Dark theme compatibility uses currentColor inheritance in rendered SVGs', () => {
  const html = renderToStaticMarkup(
    React.createElement(MathFormula, {
      latex: '\\frac{a}{b} + \\sqrt{c} + \\mathbb{R}',
      display: true,
      fallbackText: '(a)/(b) + √(c) + R',
    })
  );
  assert.ok(html.includes('fill="currentColor"'), 'SVG group must inherit fill="currentColor"');
  assert.ok(html.includes('stroke="currentColor"'), 'SVG group must inherit stroke="currentColor"');
  assert.ok(html.includes('text-inherit'), 'Wrapper must inherit Light/Dark text color');
  assert.ok(!html.includes('fill="#000"'), 'SVG must not hardcode black fill');
  assert.ok(!html.includes('fill="#fff"'), 'SVG must not hardcode white fill');
});

// 13. MathJax initialization failure fallback
test('13. MathJax failure simulation falls back cleanly to readable text while normal prose stays intact', () => {
  setMathJaxFailureSimulationForTest(true);
  try {
    const md = 'Normal text stays visible: \\(\\frac{3}{4} + \\frac{1}{2} = \\frac{5}{4}\\).';
    const html = renderToStaticMarkup(React.createElement(MarkdownContent, { text: md }));
    assert.ok(html.includes('Normal text stays visible:'), 'Normal prose must still render');
    assert.ok(html.includes('data-mathjax-fallback="true"'), 'Fallback marker must be present');
    assert.equal(
      (html.match(/data-mathjax-rendered="true"/g) || []).length,
      0,
      'Must not claim MathJax SVG rendered during failure'
    );
    assert.ok(html.includes('(3)/(4) + (1)/(2) = (5)/(4)'), 'Readable fallback text must appear');
  } finally {
    setMathJaxFailureSimulationForTest(false);
  }

  // Verify recovery immediately after failure simulation ends
  const recovered = renderLatexToSvgAst('\\frac{3}{4}', false);
  assert.ok(recovered !== null, 'Engine should render SVG normally after failure simulation resets');
});

// 14. Duplicate-rendering prevention, unique SVG <defs> scoping, and security hardening
test('14. LRU cache prevents duplicate conversion, useId scopes SVG defs, and unsafe macros/HTML are blocked', () => {
  resetMathJaxEngineStatsForTest();
  const expr = 'x^2 + y^2 = z^2';
  const r1 = renderLatexToSvgAst(expr, false);
  const s1 = getMathJaxRenderStats();
  const r2 = renderLatexToSvgAst(expr, false);
  const s2 = getMathJaxRenderStats();
  assert.ok(r1 !== null && r2 !== null);
  assert.equal(s1.conversions, 1);
  assert.equal(s2.conversions, 1, 'Second render of same expression must NOT reconvert');
  assert.equal(s2.cacheHits, 1, 'Second render must hit LRU cache');

  // Render two identical formulas in one React tree -> each must have distinct scoped IDs
  const twinHtml = renderToString(
    React.createElement(
      'div',
      null,
      React.createElement(MathFormula, { latex: expr, display: false, fallbackText: expr }),
      React.createElement(MathFormula, { latex: expr, display: false, fallbackText: expr })
    )
  );
  const idMatches = [...twinHtml.matchAll(/id="(mjx_[^"]+)"/g)].map((m) => m[1]);
  assert.ok(idMatches.length >= 2, 'Expected scoped SVG <defs> IDs');
  assert.equal(
    new Set(idMatches).size,
    idMatches.length,
    'Every SVG <defs> ID across repeated formulas must be unique'
  );

  // Security guardrails
  assert.equal(sanitizeLatexForMathJax('\\href{javascript:alert(1)}{x}'), null);
  assert.equal(sanitizeLatexForMathJax('\\require{html}\\class{x}{y}'), null);
  assert.equal(sanitizeLatexForMathJax('<script>alert(1)</script>'), null);
  assert.equal(hasBalancedBracesAndEnvironments('{'.repeat(60) + '}'.repeat(60)), false);
  const pkgs = getSafeMathJaxPackages();
  assert.ok(!pkgs.includes('html'), 'html TeX package must be excluded');
  assert.ok(!pkgs.includes('require'), 'require TeX package must be excluded');
  assert.ok(!pkgs.includes('autoload'), 'autoload TeX package must be excluded');

  // Verify zero dangerouslySetInnerHTML / innerHTML in executable code of MathJax components
  const root = process.cwd();
  for (const rel of [
    'src/components/MathFormula.tsx',
    'src/components/MarkdownContent.tsx',
    'src/services/mathJaxEngine.ts',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(
      !codeOnly.includes('dangerouslySetInnerHTML'),
      `${rel} must not use dangerouslySetInnerHTML`
    );
    assert.ok(!codeOnly.includes('.innerHTML'), `${rel} must not use .innerHTML`);
    assert.ok(!/cdn\.jsdelivr|cdnjs\.cloudflare|unpkg\.com/i.test(src), `${rel} must not use any CDN`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
