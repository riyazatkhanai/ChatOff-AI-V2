import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parseDocxBytes } from '../src/services/docxIntelligenceEngine';
import { validateDocumentBytes } from '../src/services/documentSecurityGuard';
import { buildExportedDocument } from '../src/services/documentExporter';
import { generateDocxBytes } from '../src/services/docxGenerator';
import { generatePdfBytes } from '../src/services/pdfGenerator';
import { convertLatexToOmml } from '../src/services/mathToOmml';
import { measureLatexForPdf } from '../src/services/pdfMathRenderer';
import { parseMarkdownToStructuredDocument } from '../src/services/structuredDocument';

const RAW_LATEX_LEAK_PATTERNS = [
  /\\frac\b/,
  /\\dfrac\b/,
  /\\sqrt\b/,
  /\\begin\{/,
  /\\end\{/,
  /\\sum\b/,
  /\\int\b/,
  /\\alpha\b/,
  /\\beta\b/,
  /\\theta\b/,
  /\\vec\b/,
  /\\overline\b/,
  /\\binom\b/,
  /\\lim\b/,
  /\\pm\b/,
  /\\times\b/,
];

function assertNoRawLatex(text: string, contextLabel: string): void {
  for (const re of RAW_LATEX_LEAK_PATTERNS) {
    assert.equal(
      re.test(text),
      false,
      `${contextLabel} leaked raw LaTeX matching ${re}`
    );
  }
}

async function inspectPdfThoroughly(bytes: Uint8Array): Promise<{
  pageCount: number;
  pageDimensions: Array<{ width: number; height: number }>;
  pageTexts: string[];
  totalVectorOps: number;
  maxTextOverflowPt: number;
}> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    useWorkerFetch: false,
    isOffscreenCanvasSupported: false,
  });
  try {
    const pdf = await loadingTask.promise;
    const pageDimensions: Array<{ width: number; height: number }> = [];
    const pageTexts: string[] = [];
    let totalVectorOps = 0;
    let maxTextOverflowPt = 0;

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      pageDimensions.push({
        width: Math.round(viewport.width),
        height: Math.round(viewport.height),
      });

      const opList = await page.getOperatorList();
      for (const fnId of opList.fnArray) {
        if (
          fnId === pdfjsLib.OPS.constructPath ||
          fnId === pdfjsLib.OPS.fill ||
          fnId === pdfjsLib.OPS.eoFill ||
          fnId === pdfjsLib.OPS.stroke
        ) {
          totalVectorOps++;
        }
      }

      const textContent = await page.getTextContent();
      const parts: string[] = [];
      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        parts.push(item.hasEOL ? `${item.str}\n` : item.str);
        // Check horizontal bounds (transform[4] = x, item.width = width)
        const rightEdge = (item.transform?.[4] ?? 0) + (item.width ?? 0);
        if (rightEdge > viewport.width - 10) {
          maxTextOverflowPt = Math.max(maxTextOverflowPt, rightEdge - (viewport.width - 10));
        }
      }
      pageTexts.push(parts.join('').replace(/[ \t]{2,}/g, ' '));
    }

    return {
      pageCount: pdf.numPages,
      pageDimensions,
      pageTexts,
      totalVectorOps,
      maxTextOverflowPt,
    };
  } finally {
    await loadingTask.destroy();
  }
}

