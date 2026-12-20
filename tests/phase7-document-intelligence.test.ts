import assert from 'node:assert/strict';
import test from 'node:test';
import { zipSync, strToU8 } from 'fflate';
import {
  DOCX_MIME_TYPE,
  MAX_DOCX_BYTES,
  MAX_PDF_BYTES,
  PDF_MIME_TYPE,
  validateDocumentBytes,
} from '../src/services/documentSecurityGuard.ts';
import { parseDocxBytes } from '../src/services/docxIntelligenceEngine.ts';
import { analyzePdfBytes, PdfAnalysisError } from '../src/services/pdfIntelligenceEngine.ts';
import {
  retrieveConversationDocumentContext,
  retrieveRelevantProjectContext,
} from '../src/services/projectContextRetriever.ts';
import { buildGeminiContents, validateChatRequest } from '../server.ts';
import type { ChatAttachment, DocumentChunk } from '../src/types/chat.ts';

// ---------------------------------------------------------------------------
// Programmatic Test Fixture Builders (Real Valid PDFs, Valid DOCX, Malicious Cases)
// ---------------------------------------------------------------------------

/**
 * Builds a valid multi-page PDF 1.4 binary with real Helvetica text streams and exact byte offsets.
 */
function buildTextPdf(pages: string[][]): Uint8Array {
  const objects: string[] = [];

  const escapePdfText = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  // 1: Catalog, 2: Pages, 3: Font Helvetica
  const pageObjNumbers: number[] = [];
  const pageObjects: string[] = [];

  let nextObj = 4;
  for (const lines of pages) {
    const contentObjNum = nextObj++;
    const pageObjNum = nextObj++;
    pageObjNumbers.push(pageObjNum);

    const streamOps: string[] = ['BT', '/F1 12 Tf'];
    let y = 740;
    for (const line of lines) {
      // Support simple 2-column rows separated by "\t" to verify table detection
      if (line.includes('\t')) {
        const cols = line.split('\t');
        cols.forEach((col, cIdx) => {
          const x = 60 + cIdx * 170;
          streamOps.push(`1 0 0 1 ${x} ${y} Tm (${escapePdfText(col)}) Tj`);
        });
      } else {
        streamOps.push(`1 0 0 1 60 ${y} Tm (${escapePdfText(line)}) Tj`);
      }
      y -= 22;
    }
    streamOps.push('ET');
    const streamBody = streamOps.join('\n');

    pageObjects.push(
      `${contentObjNum} 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}\nendstream\nendobj\n`
    );
    pageObjects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNumbers.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNumbers.length} >>\nendobj\n`
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
  );
  objects.push(...pageObjects);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'utf8'));
}

/**
 * Builds a valid single-page scanned/image-only PDF containing an inline RGB Image XObject and zero text.
 */
function buildImageOnlyScannedPdf(): Uint8Array {
  // 2x2 raw RGB image (12 bytes)
  const imgData = 'ABCDEFGHIJKL';
  const streamOps = 'q\n300 0 0 200 100 400 cm\n/Im0 Do\nQ';

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${imgData.length} >>\nstream\n${imgData}\nendstream\nendobj\n`,
    `5 0 obj\n<< /Length ${streamOps.length} >>\nstream\n${streamOps}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'utf8'));
}

/**
 * Builds a minimal valid 1x1 PNG byte array for DOCX embedded-image & spoofing tests.
 */
function buildValidPngBytes(): Uint8Array {
  return Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
    0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
    0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);
}

/**
 * Builds a rich valid OOXML .docx archive containing headings, paragraphs, tables, ordered &
 * bulleted lists, OMML math, headers/footers, safe + unsafe hyperlinks, RTL Urdu text, and an embedded PNG.
 */
function buildRichValidDocx(): Uint8Array {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="2">
    <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>
</w:numbering>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdSafe" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.edu/physics" TargetMode="External"/>
  <Relationship Id="rIdUnsafe" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>
</Relationships>`;

  const headerXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>CHATOFF Academy Physics Study Sheet</w:t></w:r></w:p>
</w:hdr>`;

  const footerXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>Unit 4 — Force and Motion</w:t></w:r></w:p>
</w:ftr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Newton's Laws of Motion</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Second Law:</w:t></w:r>
      <w:r><w:t xml:space="preserve"> Force equals mass times acceleration. </w:t></w:r>
      <w:hyperlink r:id="rIdSafe"><w:r><w:t>Reference Portal</w:t></w:r></w:hyperlink>
      <w:r><w:t xml:space="preserve"> and </w:t></w:r>
      <w:hyperlink r:id="rIdUnsafe"><w:r><w:t>Blocked Script Link</w:t></w:r></w:hyperlink>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr>
      <w:r><w:t>Identify all forces acting on the object.</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr>
      <w:r><w:t>Compute net force and divide by mass.</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:t>SI unit of force is the Newton (N).</w:t></w:r>
    </w:p>
    <w:p>
      <m:oMath>
        <m:r><m:t>a=</m:t></m:r>
        <m:f>
          <m:num><m:r><m:t>F</m:t></m:r></m:num>
          <m:den><m:r><m:t>m</m:t></m:r></m:den>
        </m:f>
        <m:r><m:t>, E=</m:t></m:r>
        <m:sSup>
          <m:e><m:r><m:t>mc</m:t></m:r></m:e>
          <m:sup><m:r><m:t>2</m:t></m:r></m:sup>
        </m:sSup>
      </m:oMath>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Quantity</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>SI Unit</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Force</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Newton (N)</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Mass</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Kilogram (kg)</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading2"/></w:pPr>
      <w:r><w:t>اردو خلاصہ</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>قوت برابر ہے کمیت ضرب اسراع کے۔</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`;

  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    'word/document.xml': strToU8(documentXml),
    'word/numbering.xml': strToU8(numberingXml),
    'word/_rels/document.xml.rels': strToU8(relsXml),
    'word/header1.xml': strToU8(headerXml),
    'word/footer1.xml': strToU8(footerXml),
    'word/media/diagram1.png': buildValidPngBytes(),
  });
}