const COMPREHENSIVE_MATH_MARKDOWN = `# Comprehensive Mathematical Typesetting Verification

## 1. Arithmetic, Fractions & Nested Expressions

Basic arithmetic identity: $25 \\times 14 + \\frac{36}{9} = 354$. Notice also that currency stays literal: the workbook costs $12 and $15.

Nested algebraic fraction:

$$\\frac{\\frac{1}{x} + \\frac{1}{y}}{x^2 - y^2} = \\frac{x + y}{xy(x - y)(x + y)} = \\frac{1}{xy(x - y)}$$

## 2. Quadratic Formula, Powers & Roots

The roots of $ax^2 + bx + c = 0$ are given by:

\\[
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
\\]

Cube root and index laws: $\\sqrt[3]{27x^6} = 3x^2$, $a_n = a_1 + (n - 1)d$, and kinetic energy $E_k = \\frac{1}{2}mv^2$.

## 3. Greek Symbols, Vectors & Calculus

Angles $\\alpha, \\beta, \\gamma, \\theta, \\lambda, \\pi, \\Delta, \\Sigma, \\Omega$, vector force $\\vec{F} = m\\vec{a}$, segment $\\overline{AB}$, and unit vector $\\hat{u}$.

$$\\sum_{i=1}^{n} i^2 = \\frac{n(n+1)(2n+1)}{6}$$

$$\\int_{0}^{\\pi} \\sin(x)\\,dx = 2, \\qquad \\lim_{x \\to 0} \\frac{\\sin x}{x} = 1$$

## 4. Matrices, Aligned Equations & Piecewise Functions

$$A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}, \\quad B = \\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}$$

$$\\begin{aligned}
2x + 3y &= 12 \\\\
x - y &= 1 \\\\
\\therefore x &= 3,\\; y = 2
\\end{aligned}$$

$$f(x) = \\begin{cases} x^2 & \\text{if } x \\ge 0 \\\\ -x & \\text{if } x < 0 \\end{cases}$$

## 5. Mathematical Reference Table

| Formula Name | Expression | Domain |
| --- | --- | --- |
| Pythagoras | $a^2 + b^2 = c^2$ | Right triangles |
| Circle Area | $A = \\pi r^2$ | $r > 0$ |
| Binomial | $\\binom{n}{k} = \\frac{n!}{k!(n-k)!}$ | $0 \\le k \\le n$ |

## 6. Urdu RTL + English LTR + Math Parity

پاکستان میں ریاضی اور طبیعیات کی تعلیم میں آئن اسٹائن کی مساوات $E = mc^2$ اور فیثاغورث کا مسئلہ $a^2 + b^2 = c^2$ بنیادی حیثیت رکھتے ہیں۔`;

// ---------------------------------------------------------------------------
// 1. Unit Tests for MathJax -> OMML and MathJax -> Vector PDF Measurement
// ---------------------------------------------------------------------------

test('convertLatexToOmml converts fractions, roots, scripts, nary, limits, accents, matrices, and aligned equations into valid OMML with zero raw LaTeX', () => {
  const quad = convertLatexToOmml(String.raw`\frac{-b \pm \sqrt[3]{b^2 - 4ac}}{2a}`, {
    display: true,
  });
  assert.equal(quad.usedFallback, false);
  assert.ok(quad.omml.includes('<m:oMathPara>'));
  assert.ok(quad.omml.includes('<m:f>'));
  assert.ok(quad.omml.includes('<m:rad>'));
  assert.ok(quad.omml.includes('<m:deg>'));
  assert.ok(quad.omml.includes('<m:sSup>'));
  assertNoRawLatex(quad.omml, 'Quadratic OMML');

  const sum = convertLatexToOmml(String.raw`\sum_{i=1}^{n} i^2`, { display: true });
  assert.equal(sum.usedFallback, false);
  assert.ok(sum.omml.includes('<m:nary>'));
  assert.ok(sum.omml.includes('∑'));
  assertNoRawLatex(sum.omml, 'Summation OMML');

  const lim = convertLatexToOmml(String.raw`\lim_{x \to 0} \frac{\sin x}{x} = 1`, {
    display: false,
  });
  assert.equal(lim.usedFallback, false);
  assert.ok(lim.omml.includes('<m:limLow>'));
  assertNoRawLatex(lim.omml, 'Limit OMML');

  const matrix = convertLatexToOmml(String.raw`\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}`, {
    display: true,
  });
  assert.equal(matrix.usedFallback, false);
  assert.ok(matrix.omml.includes('<m:d>'));
  assert.ok(matrix.omml.includes('<m:m>'));
  assertNoRawLatex(matrix.omml, 'Matrix OMML');

  const aligned = convertLatexToOmml(
    String.raw`\begin{aligned} 2x + 3y &= 12 \\ x - y &= 1 \end{aligned}`,
    { display: true }
  );
  assert.equal(aligned.usedFallback, false);
  assert.ok(aligned.omml.includes('<m:eqArr>'));
  assertNoRawLatex(aligned.omml, 'Aligned OMML');

  const accents = convertLatexToOmml(String.raw`\vec{F} + \overline{AB} + \hat{u}`, {
    display: false,
  });
  assert.equal(accents.usedFallback, false);
  assert.ok(accents.omml.includes('<m:acc>'));
  assert.ok(accents.omml.includes('<m:bar>'));
  assertNoRawLatex(accents.omml, 'Accents OMML');
});

test('measureLatexForPdf measures vector MathJax geometry accurately and scales wide equations to fit', () => {
  const inlineM = measureLatexForPdf(String.raw`\frac{a+b}{c}`, 11, false, 400);
  assert.ok(inlineM !== null);
  assert.ok(inlineM.widthPt > 10 && inlineM.widthPt < 80);
  assert.ok(inlineM.heightPt > 10 && inlineM.heightPt < 45);
  assert.ok(inlineM.ascentPt > 5);
  assert.ok(inlineM.descentPt >= 0);

  // Oversized equation must auto-scale to maxWidthPt without clipping
  const wideLatex = String.raw`x_1 + x_2 + x_3 + x_4 + x_5 + x_6 + x_7 + x_8 + x_9 + x_{10} + x_{11} + x_{12} + \frac{a+b+c+d+e+f}{g+h+i+j+k+l} = 0`;
  const wideM = measureLatexForPdf(wideLatex, 13, true, 240);
  assert.ok(wideM !== null);
  assert.ok(wideM.widthPt <= 240.1, `Expected scaled width <= 240pt, got ${wideM.widthPt}`);
});

// ---------------------------------------------------------------------------
// 2. Comprehensive Math Document -> Native DOCX (OMML) & Vector PDF
// ---------------------------------------------------------------------------

test('Comprehensive Math Document exports cleanly to Word (.docx) with native OMML, zero raw LaTeX, currency preserved, and Urdu RTL intact', () => {
  const doc = parseMarkdownToStructuredDocument({
    title: 'Comprehensive Math Typesetting Test',
    subtitle: 'Mathematics · Grade 10 · CHATOFF AI',
    markdown: COMPREHENSIVE_MATH_MARKDOWN,
    pageSize: 'A4',
    documentType: 'teaching_assistant',
    templateMeta: {
      classGrade: 'Grade 10',
      subject: 'Mathematics',
      topic: 'Algebra, Calculus & Matrices',
    },
  });

  const docx = generateDocxBytes(doc);
  assert.ok(docx.byteLength > 4000);
  assert.ok(
    docx.mathExpressionsCount >= 18,
    `Expected >= 18 native OMML math expressions, got ${docx.mathExpressionsCount}`
  );

  const entries = unzipSync(docx.bytes);
  const xml = strFromU8(entries['word/document.xml']);

  // Verify OMML namespace and core Word math elements
  assert.ok(xml.includes('xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"'));
  assert.ok(xml.includes('<m:oMath>'));
  assert.ok(xml.includes('<m:oMathPara>'));
  assert.ok(xml.includes('<m:f>'));
  assert.ok(xml.includes('<m:rad>'));
  assert.ok(xml.includes('<m:sSup>'));
  assert.ok(xml.includes('<m:sSub>'));
  assert.ok(xml.includes('<m:nary>'));
  assert.ok(xml.includes('<m:limLow>'));
  assert.ok(xml.includes('<m:m>'));
  assert.ok(xml.includes('<m:eqArr>'));
  assert.ok(xml.includes('<m:acc>'));
  assert.ok(xml.includes('<m:bar>'));

  // Zero raw LaTeX leakage
  assertNoRawLatex(xml, 'Comprehensive Math DOCX word/document.xml');

  // Currency preserved verbatim
  assert.ok(xml.includes('$12 and $15'));

  // Urdu RTL intact
  assert.ok(xml.includes('<w:bidi/>'));
  assert.ok(xml.includes('پاکستان'));

  // Independent strict XML & content verification
  const parsed = parseDocxBytes(docx.bytes);
  assert.equal(parsed.tablesCount >= 1, true);
  assert.ok(parsed.mathExpressionsCount >= 18);
});

test('Comprehensive Math Document exports cleanly to Vector PDF with MathJax vector paths, zero raw LaTeX, no clipping, and Urdu RTL intact', async () => {
  const doc = parseMarkdownToStructuredDocument({
    title: 'Comprehensive Math Typesetting Test',
    subtitle: 'Mathematics · Grade 10 · CHATOFF AI',
    markdown: COMPREHENSIVE_MATH_MARKDOWN,
    pageSize: 'A4',
    documentType: 'teaching_assistant',
    templateMeta: {
      classGrade: 'Grade 10',
      subject: 'Mathematics',
      topic: 'Algebra, Calculus & Matrices',
    },
  });

  const pdf = await generatePdfBytes(doc);
  assert.ok(pdf.byteLength > 12000);
  assert.ok(pdf.pageCount >= 1);
  assert.ok(
    pdf.vectorMathCount >= 18,
    `Expected >= 18 vector MathJax equations drawn in PDF, got ${pdf.vectorMathCount}`
  );

  const inspected = await inspectPdfThoroughly(pdf.bytes);
  assert.equal(inspected.pageCount, pdf.pageCount);
  assert.ok(
    inspected.totalVectorOps > 150,
    `Expected rich vector path operators for MathJax glyphs, got ${inspected.totalVectorOps}`
  );
  assert.equal(
    inspected.maxTextOverflowPt,
    0,
    `Expected zero horizontal margin overflow, got ${inspected.maxTextOverflowPt}pt`
  );

  const allText = inspected.pageTexts.join('\n');
  assertNoRawLatex(allText, 'Comprehensive Math PDF extracted text');
  assert.ok(allText.includes('$12 and $15'));
  assert.ok(allText.includes('Pythagoras'));
  assert.ok(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(allText));
});