// ---------------------------------------------------------------------------
// 1. PDF Intelligence Tests (Text, Tables, Scanned Detection, Encrypted/Corrupt)
// ---------------------------------------------------------------------------

test('Phase 7 PDF: extracts multi-page text in strict page order with page markers and tables', async () => {
  const pdfBytes = buildTextPdf([
    [
      'Chapter 1: Quadratic Equations',
      'Standard form is ax^2 + bx + c = 0 where a != 0.',
      'Formula\tDescription',
      'b^2 - 4ac\tDiscriminant',
      '(-b +/- sqrt(D))/2a\tQuadratic Roots',
    ],
    [
      'Chapter 2: Photosynthesis Overview',
      'Chloroplasts absorb sunlight to convert water and carbon dioxide into glucose and oxygen.',
    ],
  ]);

  const sec = validateDocumentBytes(pdfBytes, {
    fileName: 'study_notes.pdf',
    declaredMimeType: PDF_MIME_TYPE,
  });
  assert.equal(sec.ok, true);
  if (sec.ok) {
    assert.equal(sec.value.detectedType, 'pdf');
    assert.equal(sec.value.isEncryptedPdf, false);
  }

  const parsed = await analyzePdfBytes(pdfBytes);
  assert.equal(parsed.pageCount, 2);
  assert.equal(parsed.pages.length, 2);
  assert.equal(parsed.pages[0].pageNumber, 1);
  assert.equal(parsed.pages[1].pageNumber, 2);
  assert.match(parsed.pages[0].text, /Quadratic Equations/);
  assert.match(parsed.pages[0].text, /\|\s*Formula\s*\|\s*Description\s*\|/);
  assert.match(parsed.pages[1].text, /Chloroplasts absorb sunlight/);
  assert.match(parsed.combinedText, /--- Page 1 ---/);
  assert.match(parsed.combinedText, /--- Page 2 ---/);
  assert.equal(parsed.scannedPageNumbers.length, 0);
  assert.equal(parsed.isScannedOrVisual, false);
});

test('Phase 7 PDF: detects scanned/image-only pages accurately without silent omission', async () => {
  const scannedPdf = buildImageOnlyScannedPdf();

  const sec = validateDocumentBytes(scannedPdf, {
    fileName: 'scanned_worksheet.pdf',
    declaredMimeType: PDF_MIME_TYPE,
  });
  assert.equal(sec.ok, true);

  const parsed = await analyzePdfBytes(scannedPdf);
  assert.equal(parsed.pageCount, 1);
  assert.equal(parsed.isScannedOrVisual, true);
  assert.deepEqual(parsed.scannedPageNumbers, [1]);
  assert.equal(parsed.pages[0].status, 'scanned');
  assert.ok(parsed.extractionSummaryNote?.toLowerCase().includes('scanned/visual pages detected'));
});

test('Phase 7 PDF: rejects encrypted and corrupted PDFs with clear errors', async () => {
  const encryptedPdf = strToU8(
    '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Encrypt 2 0 R >>\nendobj\n%%EOF\n'
  );
  const secEncrypted = validateDocumentBytes(encryptedPdf, {
    fileName: 'locked.pdf',
    declaredMimeType: PDF_MIME_TYPE,
  });
  assert.equal(secEncrypted.ok, true);
  if (secEncrypted.ok) {
    assert.equal(secEncrypted.value.isEncryptedPdf, true);
  }

  const corruptedPdf = strToU8('%PDF-1.4\n1 0 obj\n<< /Broken');
  const secCorrupt = validateDocumentBytes(corruptedPdf, {
    fileName: 'broken.pdf',
    declaredMimeType: PDF_MIME_TYPE,
  });
  assert.equal(secCorrupt.ok, false);
  if (!secCorrupt.ok) {
    assert.equal(secCorrupt.code, 'CORRUPTED_DOCUMENT');
  }

  await assert.rejects(
    async () => {
      await analyzePdfBytes(strToU8('%PDF-1.4\n1 0 obj << /Broken >> endobj\n%%EOF'));
    },
    (err: unknown) => err instanceof PdfAnalysisError && err.code === 'CORRUPTED_DOCUMENT'
  );
});

// ---------------------------------------------------------------------------
// 2. DOCX Intelligence Tests (Structure, Tables, Lists, OMML Math, Links, RTL, Images)
// ---------------------------------------------------------------------------