// ---------------------------------------------------------------------------
// 3. Module-Specific Educational Layouts (Worksheet & Question Paper + All 6)
// ---------------------------------------------------------------------------

test('Worksheet Generator layout exports Student Header Grid, Section Banners, 2-Column MCQs with math, and Answer Writing Lines in DOCX and PDF', async () => {
  const worksheetMd = `> **Instructions:** Attempt all questions neatly. Show complete working for mathematical problems.

## Section A — Multiple Choice Questions (4 Marks)

1. What is the discriminant of $2x^2 - 5x + 3 = 0$?
A) $\\Delta = 1$
B) $\\Delta = 49$
C) $\\Delta = -1$
D) $\\Delta = 25$

2. Which value satisfies $\\sqrt{x + 5} = 4$?
A) $x = 9$
B) $x = 11$
C) $x = 16$
D) $x = 21$

## Section B — Short Answer Problems (6 Marks)

1. Solve the quadratic equation $x^2 - 7x + 12 = 0$ by factorization.

Answer: ________________________

2. Compute the value of $\\frac{3}{4} + \\frac{5}{6}$ in simplest form.

[Answer Space]`;

  const docxExport = await buildExportedDocument({
    title: 'Quadratic Equations Practice Worksheet',
    subtitle: 'Grade 9 · Mathematics · Medium Difficulty',
    markdownContent: worksheetMd,
    format: 'docx',
    pageSize: 'A4',
    documentType: 'worksheet_generator',
    templateMeta: {
      schoolName: 'Crescent Model Academy',
      classGrade: 'Grade 9',
      subject: 'Mathematics',
      topic: 'Quadratic Equations',
      maxMarks: '10',
      studentHeaderFields: true,
    },
  });

  const entries = unzipSync(docxExport.bytes);
  const xml = strFromU8(entries['word/document.xml']);
  assert.ok(xml.includes('Crescent Model Academy'));
  assert.ok(xml.includes('Student Name'));
  assert.ok(xml.includes('Roll No.'));
  assert.ok(xml.includes('[4 Marks]'));
  assert.ok(xml.includes('[6 Marks]'));
  assert.ok(xml.includes('<m:oMath>'));
  assert.ok(xml.includes('w:val="dotted"'), 'Expected dotted student writing lines in worksheet DOCX');
  assertNoRawLatex(xml, 'Worksheet DOCX');

  const pdfExport = await buildExportedDocument({
    title: 'Quadratic Equations Practice Worksheet',
    subtitle: 'Grade 9 · Mathematics · Medium Difficulty',
    markdownContent: worksheetMd,
    format: 'pdf',
    pageSize: 'A4',
    documentType: 'worksheet_generator',
    templateMeta: {
      schoolName: 'Crescent Model Academy',
      classGrade: 'Grade 9',
      subject: 'Mathematics',
      topic: 'Quadratic Equations',
      maxMarks: '10',
      studentHeaderFields: true,
    },
  });

  const sec = validateDocumentBytes(pdfExport.bytes, {
    fileName: pdfExport.fileName,
    declaredMimeType: 'application/pdf',
  });
  assert.equal(sec.ok, true);
  const inspected = await inspectPdfThoroughly(pdfExport.bytes);
  const text = inspected.pageTexts.join('\n');
  assert.ok(text.includes('Crescent Model Academy'));
  assert.ok(text.includes('Student Name'));
  assert.ok(text.includes('[4 Marks]'));
  assert.ok(text.includes('(A)'));
  assert.ok(text.includes('(D)'));
  assertNoRawLatex(text, 'Worksheet PDF');
});