test('Phase 7 DOCX: parses headings, tables, ordered/bulleted lists, OMML math, safe links, RTL Urdu, headers/footers, and embedded images', () => {
  const docxBytes = buildRichValidDocx();

  const sec = validateDocumentBytes(docxBytes, {
    fileName: 'physics_sheet.docx',
    declaredMimeType: DOCX_MIME_TYPE,
  });
  assert.equal(sec.ok, true);
  if (sec.ok) {
    assert.equal(sec.value.detectedType, 'docx');
  }

  const parsed = parseDocxBytes(docxBytes);
  assert.match(parsed.extractedMarkdown, /CHATOFF Academy Physics Study Sheet/);
  assert.match(parsed.extractedMarkdown, /# Newton's Laws of Motion/);
  assert.match(parsed.extractedMarkdown, /\*\*Second Law:\*\*/);
  assert.match(parsed.extractedMarkdown, /\[Reference Portal\]\(https:\/\/example\.edu\/physics\)/);
  // Unsafe javascript: hyperlink must NOT be rendered as a clickable link
  assert.doesNotMatch(parsed.extractedMarkdown, /javascript:alert/);
  assert.match(parsed.extractedMarkdown, /Blocked Script Link/);
  // Ordered and bulleted lists
  assert.match(parsed.extractedMarkdown, /1\. Identify all forces acting on the object\./);
  assert.match(parsed.extractedMarkdown, /2\. Compute net force and divide by mass\./);
  assert.match(parsed.extractedMarkdown, /- SI unit of force is the Newton \(N\)\./);
  // OMML Math
  assert.match(parsed.extractedMarkdown, /\(F\)\/\(m\)/);
  assert.match(parsed.extractedMarkdown, /mc\^\(2\)/);
  assert.ok(parsed.mathExpressionsCount >= 1);
  // Markdown table
  assert.equal(parsed.tablesCount, 1);
  assert.match(parsed.extractedMarkdown, /\| Quantity \| SI Unit \|/);
  assert.match(parsed.extractedMarkdown, /\| Force \| Newton \(N\) \|/);
  // RTL Urdu preserved intact
  assert.match(parsed.extractedMarkdown, /## اردو خلاصہ/);
  assert.match(parsed.extractedMarkdown, /قوت برابر ہے کمیت ضرب اسراع کے۔/);
  // Footer preserved
  assert.match(parsed.extractedMarkdown, /Unit 4 — Force and Motion/);
  // Embedded PNG extracted
  assert.equal(parsed.embeddedImages.length, 1);
  assert.equal(parsed.embeddedImages[0].mimeType, 'image/png');
  assert.ok(parsed.sections.length >= 2);
});

// ---------------------------------------------------------------------------
// 3. Document Security Guard Tests (DOCM, ZIP Bomb, Zip Slip, XXE, Spoofing, Limits)
// ---------------------------------------------------------------------------

test('Phase 7 Security: blocks DOCM, VBA macros, and macroEnabled content types', () => {
  const validDocx = buildRichValidDocx();
  const docmExt = validateDocumentBytes(validDocx, {
    fileName: 'homework.docm',
    declaredMimeType: 'application/vnd.ms-word.document.macroEnabled.12',
  });
  assert.equal(docmExt.ok, false);
  if (!docmExt.ok) assert.equal(docmExt.code, 'MACRO_BLOCKED');

  const withVba = zipSync({
    '[Content_Types].xml': strToU8('<Types></Types>'),
    'word/document.xml': strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>'),
    'word/vbaProject.bin': strToU8('fake-macro-binary'),
  });
  const vbaCheck = validateDocumentBytes(withVba, {
    fileName: 'disguised.docx',
    declaredMimeType: DOCX_MIME_TYPE,
  });
  assert.equal(vbaCheck.ok, false);
  if (!vbaCheck.ok) assert.equal(vbaCheck.code, 'MACRO_BLOCKED');
});

test('Phase 7 Security: blocks ZIP bombs (>100:1 ratio), excessive entries (>500), Zip Slip path traversal, and XXE DOCTYPE', () => {
  // 1. ZIP Bomb: 300 KB of repeated 'A' compresses to ~350 bytes (>800:1 ratio)
  const bombData = new Uint8Array(300_000).fill(0x41);
  const zipBomb = zipSync(
    {
      '[Content_Types].xml': strToU8('<Types/>'),
      'word/document.xml': strToU8('<w:document><w:body/></w:document>'),
      'word/bomb.xml': bombData,
    },
    { level: 9 }
  );
  const bombCheck = validateDocumentBytes(zipBomb, {
    fileName: 'bomb.docx',
    declaredMimeType: DOCX_MIME_TYPE,
  });
  assert.equal(bombCheck.ok, false);
  if (!bombCheck.ok) assert.equal(bombCheck.code, 'ZIP_BOMB_DETECTED');

  // 2. Too many entries (>500)
  const manyEntries: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8('<w:document><w:body/></w:document>'),
  };
  for (let i = 0; i < 505; i++) {
    manyEntries[`word/extra_${i}.txt`] = strToU8('x');
  }
  const tooManyZip = zipSync(manyEntries);
  const manyCheck = validateDocumentBytes(tooManyZip, {
    fileName: 'flood.docx',
    declaredMimeType: DOCX_MIME_TYPE,
  });
  assert.equal(manyCheck.ok, false);
  if (!manyCheck.ok) assert.equal(manyCheck.code, 'TOO_MANY_ENTRIES');

  // 3. Zip Slip path traversal
  const traversalZip = zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8('<w:document><w:body/></w:document>'),
    '../evil.txt': strToU8('escape'),
  });
  const traversalCheck = validateDocumentBytes(traversalZip, {
    fileName: 'slip.docx',
    declaredMimeType: DOCX_MIME_TYPE,
  });
  assert.equal(traversalCheck.ok, false);
  if (!traversalCheck.ok) assert.equal(traversalCheck.code, 'UNSAFE_PATH');

  // 4. XXE DOCTYPE / ENTITY injection
  const xxeZip = zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(
      '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><w:document><w:body><w:p>&xxe;</w:p></w:body></w:document>'
    ),
  });
  const xxeCheck = validateDocumentBytes(xxeZip, {
    fileName: 'xxe.docx',
    declaredMimeType: DOCX_MIME_TYPE,
  });
  assert.equal(xxeCheck.ok, false);
  if (!xxeCheck.ok) assert.equal(xxeCheck.code, 'UNSAFE_XML');
});

test('Phase 7 Security: rejects spoofed extensions, executable payloads, and oversized PDF/DOCX', () => {
  // PNG renamed to .pdf
  const pngAsPdf = validateDocumentBytes(buildValidPngBytes(), {
    fileName: 'fake.pdf',
    declaredMimeType: PDF_MIME_TYPE,
  });
  assert.equal(pngAsPdf.ok, false);
  if (!pngAsPdf.ok) assert.equal(pngAsPdf.code, 'EXTENSION_MISMATCH');

  // Windows PE executable (MZ...) renamed to .pdf
  const exeBytes = strToU8('MZ\x90\x00\x03\x00\x00\x00This program cannot be run in DOS mode');
  const exeCheck = validateDocumentBytes(exeBytes, {
    fileName: 'trojan.pdf',
    declaredMimeType: PDF_MIME_TYPE,
  });
  assert.equal(exeCheck.ok, false);
  if (!exeCheck.ok) assert.equal(exeCheck.code, 'UNSUPPORTED_FORMAT');

  // Oversized PDF (> 20 MB)
  const hugePdf = new Uint8Array(MAX_PDF_BYTES + 32);
  hugePdf.set(strToU8('%PDF-1.4\n'), 0);
  const pdfLimitCheck = validateDocumentBytes(hugePdf, {
    fileName: 'huge.pdf',
    declaredMimeType: PDF_MIME_TYPE,
  });
  assert.equal(pdfLimitCheck.ok, false);
  if (!pdfLimitCheck.ok) assert.equal(pdfLimitCheck.code, 'FILE_TOO_LARGE');

  // Oversized DOCX (> 15 MB)
  const hugeDocx = new Uint8Array(MAX_DOCX_BYTES + 32);
  hugeDocx.set([0x50, 0x4b, 0x03, 0x04], 0);
  const docxLimitCheck = validateDocumentBytes(hugeDocx, {
    fileName: 'huge.docx',
    declaredMimeType: DOCX_MIME_TYPE,
  });
  assert.equal(docxLimitCheck.ok, false);
  if (!docxLimitCheck.ok) assert.equal(docxLimitCheck.code, 'FILE_TOO_LARGE');
});

// ---------------------------------------------------------------------------
// 4. Retrieval, Page Boost, Multi-Doc Comparison, Follow-Up & Project Isolation
// ---------------------------------------------------------------------------