test('Question Paper Generator layout exports formal Institution Header, Exam Metadata Bar, General Instructions, Section Marks, and Math in DOCX and PDF', async () => {
  const examMd = `> **General Instructions:** Read all questions carefully. All sections are compulsory. Use of non-programmable scientific calculators is permitted.

## Section A — Objective Questions (10 Marks)

1. The sum of roots of $3x^2 - 9x + 6 = 0$ is:
A) $3$
B) $-3$
C) $2$
D) $\\frac{1}{3}$

## Section B — Short Questions (20 Marks)

1. Evaluate $\\int_{0}^{2} (3x^2 + 2x)\\,dx$.
2. Find the inverse of $M = \\begin{pmatrix} 2 & 1 \\\\ 5 & 3 \\end{pmatrix}$.

## Section C — Long Questions (20 Marks)

1. Derive the quadratic formula for $ax^2 + bx + c = 0$ and solve:

$$\\frac{2}{x - 1} + \\frac{3}{x + 2} = 1$$`;

  const docxExport = await buildExportedDocument({
    title: 'Mid-Term Mathematics Examination',
    subtitle: 'Class 10 · Algebra & Calculus',
    markdownContent: examMd,
    format: 'docx',
    pageSize: 'A4',
    documentType: 'question_paper_generator',
    templateMeta: {
      schoolName: 'Lahore Grammar High School',
      classGrade: 'Class 10',
      subject: 'Mathematics',
      duration: '90 Minutes',
      maxMarks: '50',
    },
  });

  const entries = unzipSync(docxExport.bytes);
  const xml = strFromU8(entries['word/document.xml']);
  assert.ok(xml.includes('LAHORE GRAMMAR HIGH SCHOOL'));
  assert.ok(xml.includes('Time Allowed'));
  assert.ok(xml.includes('90 Minutes'));
  assert.ok(xml.includes('Maximum Marks'));
  assert.ok(xml.includes('[10 Marks]'));
  assert.ok(xml.includes('[20 Marks]'));
  assert.ok(xml.includes('<m:nary>'));
  assert.ok(xml.includes('<m:m>'));
  assert.ok(xml.includes('<m:f>'));
  assertNoRawLatex(xml, 'Question Paper DOCX');

  const pdfExport = await buildExportedDocument({
    title: 'Mid-Term Mathematics Examination',
    subtitle: 'Class 10 · Algebra & Calculus',
    markdownContent: examMd,
    format: 'pdf',
    pageSize: 'A4',
    documentType: 'question_paper_generator',
    templateMeta: {
      schoolName: 'Lahore Grammar High School',
      classGrade: 'Class 10',
      subject: 'Mathematics',
      duration: '90 Minutes',
      maxMarks: '50',
    },
  });

  const inspected = await inspectPdfThoroughly(pdfExport.bytes);
  const text = inspected.pageTexts.join('\n');
  assert.ok(text.includes('LAHORE GRAMMAR HIGH SCHOOL'));
  assert.ok(text.includes('Time Allowed'));
  assert.ok(text.includes('Maximum Marks'));
  assert.ok(text.includes('[10 Marks]'));
  assert.ok(text.includes('GENERAL INSTRUCTIONS'));
  assertNoRawLatex(text, 'Question Paper PDF');
});

test('Real AI output patterns: trailing-space fill-in-the-blank LaTeX, ### Section banners, single-line MCQs, and *Workspace:* markers export cleanly with zero LaTeX leaks', async () => {
  const realPatternMd = `### Section A: Multiple Choice Questions [5 Marks]

1. The discriminant of $ax^2 + bx + c = 0$ is:
   a) $b^2 + 4ac$ b) $b^2 - 4ac$ c) $\\sqrt{b^2 - 4ac}$ d) $-b^2 - 4ac$

### Section B: Fill in the Blanks [5 Marks]

1. The identity $\\sin^2\\theta + \\cos^2\\theta = $ ________.
2. Total cost of $12 and $15 equals $27.

*Workspace:*`;

  const doc = parseMarkdownToStructuredDocument({
    title: 'Real AI Pattern Verification',
    markdown: realPatternMd,
    pageSize: 'A4',
    documentType: 'question_paper_generator',
    templateMeta: {
      schoolName: 'CHATOFF Model Secondary School',
      classGrade: 'Grade 10',
      subject: 'Mathematics',
      maxMarks: '10',
      duration: '30 Minutes',
    },
  });

  const blockTypes = doc.blocks.map((b) => b.type);
  assert.ok(blockTypes.includes('sectionBanner'));
  assert.ok(blockTypes.includes('mcqOptions'));
  assert.ok(blockTypes.includes('answerLines'));

  const docx = generateDocxBytes(doc);
  const entries = unzipSync(docx.bytes);
  const xml = strFromU8(entries['word/document.xml']);
  assert.ok(xml.includes('CHATOFF MODEL SECONDARY SCHOOL'));
  assert.ok(xml.includes('[5 Marks]'));
  assert.ok(xml.includes('$12 and $15'));
  assert.ok(docx.mathExpressionsCount >= 6);
  assertNoRawLatex(xml, 'Real AI Patterns DOCX');

  const pdf = await generatePdfBytes(doc);
  const inspected = await inspectPdfThoroughly(pdf.bytes);
  const pdfText = inspected.pageTexts.join('\n');
  assert.ok(pdfText.includes('$12 and $15'));
  assert.ok(pdf.vectorMathCount >= 6);
  assert.equal(inspected.maxTextOverflowPt, 0);
  assertNoRawLatex(pdfText, 'Real AI Patterns PDF');
});