test('Phase 7 Retrieval: ranks by keywords, boosts requested page numbers (English & Urdu), deduplicates, and enforces strict project isolation', () => {
  const fileA: ChatAttachment = {
    id: 'att-bio',
    conversationId: null,
    messageId: null,
    projectId: 'proj-bio',
    fileName: 'Biology_Textbook.pdf',
    mimeType: PDF_MIME_TYPE,
    type: 'pdf',
    fileSizeBytes: 120_000,
    extractedText: 'Mitosis and meiosis textbook',
    pageCount: 15,
    isScannedOrVisual: false,
    processingStatus: 'ready',
    errorMessage: null,
    createdAt: 1000,
  };

  const fileOtherProject: ChatAttachment = {
    id: 'att-secret-chem',
    conversationId: null,
    messageId: null,
    projectId: 'proj-chem',
    fileName: 'Chemistry_Secret.pdf',
    mimeType: PDF_MIME_TYPE,
    type: 'pdf',
    fileSizeBytes: 50_000,
    extractedText: 'SECRET_ORGANIC_REACTION_TOKEN',
    pageCount: 4,
    isScannedOrVisual: false,
    processingStatus: 'ready',
    errorMessage: null,
    createdAt: 1001,
  };

  const chunks: DocumentChunk[] = [
    {
      id: 'c1',
      attachmentId: 'att-bio',
      projectId: 'proj-bio',
      pageNumber: 3,
      sectionTitle: 'Page 3',
      content: 'Cell division overview and interphase preparation.',
      tokenEstimate: 20,
    },
    {
      id: 'c2',
      attachmentId: 'att-bio',
      projectId: 'proj-bio',
      pageNumber: 12,
      sectionTitle: 'Page 12',
      content: 'Mitosis produces two genetically identical daughter cells through prophase, metaphase, anaphase, and telophase.',
      tokenEstimate: 30,
    },
    {
      // Duplicate chunk to verify deduplication
      id: 'c2-dup',
      attachmentId: 'att-bio',
      projectId: 'proj-bio',
      pageNumber: 12,
      sectionTitle: 'Page 12',
      content: 'Mitosis produces two genetically identical daughter cells through prophase, metaphase, anaphase, and telophase.',
      tokenEstimate: 30,
    },
    {
      id: 'c-other',
      attachmentId: 'att-secret-chem',
      projectId: 'proj-chem',
      pageNumber: 12,
      sectionTitle: 'Page 12',
      content: 'SECRET_ORGANIC_REACTION_TOKEN on page 12 of chemistry project.',
      tokenEstimate: 20,
    },
  ];

  // English page boost + strict isolation
  const resEn = retrieveRelevantProjectContext(
    'Explain page 12',
    [fileA, fileOtherProject],
    chunks,
    'proj-bio'
  );
  assert.match(resEn, /Page 12/);
  assert.match(resEn, /genetically identical daughter cells/);
  assert.doesNotMatch(resEn, /SECRET_ORGANIC_REACTION_TOKEN/);
  // Duplicate content should appear only once
  const occurrences = resEn.split('genetically identical daughter cells').length - 1;
  assert.equal(occurrences, 1);

  // Urdu page hint boost ("صفحہ 12")
  const resUr = retrieveRelevantProjectContext(
    'صفحہ 12 کی وضاحت کریں',
    [fileA],
    chunks,
    'proj-bio'
  );
  assert.match(resUr, /Page 12/);
  assert.match(resUr, /Mitosis produces two genetically identical/);
});

test('Phase 7 Follow-Up Retrieval: supports multi-document comparison and surfaces partial extraction notes', () => {
  const doc1: ChatAttachment = {
    id: 'doc-1',
    conversationId: 'conv-1',
    messageId: 'm-1',
    projectId: null,
    fileName: 'Algebra_Notes.pdf',
    mimeType: PDF_MIME_TYPE,
    type: 'pdf',
    fileSizeBytes: 80_000,
    extractedText: 'Linear equations have degree 1.',
    pageCount: 2,
    isScannedOrVisual: false,
    processingStatus: 'ready',
    errorMessage: null,
    createdAt: 1000,
    extractionSummaryNote: 'Page 2 was scanned and rendered visually.',
  };

  const doc2: ChatAttachment = {
    id: 'doc-2',
    conversationId: 'conv-1',
    messageId: 'm-2',
    projectId: null,
    fileName: 'Geometry_Summary.docx',
    mimeType: DOCX_MIME_TYPE,
    type: 'docx',
    fileSizeBytes: 45_000,
    extractedText: 'Pythagorean theorem relates triangle sides.',
    pageCount: 1,
    isScannedOrVisual: false,
    processingStatus: 'ready',
    errorMessage: null,
    createdAt: 1001,
  };

  const chunks: DocumentChunk[] = [
    {
      id: 'k1',
      attachmentId: 'doc-1',
      projectId: null,
      pageNumber: 1,
      sectionTitle: 'Page 1',
      content: 'Linear equations have degree 1 and graph as straight lines.',
      tokenEstimate: 15,
    },
    {
      id: 'k2',
      attachmentId: 'doc-2',
      projectId: null,
      pageNumber: 1,
      sectionTitle: 'Geometry',
      content: 'Pythagorean theorem: a^2 + b^2 = c^2 for right triangles.',
      tokenEstimate: 15,
    },
  ];

  const comparisonContext = retrieveConversationDocumentContext(
    'Compare the two uploaded documents and summarize both',
    [doc1, doc2],
    chunks
  );

  assert.match(comparisonContext, /Algebra_Notes\.pdf/);
  assert.match(comparisonContext, /Geometry_Summary\.docx/);
  assert.match(comparisonContext, /Linear equations have degree 1/);
  assert.match(comparisonContext, /Pythagorean theorem/);
  assert.match(comparisonContext, /Page 2 was scanned and rendered visually/);
});

// ---------------------------------------------------------------------------
// 5. Server Chat Validation & Prompt Injection Parity
// ---------------------------------------------------------------------------

test('Phase 7 Server: validates document-only & mixed multimodal payloads and injects Phase 4 PDF/DOCX/Math Vision rules', () => {
  const pngB64 = Buffer.from(buildValidPngBytes()).toString('base64');

  const validated = validateChatRequest({
    chatType: 'mathematics',
    message: '', // document-only prompt must be accepted
    history: [],
    images: [
      {
        fileName: 'diagram.png',
        mimeType: 'image/png',
        data: pngB64,
      },
    ],
    documentContexts: [
      {
        fileName: 'calculus.pdf',
        type: 'pdf',
        pageCount: 3,
        isScannedOrVisual: false,
        content: '--- Page 1 ---\nDerivative of x^2 is 2x.',
      },
      {
        fileName: 'homework.docx',
        type: 'docx',
        pageCount: 1,
        isScannedOrVisual: false,
        content: '# Homework\n| Problem | Answer |\n| --- | --- |\n| d/dx(x^3) | 3x^2 |',
      },
    ],
    conversationRetrievedContext:
      'CONVERSATION ATTACHED DOCUMENT EXCERPTS:\n[Source: prior.pdf — Page 2]\nIntegral of 2x is x^2 + C.',
  });

  assert.equal(validated.ok, true, validated.ok ? '' : validated.error);
  if (!validated.ok) return;

  assert.match(validated.value.systemInstruction, /PDF INTELLIGENCE & EXTRACTION PROTOCOL/);
  assert.match(validated.value.systemInstruction, /WORD DOCUMENT \(\.DOCX\) INTELLIGENCE PROTOCOL/);
  assert.match(validated.value.systemInstruction, /MULTIMODAL & MATHEMATICS VISION PROTOCOL/);
  // No project context leaked for general chat
  assert.doesNotMatch(validated.value.systemInstruction, /ACTIVE PROJECT WORKSPACE INSTRUCTIONS/);
  assert.doesNotMatch(validated.value.systemInstruction, /PROJECT REFERENCE DOCUMENT CONTEXT/);

  const contents = buildGeminiContents(
    validated.value.history,
    validated.value.message,
    validated.value.images,
    validated.value.documentContexts,
    validated.value.conversationRetrievedContext
  );
  assert.equal(contents.length, 1);
  const parts = contents[0].parts;
  assert.ok(parts.some((p) => 'inlineData' in p && p.inlineData.mimeType === 'image/png'));
  assert.ok(parts.some((p) => 'text' in p && p.text.includes('Uploaded PDF Document: calculus.pdf')));
  assert.ok(parts.some((p) => 'text' in p && p.text.includes('Uploaded Microsoft Word Document (.docx): homework.docx')));
  assert.ok(parts.some((p) => 'text' in p && p.text.includes('Integral of 2x is x^2 + C')));
});