test('Specialized worksheet & exam layouts: True/False checkboxes, Match-the-Following, Diagram Box, right-aligned question marks, marks consistency verifier, and $$...$$ with trailing marks', async () => {
  const md = `> **Definition:** Photosynthesis converts light energy into chemical energy.

### Section A: True or False [5 Marks]

1. The discriminant $b^2 - 4ac$ determines the nature of roots. (True / False)
2. Every quadratic equation has two distinct real roots. (True / False)

### Section B: Match the Following [5 Marks]

| Column A | Column B |
| :--- | :--- |
| Chloroplast | Site of photosynthesis |
| Mitochondria | Powerhouse of the cell |

### Section C: Diagram & Long Answer [10 Marks]

[Diagram: Draw and label a plant cell showing chloroplast, cell wall, and vacuole]

1. Prove that $\\sin^2\\theta + \\cos^2\\theta = 1$. **[10]**

$$\\cos^2\\theta = 1 - \\sin^2\\theta$$ — **[2 Marks]**`;

  const doc = parseMarkdownToStructuredDocument({
    title: 'Specialized Educational Layouts Test',
    markdown: md,
    pageSize: 'A4',
    documentType: 'question_paper_generator',
    templateMeta: {
      schoolName: 'CHATOFF Model Secondary School',
      classGrade: 'Grade 10',
      subject: 'Science & Mathematics',
      maxMarks: '20 Marks',
      duration: '60 Minutes',
    },
  });

  // Marks consistency check: 5 + 5 + 10 === 20
  assert.ok(doc.marksVerification);
  assert.equal(doc.marksVerification?.isConsistent, true);
  assert.equal(doc.marksVerification?.sumOfSectionMarks, 20);
  assert.equal(doc.marksVerification?.declaredTotalMarks, 20);

  const blockTypes = doc.blocks.map((b) => b.type);
  assert.ok(blockTypes.includes('quoteBlock'));
  assert.ok(blockTypes.includes('trueFalseList'));
  assert.ok(blockTypes.includes('table'));
  assert.ok(blockTypes.includes('diagramBox'));
  assert.ok(blockTypes.includes('mathBlock'));

  // Verify Definition callout has no stray "**"
  const defBlock = doc.blocks.find((b) => b.type === 'quoteBlock');
  assert.ok(defBlock && defBlock.type === 'quoteBlock');
  assert.equal(defBlock.label, 'Definition');
  assert.ok(!defBlock.runs[0].text.startsWith('**'));

  const docx = generateDocxBytes(doc);
  const xml = strFromU8(unzipSync(docx.bytes)['word/document.xml']);
  assert.ok(xml.includes('☐ True'));
  assert.ok(xml.includes('DIAGRAM / SKETCH SPACE'));
  assert.ok(xml.includes('Match'));
  assert.ok(xml.includes('[10]'));
  assertNoRawLatex(xml, 'Specialized Layouts DOCX');

  const pdf = await generatePdfBytes(doc);
  const inspected = await inspectPdfThoroughly(pdf.bytes);
  const pdfText = inspected.pageTexts.join('\n');
  assert.ok(pdfText.includes('True'));
  assert.ok(pdfText.includes('False'));
  assert.ok(pdfText.includes('DIAGRAM / SKETCH SPACE'));
  assert.ok(pdfText.includes('[10]'));
  assert.equal(inspected.maxTextOverflowPt, 0);
  assertNoRawLatex(pdfText, 'Specialized Layouts PDF');
});


