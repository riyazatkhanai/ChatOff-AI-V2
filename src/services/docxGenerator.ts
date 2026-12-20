import { strToU8, zipSync } from 'fflate';
import { parseDocxBytes } from './docxIntelligenceEngine';
import { validateDocumentBytes } from './documentSecurityGuard';
import { convertLatexToOmml } from './mathToOmml';
import {
  DOC_PAGE_SPECS,
  hasRtlCharacters,
  runsToPlainText,
  type CalloutVariant,
  type DocBlock,
  type DocImageData,
  type EducationalDocumentMeta,
  type InlineRun,
  type McqOptionItem,
  type StructuredDocument,
  type TextDirection,
  type TrueFalseItem,
} from './structuredDocument';

/**
 * Premium OpenXML (.docx) Document Generator for CHATOFF AI Web.
 *
 * Features:
 *  - Native Microsoft Word OMML (<m:oMath> and <m:oMathPara>) powered by MathJax 3.2.2
 *    so fractions, roots, matrices, integrals, summations, Greek symbols, superscripts,
 *    subscripts, and multi-line aligned equations open natively & editably in Word.
 *  - Module-specific educational layouts for all 6 Teacher Toolkit modules:
 *    Lesson Plans, Printable Worksheets, Formal Question Papers, Teaching Notes,
 *    Assessment & Evaluation Reports, and Academic Planners.
 *  - Distinct print-friendly typography for Definitions, Worked Examples, Important Notes,
 *    General Instructions, Exam Section Banners, MCQ Grids, Answer Writing Lines,
 *    Tables (<w:tblHeader/> + <w:cantSplit/>), Code Blocks, and Images.
 *  - Orphan-heading prevention (<w:keepNext/>, <w:keepLines/>) and balanced spacing.
 *  - Full Urdu/Arabic RTL (<w:bidi/>, <w:rtl/>, <w:bidiVisual/>) alongside English LTR.
 *  - Mandatory post-generation validation via validateDocumentBytes + parseDocxBytes.
 */

const COLOR_PRIMARY = '059669'; // Emerald accent
const COLOR_NAVY = '0F172A'; // Primary dark ink (crisp print)
const COLOR_MUTED = '475569'; // Secondary ink
const COLOR_BORDER = 'CBD5E1'; // Clean neutral border
const COLOR_BORDER_DARK = '64748B';
const COLOR_MINT_BG = 'ECF7F1';
const COLOR_CODE_BG = 'F1F5F9';
const COLOR_ROW_ALT = 'F8FAFC';
const COLOR_SECTION_BG = 'F1F5F9';

const MARGIN_TWIPS = 1440; // 1 inch
const HEADER_FOOTER_TWIPS = 720; // 0.5 inch

interface EmbeddedImageRel {
  rId: string;
  mediaPath: string;
  targetPath: string;
  extension: 'png' | 'jpeg';
  image: DocImageData;
  docPrId: number;
  widthEmu: number;
  heightEmu: number;
}

const CALLOUT_THEMES: Record<
  CalloutVariant,
  { fill: string; border: string; labelColor: string; textColor: string; italic: boolean }
> = {
  quote: {
    fill: COLOR_MINT_BG,
    border: COLOR_PRIMARY,
    labelColor: COLOR_PRIMARY,
    textColor: COLOR_MUTED,
    italic: true,
  },
  definition: {
    fill: 'F0FDF9',
    border: '0F766E',
    labelColor: '0F766E',
    textColor: COLOR_NAVY,
    italic: false,
  },
  example: {
    fill: 'FFFBEB',
    border: 'B45309',
    labelColor: 'B45309',
    textColor: COLOR_NAVY,
    italic: false,
  },
  note: {
    fill: 'F8FAFC',
    border: '334155',
    labelColor: '334155',
    textColor: COLOR_NAVY,
    italic: false,
  },
  instruction: {
    fill: 'F8FAFC',
    border: COLOR_NAVY,
    labelColor: COLOR_NAVY,
    textColor: COLOR_NAVY,
    italic: false,
  },
  activity: {
    fill: COLOR_MINT_BG,
    border: COLOR_PRIMARY,
    labelColor: COLOR_PRIMARY,
    textColor: COLOR_NAVY,
    italic: false,
  },
  answer_key: {
    fill: 'F1F5F9',
    border: '475569',
    labelColor: '334155',
    textColor: COLOR_NAVY,
    italic: false,
  },
};

function xmlEscape(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const code = input.charCodeAt(i);
    if (ch === '&') {
      out += '&amp;';
    } else if (ch === '<') {
      out += '&lt;';
    } else if (ch === '>') {
      out += '&gt;';
    } else if (ch === '"') {
      out += '&quot;';
    } else if (ch === "'") {
      out += '&apos;';
    } else if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd)
    ) {
      out += ch;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const low = input.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        out += ch + input[i + 1];
        i++;
      }
    }
  }
  return out;
}

function buildContentTypesXml(hasPng: boolean, hasJpeg: boolean): string {
  const imageDefaults = [
    hasPng ? '  <Default Extension="png" ContentType="image/png"/>' : '',
    hasJpeg ? '  <Default Extension="jpeg" ContentType="image/jpeg"/>' : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
${imageDefaults ? imageDefaults + '\n' : ''}  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
}

function buildRootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function buildDocumentRelsXml(imageRels: EmbeddedImageRel[]): string {
  const imageRelXml = imageRels
    .map(
      (rel) =>
        `  <Relationship Id="${rel.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${rel.targetPath}"/>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
${imageRelXml ? imageRelXml + '\n' : ''}</Relationships>`;
}

function buildCorePropsXml(doc: StructuredDocument): string {
  const iso = new Date(doc.createdAt || Date.now()).toISOString();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xmlEscape(doc.title)}</dc:title>
  <dc:creator>CHATOFF AI</dc:creator>
  <cp:lastModifiedBy>CHATOFF AI</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified>
</cp:coreProperties>`;
}

function buildAppPropsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>CHATOFF AI</Application>
</Properties>`;
}

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Noto Naskh Arabic"/>
        <w:color w:val="${COLOR_NAVY}"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="24"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="130" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:keepNext/>
      <w:keepLines/>
      <w:spacing w:before="260" w:after="100"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:bCs/>
      <w:color w:val="${COLOR_PRIMARY}"/>
      <w:sz w:val="32"/>
      <w:szCs w:val="34"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:keepNext/>
      <w:keepLines/>
      <w:spacing w:before="200" w:after="80"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:bCs/>
      <w:color w:val="${COLOR_NAVY}"/>
      <w:sz w:val="26"/>
      <w:szCs w:val="28"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:keepNext/>
      <w:keepLines/>
      <w:spacing w:before="150" w:after="60"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:bCs/>
      <w:color w:val="${COLOR_MUTED}"/>
      <w:sz w:val="23"/>
      <w:szCs w:val="25"/>
    </w:rPr>
  </w:style>
</w:styles>`;
}

function buildNumberingXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="540" w:hanging="270"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Noto Naskh Arabic"/></w:rPr>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="540" w:hanging="270"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;
}

function buildHeaderXml(doc: StructuredDocument): string {
  const shortTitle = doc.title.slice(0, 64);
  const school = doc.templateMeta?.schoolName?.trim();
  const headerLabel = school
    ? `${school.slice(0, 38)}  |  ${shortTitle.slice(0, 40)}`
    : `CHATOFF AI  |  ${shortTitle}`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr>
      <w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="${COLOR_BORDER}"/></w:pBdr>
      <w:jc w:val="right"/>
    </w:pPr>
    <w:r>
      <w:rPr><w:color w:val="${COLOR_MUTED}"/><w:sz w:val="18"/></w:rPr>
      <w:t xml:space="preserve">${xmlEscape(headerLabel)}</w:t>
    </w:r>
  </w:p>
</w:hdr>`;
}

function buildFooterXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr>
      <w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="${COLOR_BORDER}"/></w:pBdr>
      <w:jc w:val="center"/>
    </w:pPr>
    <w:r>
      <w:rPr><w:color w:val="${COLOR_MUTED}"/><w:sz w:val="18"/></w:rPr>
      <w:t xml:space="preserve">Page </w:t>
    </w:r>
    <w:r><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:rPr><w:color w:val="${COLOR_MUTED}"/><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
    <w:r>
      <w:rPr><w:color w:val="${COLOR_MUTED}"/><w:sz w:val="18"/></w:rPr>
      <w:t xml:space="preserve"> of </w:t>
    </w:r>
    <w:r><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:rPr><w:color w:val="${COLOR_MUTED}"/><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:ftr>`;
}

function renderRunXml(
  run: InlineRun,
  options: {
    forceBold?: boolean;
    forceItalic?: boolean;
    colorHex?: string;
    sizeHalfPt?: number;
    paragraphDirection?: TextDirection;
  } = {}
): string {
  // Native Word OMML for inline mathematical expressions!
  if (run.latex && run.latex.trim()) {
    const ommlResult = convertLatexToOmml(run.latex, {
      display: false,
      fallbackText: run.text,
      sizeHalfPt: options.sizeHalfPt,
      colorHex: options.colorHex,
    });
    return ommlResult.omml;
  }

  const text = run.text;
  if (!text) return '';
  const isBold = Boolean(run.bold || options.forceBold);
  const isItalic = Boolean(run.italic || options.forceItalic);
  const isRtlRun =
    options.paragraphDirection === 'rtl' || hasRtlCharacters(text);

  const lines = text.split('\n');
  let out = '<w:r><w:rPr>';
  if (run.code) {
    out += `<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>`;
    out += `<w:shd w:val="clear" w:color="auto" w:fill="${COLOR_MINT_BG}"/>`;
  } else {
    out += `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Noto Naskh Arabic"/>`;
  }
  if (isBold) out += '<w:b/><w:bCs/>';
  if (isItalic) out += '<w:i/><w:iCs/>';
  if (run.underline) out += '<w:u w:val="single"/>';
  if (options.colorHex) out += `<w:color w:val="${options.colorHex}"/>`;
  if (options.sizeHalfPt) {
    out += `<w:sz w:val="${options.sizeHalfPt}"/><w:szCs w:val="${options.sizeHalfPt + 2}"/>`;
  }
  if (isRtlRun) out += '<w:rtl/>';
  out += '</w:rPr>';

  lines.forEach((line, idx) => {
    if (idx > 0) out += '<w:br/>';
    out += `<w:t xml:space="preserve">${xmlEscape(line)}</w:t>`;
  });
  out += '</w:r>';
  return out;
}

function renderParagraphXml(
  runs: InlineRun[],
  options: {
    direction: TextDirection;
    styleId?: string;
    numId?: number;
    forceBold?: boolean;
    forceItalic?: boolean;
    colorHex?: string;
    sizeHalfPt?: number;
    keepNext?: boolean;
    spacingAfter?: number;
  }
): string {
  const isRtl = options.direction === 'rtl';
  let out = '<w:p><w:pPr>';
  if (options.styleId) out += `<w:pStyle w:val="${options.styleId}"/>`;
  if (options.numId) {
    out += `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${options.numId}"/></w:numPr>`;
  }
  if (options.keepNext) out += '<w:keepNext/>';
  if (options.spacingAfter !== undefined) {
    out += `<w:spacing w:after="${options.spacingAfter}" w:line="276" w:lineRule="auto"/>`;
  }
  if (isRtl) {
    out += '<w:bidi/><w:jc w:val="right"/>';
  }
  out += '</w:pPr>';
  for (const run of runs) {
    out += renderRunXml(run, {
      forceBold: options.forceBold,
      forceItalic: options.forceItalic,
      colorHex: options.colorHex,
      sizeHalfPt: options.sizeHalfPt,
      paragraphDirection: options.direction,
    });
  }
  out += '</w:p>';
  return out;
}

// ---------------------------------------------------------------------------
// Module-Specific Document Header Builders
// ---------------------------------------------------------------------------

function renderKeyValGridTable(
  rows: Array<Array<{ label: string; value: string }>>,
  contentWidthTwips: number,
  options: { borderColor?: string; headerFill?: string } = {}
): string {
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const colWidth = Math.floor(contentWidthTwips / colCount);
  const borderColor = options.borderColor ?? COLOR_BORDER;
  const fill = options.headerFill ?? 'F8FAFC';

  let out = '<w:tbl><w:tblPr>';
  out += `<w:tblW w:w="${contentWidthTwips}" w:type="dxa"/>`;
  out += `<w:tblBorders>
    <w:top w:val="single" w:sz="6" w:space="0" w:color="${borderColor}"/>
    <w:left w:val="single" w:sz="6" w:space="0" w:color="${borderColor}"/>
    <w:bottom w:val="single" w:sz="6" w:space="0" w:color="${borderColor}"/>
    <w:right w:val="single" w:sz="6" w:space="0" w:color="${borderColor}"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:insideV w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
  </w:tblBorders>`;
  out += `<w:tblCellMar>
    <w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/>
    <w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/>
  </w:tblCellMar>`;
  out += '</w:tblPr><w:tblGrid>';
  for (let c = 0; c < colCount; c++) {
    out += `<w:gridCol w:w="${colWidth}"/>`;
  }
  out += '</w:tblGrid>';

  for (const row of rows) {
    out += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
    for (let c = 0; c < colCount; c++) {
      const cell = row[c] ?? { label: '', value: '' };
      out += `<w:tc><w:tcPr><w:tcW w:w="${colWidth}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr>`;
      out += '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>';
      if (cell.label) {
        out += renderRunXml(
          { text: `${cell.label}: `, bold: true },
          { forceBold: true, colorHex: COLOR_MUTED, sizeHalfPt: 19 }
        );
      }
      if (cell.value) {
        out += renderRunXml(
          { text: cell.value },
          { colorHex: COLOR_NAVY, sizeHalfPt: 20 }
        );
      }
      out += '</w:p></w:tc>';
    }
    out += '</w:tr>';
  }

  out += '</w:tbl>';
  out += '<w:p><w:pPr><w:spacing w:after="100"/></w:pPr></w:p>';
  return out;
}

function renderDocumentHeaderBlock(
  doc: StructuredDocument,
  contentWidthTwips: number
): string {
  const meta: EducationalDocumentMeta = doc.templateMeta ?? {};
  const titleRtl = hasRtlCharacters(doc.title);

  // 1. Formal Question Paper Header
  if (doc.documentType === 'question_paper_generator') {
    let out = '';
    if (meta.schoolName?.trim()) {
      out += `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>`;
      out += renderRunXml(
        { text: meta.schoolName.trim().toUpperCase(), bold: true },
        { forceBold: true, colorHex: COLOR_NAVY, sizeHalfPt: 28 }
      );
      out += '</w:p>';
    }
    out += `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="50"/></w:pPr>`;
    out += renderRunXml(
      { text: doc.title, bold: true },
      { forceBold: true, colorHex: COLOR_NAVY, sizeHalfPt: 34 }
    );
    out += '</w:p>';

    if (doc.subtitle.trim()) {
      out += `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="120"/></w:pPr>`;
      out += renderRunXml(
        { text: doc.subtitle },
        { colorHex: COLOR_MUTED, sizeHalfPt: 20 }
      );
      out += '</w:p>';
    }

    const metaRows: Array<Array<{ label: string; value: string }>> = [
      [
        { label: 'Class / Grade', value: meta.classGrade || '________________' },
        { label: 'Subject', value: meta.subject || '________________' },
      ],
      [
        { label: 'Time Allowed', value: meta.duration || '________________' },
        { label: 'Maximum Marks', value: meta.maxMarks || '________' },
      ],
    ];
    out += renderKeyValGridTable(metaRows, contentWidthTwips, {
      borderColor: COLOR_BORDER_DARK,
      headerFill: 'F8FAFC',
    });

    // Double rule divider
    out += `<w:p><w:pPr><w:pBdr><w:bottom w:val="double" w:sz="10" w:space="4" w:color="${COLOR_NAVY}"/></w:pBdr><w:spacing w:after="180"/></w:pPr></w:p>`;
    return out;
  }

  // 2. Student-Friendly Printable Worksheet Header
  if (doc.documentType === 'worksheet_generator') {
    let out = '';
    if (meta.schoolName?.trim()) {
      out += `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="30"/></w:pPr>`;
      out += renderRunXml(
        { text: meta.schoolName.trim(), bold: true },
        { forceBold: true, colorHex: COLOR_MUTED, sizeHalfPt: 22 }
      );
      out += '</w:p>';
    }
    out += `<w:p><w:pPr><w:spacing w:after="50"/>${titleRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
    out += renderRunXml(
      { text: doc.title, bold: true },
      {
        forceBold: true,
        colorHex: COLOR_NAVY,
        sizeHalfPt: 36,
        paragraphDirection: titleRtl ? 'rtl' : 'ltr',
      }
    );
    out += '</w:p>';

    if (doc.subtitle.trim()) {
      out += `<w:p><w:pPr><w:spacing w:after="110"/></w:pPr>`;
      out += renderRunXml(
        { text: doc.subtitle },
        { colorHex: COLOR_MUTED, sizeHalfPt: 19 }
      );
      out += '</w:p>';
    }

    const studentRows: Array<Array<{ label: string; value: string }>> = [
      [
        { label: 'Student Name', value: '____________________________' },
        { label: 'Roll No.', value: '____________' },
      ],
      [
        { label: 'Class / Subject', value: [meta.classGrade, meta.subject].filter(Boolean).join(' · ') || '____________________' },
        { label: 'Date / Marks', value: `${meta.date || '____/____/20__'}   |   ____ / ${meta.maxMarks || '____'}` },
      ],
    ];
    out += renderKeyValGridTable(studentRows, contentWidthTwips, {
      borderColor: COLOR_PRIMARY,
      headerFill: 'F4FAF7',
    });
    return out;
  }

  // 3. Lesson Plan / Teaching Assistant / Assessment / Academic Planner Structured Header
  if (
    doc.documentType === 'lesson_plan_creator' ||
    doc.documentType === 'teaching_assistant' ||
    doc.documentType === 'assessment_evaluation' ||
    doc.documentType === 'academic_planner'
  ) {
    let out = '';
    if (meta.schoolName?.trim()) {
      out += `<w:p><w:pPr><w:spacing w:after="30"/></w:pPr>`;
      out += renderRunXml(
        { text: meta.schoolName.trim().toUpperCase(), bold: true },
        { forceBold: true, colorHex: COLOR_PRIMARY, sizeHalfPt: 18 }
      );
      out += '</w:p>';
    }
    out += `<w:p><w:pPr><w:spacing w:after="60"/>${titleRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
    out += renderRunXml(
      { text: doc.title, bold: true },
      {
        forceBold: true,
        colorHex: COLOR_NAVY,
        sizeHalfPt: 38,
        paragraphDirection: titleRtl ? 'rtl' : 'ltr',
      }
    );
    out += '</w:p>';

    if (doc.subtitle.trim()) {
      const subRtl = hasRtlCharacters(doc.subtitle);
      out += `<w:p><w:pPr><w:spacing w:after="120"/>${subRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
      out += renderRunXml(
        { text: doc.subtitle },
        {
          colorHex: COLOR_MUTED,
          sizeHalfPt: 20,
          paragraphDirection: subRtl ? 'rtl' : 'ltr',
        }
      );
      out += '</w:p>';
    }

    const pairs: Array<{ label: string; value: string }> = [];
    if (meta.classGrade) pairs.push({ label: 'Class / Grade', value: meta.classGrade });
    if (meta.subject) pairs.push({ label: 'Subject', value: meta.subject });
    if (meta.topic) pairs.push({ label: 'Topic', value: meta.topic });
    if (meta.duration) pairs.push({ label: 'Duration', value: meta.duration });
    if (meta.maxMarks) pairs.push({ label: 'Max Marks', value: meta.maxMarks });
    if (meta.termOrQuarter) pairs.push({ label: 'Term / Period', value: meta.termOrQuarter });

    if (pairs.length >= 2) {
      const gridRows: Array<Array<{ label: string; value: string }>> = [];
      for (let i = 0; i < pairs.length; i += 2) {
        gridRows.push(
          pairs[i + 1] ? [pairs[i], pairs[i + 1]] : [pairs[i], { label: '', value: '' }]
        );
      }
      out += renderKeyValGridTable(gridRows, contentWidthTwips, {
        borderColor: COLOR_BORDER,
        headerFill: 'F4FAF7',
      });
    } else {
      out += `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="${COLOR_PRIMARY}"/></w:pBdr><w:spacing w:after="180"/></w:pPr></w:p>`;
    }
    return out;
  }

  // 4. Default General CHATOFF AI Header (preserves 100% parity with Phase 8)
  let body = '';
  body += `<w:p><w:pPr><w:spacing w:after="60"/>${titleRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
  body += renderRunXml(
    { text: doc.title, bold: true },
    {
      forceBold: true,
      colorHex: COLOR_NAVY,
      sizeHalfPt: 40,
      paragraphDirection: titleRtl ? 'rtl' : 'ltr',
    }
  );
  body += '</w:p>';

  if (doc.subtitle.trim()) {
    const subRtl = hasRtlCharacters(doc.subtitle);
    body += `<w:p><w:pPr><w:spacing w:after="160"/>${subRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
    body += renderRunXml(
      { text: doc.subtitle },
      {
        colorHex: COLOR_MUTED,
        sizeHalfPt: 20,
        paragraphDirection: subRtl ? 'rtl' : 'ltr',
      }
    );
    body += '</w:p>';
  }

  body += `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="${COLOR_PRIMARY}"/></w:pBdr><w:spacing w:after="200"/></w:pPr></w:p>`;
  return body;
}

// ---------------------------------------------------------------------------
// Block Renderers (Tables, Section Banners, MCQs, Answer Lines, Math, Callouts)
// ---------------------------------------------------------------------------

function renderSectionBannerXml(
  block: Extract<DocBlock, { type: 'sectionBanner' }>,
  contentWidthTwips: number
): string {
  const isRtl = block.direction === 'rtl';
  const leftW = block.marksLabel ? Math.floor(contentWidthTwips * 0.78) : contentWidthTwips;
  const rightW = contentWidthTwips - leftW;

  let out = '<w:tbl><w:tblPr>';
  out += `<w:tblW w:w="${contentWidthTwips}" w:type="dxa"/>`;
  out += `<w:tblBorders>
    <w:top w:val="single" w:sz="6" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:left w:val="single" w:sz="18" w:space="0" w:color="${COLOR_PRIMARY}"/>
    <w:bottom w:val="single" w:sz="6" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:right w:val="single" w:sz="6" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:insideH w:val="none"/><w:insideV w:val="none"/>
  </w:tblBorders>`;
  out += `<w:tblCellMar>
    <w:top w:w="90" w:type="dxa"/><w:left w:w="140" w:type="dxa"/>
    <w:bottom w:w="90" w:type="dxa"/><w:right w:w="140" w:type="dxa"/>
  </w:tblCellMar>`;
  out += '</w:tblPr><w:tblGrid>';
  out += `<w:gridCol w:w="${leftW}"/>`;
  if (block.marksLabel) out += `<w:gridCol w:w="${rightW}"/>`;
  out += '</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>';

  out += `<w:tc><w:tcPr><w:tcW w:w="${leftW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${COLOR_SECTION_BG}"/></w:tcPr>`;
  out += `<w:p><w:pPr><w:keepNext/><w:spacing w:after="0"/>${isRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
  out += renderRunXml(
    { text: block.title, bold: true },
    { forceBold: true, colorHex: COLOR_NAVY, sizeHalfPt: 24, paragraphDirection: block.direction }
  );
  out += '</w:p></w:tc>';

  if (block.marksLabel) {
    out += `<w:tc><w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${COLOR_SECTION_BG}"/></w:tcPr>`;
    out += `<w:p><w:pPr><w:keepNext/><w:jc w:val="right"/><w:spacing w:after="0"/></w:pPr>`;
    out += renderRunXml(
      { text: `[${block.marksLabel}]`, bold: true },
      { forceBold: true, colorHex: COLOR_PRIMARY, sizeHalfPt: 21 }
    );
    out += '</w:p></w:tc>';
  }

  out += '</w:tr></w:tbl>';
  out += '<w:p><w:pPr><w:keepNext/><w:spacing w:after="80"/></w:pPr></w:p>';
  return out;
}

function renderMcqOptionsXml(
  options: McqOptionItem[],
  contentWidthTwips: number
): string {
  // Use compact 2-column borderless grid if all options are concise (<= 38 chars)
  const canUseTwoCol =
    options.length >= 2 &&
    options.length <= 6 &&
    options.every((opt) => runsToPlainText(opt.runs).length <= 38);

  if (!canUseTwoCol) {
    let out = '';
    for (const opt of options) {
      const isRtl = opt.direction === 'rtl';
      out += `<w:p><w:pPr><w:ind w:left="420"/><w:spacing w:after="70"/>${isRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
      out += renderRunXml(
        { text: `(${opt.label}) `, bold: true },
        { forceBold: true, colorHex: COLOR_NAVY, sizeHalfPt: 21 }
      );
      for (const run of opt.runs) {
        out += renderRunXml(run, { sizeHalfPt: 21, paragraphDirection: opt.direction });
      }
      out += '</w:p>';
    }
    out += '<w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>';
    return out;
  }

  const indentTwips = 320;
  const usableW = contentWidthTwips - indentTwips;
  const colW = Math.floor(usableW / 2);

  let out = '<w:tbl><w:tblPr>';
  out += `<w:tblW w:w="${usableW}" w:type="dxa"/>`;
  out += `<w:tblInd w:w="${indentTwips}" w:type="dxa"/>`;
  out += `<w:tblBorders>
    <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/>
    <w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>
  </w:tblBorders>`;
  out += `<w:tblCellMar>
    <w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/>
    <w:bottom w:w="50" w:type="dxa"/><w:right w:w="100" w:type="dxa"/>
  </w:tblCellMar>`;
  out += `</w:tblPr><w:tblGrid><w:gridCol w:w="${colW}"/><w:gridCol w:w="${colW}"/></w:tblGrid>`;

  for (let i = 0; i < options.length; i += 2) {
    out += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
    for (let c = 0; c < 2; c++) {
      const opt = options[i + c];
      out += `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>`;
      if (opt) {
        const isRtl = opt.direction === 'rtl';
        out += `<w:p><w:pPr><w:spacing w:after="0"/>${isRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
        out += renderRunXml(
          { text: `(${opt.label}) `, bold: true },
          { forceBold: true, colorHex: COLOR_NAVY, sizeHalfPt: 21 }
        );
        for (const run of opt.runs) {
          out += renderRunXml(run, { sizeHalfPt: 21, paragraphDirection: opt.direction });
        }
        out += '</w:p>';
      } else {
        out += '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>';
      }
      out += '</w:tc>';
    }
    out += '</w:tr>';
  }

  out += '</w:tbl>';
  out += '<w:p><w:pPr><w:spacing w:after="80"/></w:pPr></w:p>';
  return out;
}

function renderAnswerLinesXml(lineCount: number, promptLabel?: string): string {
  let out = '';
  if (promptLabel) {
    out += `<w:p><w:pPr><w:keepNext/><w:spacing w:before="60" w:after="40"/></w:pPr>`;
    out += renderRunXml(
      { text: promptLabel, bold: true },
      { forceBold: true, colorHex: COLOR_MUTED, sizeHalfPt: 19 }
    );
    out += '</w:p>';
  }
  const safeCount = Math.min(Math.max(1, lineCount), 10);
  for (let i = 0; i < safeCount; i++) {
    out += `<w:p><w:pPr>
      <w:pBdr><w:bottom w:val="dotted" w:sz="6" w:space="2" w:color="${COLOR_BORDER_DARK}"/></w:pBdr>
      <w:spacing w:before="140" w:after="100"/>
    </w:pPr></w:p>`;
  }
  return out;
}

function renderTrueFalseListXml(
  items: TrueFalseItem[],
  contentWidthTwips: number
): string {
  const rightW = 2400; // ~1.67 in for "[ ] True   [ ] False"
  const leftW = Math.max(contentWidthTwips - rightW, 4200);

  let out = '<w:tbl><w:tblPr>';
  out += `<w:tblW w:w="${contentWidthTwips}" w:type="dxa"/>`;
  out += `<w:tblBorders>
    <w:top w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:left w:val="none"/>
    <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:right w:val="none"/>
    <w:insideH w:val="dotted" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:insideV w:val="none"/>
  </w:tblBorders>`;
  out += `<w:tblCellMar>
    <w:top w:w="80" w:type="dxa"/><w:left w:w="90" w:type="dxa"/>
    <w:bottom w:w="80" w:type="dxa"/><w:right w:w="90" w:type="dxa"/>
  </w:tblCellMar>`;
  out += `</w:tblPr><w:tblGrid><w:gridCol w:w="${leftW}"/><w:gridCol w:w="${rightW}"/></w:tblGrid>`;

  items.forEach((item, idx) => {
    const fill = idx % 2 === 1 ? COLOR_ROW_ALT : 'FFFFFF';
    const isRtl = item.direction === 'rtl';
    out += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
    out += `<w:tc><w:tcPr><w:tcW w:w="${leftW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr>`;
    out += `<w:p><w:pPr><w:spacing w:after="0" w:line="260" w:lineRule="auto"/>${isRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
    out += renderRunXml(
      { text: `${item.marker} `, bold: true },
      { forceBold: true, colorHex: COLOR_PRIMARY, sizeHalfPt: 21 }
    );
    for (const run of item.runs) {
      out += renderRunXml(run, { sizeHalfPt: 21, paragraphDirection: item.direction });
    }
    out += '</w:p></w:tc>';

    out += `<w:tc><w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/><w:vAlign w:val="center"/></w:tcPr>`;
    out += `<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="0"/></w:pPr>`;
    out += renderRunXml(
      { text: '☐ True    ☐ False' },
      { colorHex: COLOR_NAVY, sizeHalfPt: 20 }
    );
    out += '</w:p></w:tc>';
    out += '</w:tr>';
  });

  out += '</w:tbl>';
  out += '<w:p><w:pPr><w:spacing w:after="90"/></w:pPr></w:p>';
  return out;
}

function renderDiagramBoxXml(
  block: Extract<DocBlock, { type: 'diagramBox' }>,
  contentWidthTwips: number
): string {
  const sketchHeightTwips = Math.min(Math.max(block.heightLines, 4), 10) * 340;
  const isRtl = block.direction === 'rtl';

  let out = '<w:tbl><w:tblPr>';
  out += `<w:tblW w:w="${contentWidthTwips}" w:type="dxa"/>`;
  out += `<w:tblBorders>
    <w:top w:val="single" w:sz="8" w:space="0" w:color="${COLOR_BORDER_DARK}"/>
    <w:left w:val="single" w:sz="8" w:space="0" w:color="${COLOR_BORDER_DARK}"/>
    <w:bottom w:val="single" w:sz="8" w:space="0" w:color="${COLOR_BORDER_DARK}"/>
    <w:right w:val="single" w:sz="8" w:space="0" w:color="${COLOR_BORDER_DARK}"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:insideV w:val="none"/>
  </w:tblBorders>`;
  out += `<w:tblCellMar>
    <w:top w:w="90" w:type="dxa"/><w:left w:w="150" w:type="dxa"/>
    <w:bottom w:w="90" w:type="dxa"/><w:right w:w="150" w:type="dxa"/>
  </w:tblCellMar>`;
  out += `</w:tblPr><w:tblGrid><w:gridCol w:w="${contentWidthTwips}"/></w:tblGrid>`;

  // Header strip
  out += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
  out += `<w:tc><w:tcPr><w:tcW w:w="${contentWidthTwips}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${COLOR_SECTION_BG}"/></w:tcPr>`;
  out += `<w:p><w:pPr><w:keepNext/><w:spacing w:after="0"/>${isRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
  out += renderRunXml(
    { text: block.title.toUpperCase(), bold: true },
    { forceBold: true, colorHex: COLOR_PRIMARY, sizeHalfPt: 18 }
  );
  if (block.instructions && block.instructions.length > 0) {
    out += renderRunXml({ text: '  —  ' }, { colorHex: COLOR_MUTED, sizeHalfPt: 19 });
    for (const run of block.instructions) {
      out += renderRunXml(run, {
        colorHex: COLOR_NAVY,
        sizeHalfPt: 19,
        paragraphDirection: block.direction,
      });
    }
  }
  out += '</w:p></w:tc></w:tr>';

  // Open sketch / diagram drawing area
  out += `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${sketchHeightTwips}" w:hRule="atLeast"/></w:trPr>`;
  out += `<w:tc><w:tcPr><w:tcW w:w="${contentWidthTwips}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/></w:tcPr>`;
  out += '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p></w:tc></w:tr>';

  out += '</w:tbl>';
  out += '<w:p><w:pPr><w:spacing w:after="100"/></w:pPr></w:p>';
  return out;
}

function renderTableXml(
  block: Extract<DocBlock, { type: 'table' }>,
  contentWidthTwips: number
): string {
  // For 2-column Match-the-Following tables, insert a clean centered "Match" answer column
  const expandMatching = block.isMatchingTable && block.headers.length === 2;
  const effectiveHeaders = expandMatching
    ? [block.headers[0], [{ text: 'Match', bold: true }], block.headers[1]]
    : block.headers;
  const effectiveRows = expandMatching
    ? block.rows.map((r) => [r[0] ?? [{ text: '' }], [{ text: '(    )' }], r[1] ?? [{ text: '' }]])
    : block.rows;

  const colCount = Math.max(
    effectiveHeaders.length,
    effectiveRows.reduce((max, row) => Math.max(max, row.length), 0),
    1
  );
  const colWidths: number[] = expandMatching
    ? [
        Math.floor(contentWidthTwips * 0.43),
        Math.floor(contentWidthTwips * 0.14),
        contentWidthTwips -
          Math.floor(contentWidthTwips * 0.43) -
          Math.floor(contentWidthTwips * 0.14),
      ]
    : Array.from({ length: colCount }, () =>
        Math.max(Math.floor(contentWidthTwips / colCount), 900)
      );
  const isRtl = block.direction === 'rtl';

  let out = '<w:tbl><w:tblPr>';
  out += `<w:tblW w:w="${contentWidthTwips}" w:type="dxa"/>`;
  if (isRtl) out += '<w:bidiVisual/>';
  out += `<w:tblBorders>
    <w:top w:val="single" w:sz="6" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:left w:val="single" w:sz="6" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:bottom w:val="single" w:sz="6" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:right w:val="single" w:sz="6" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
    <w:insideV w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDER}"/>
  </w:tblBorders>`;
  out += `<w:tblCellMar>
    <w:top w:w="100" w:type="dxa"/>
    <w:left w:w="130" w:type="dxa"/>
    <w:bottom w:w="100" w:type="dxa"/>
    <w:right w:w="130" w:type="dxa"/>
  </w:tblCellMar>`;
  out += '</w:tblPr><w:tblGrid>';
  for (let c = 0; c < colCount; c++) {
    out += `<w:gridCol w:w="${colWidths[c]}"/>`;
  }
  out += '</w:tblGrid>';

  // Header row (repeats across Word page breaks via <w:tblHeader/>)
  if (effectiveHeaders.length > 0) {
    out += '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>';
    for (let c = 0; c < colCount; c++) {
      const cellRuns = effectiveHeaders[c] ?? [{ text: '' }];
      const cellText = runsToPlainText(cellRuns);
      const cellRtl = isRtl || hasRtlCharacters(cellText);
      const isCenterMatchCol = expandMatching && c === 1;
      out += `<w:tc><w:tcPr><w:tcW w:w="${colWidths[c]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${COLOR_PRIMARY}"/></w:tcPr>`;
      out += `<w:p><w:pPr><w:spacing w:after="0"/>${isCenterMatchCol ? '<w:jc w:val="center"/>' : cellRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
      for (const run of cellRuns) {
        out += renderRunXml(run, {
          forceBold: true,
          colorHex: 'FFFFFF',
          sizeHalfPt: 20,
          paragraphDirection: cellRtl ? 'rtl' : 'ltr',
        });
      }
      out += '</w:p></w:tc>';
    }
    out += '</w:tr>';
  }

  // Body rows
  effectiveRows.forEach((row, rIdx) => {
    const fill = rIdx % 2 === 1 ? COLOR_ROW_ALT : 'FFFFFF';
    out += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
    for (let c = 0; c < colCount; c++) {
      const cellRuns = row[c] ?? [{ text: '' }];
      const cellText = runsToPlainText(cellRuns);
      const cellRtl = isRtl || hasRtlCharacters(cellText);
      const isCenterMatchCol = expandMatching && c === 1;
      out += `<w:tc><w:tcPr><w:tcW w:w="${colWidths[c]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr>`;
      out += `<w:p><w:pPr><w:spacing w:after="0"/>${isCenterMatchCol ? '<w:jc w:val="center"/>' : cellRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}</w:pPr>`;
      for (const run of cellRuns) {
        out += renderRunXml(run, {
          sizeHalfPt: 20,
          colorHex: isCenterMatchCol ? COLOR_MUTED : undefined,
          paragraphDirection: cellRtl ? 'rtl' : 'ltr',
        });
      }
      out += '</w:p></w:tc>';
    }
    out += '</w:tr>';
  });

  out += '</w:tbl>';
  out += '<w:p><w:pPr><w:spacing w:after="80"/></w:pPr></w:p>';
  return out;
}

function renderMathBlockXml(block: Extract<DocBlock, { type: 'mathBlock' }>): string {
  const sourceLatex = (block.latex ?? block.expression).trim();
  const ommlResult = convertLatexToOmml(sourceLatex, {
    display: true,
    fallbackText: block.expression,
    sizeHalfPt: 24,
    colorHex: COLOR_NAVY,
  });

  return `<w:p><w:pPr>
    <w:keepLines/>
    <w:shd w:val="clear" w:color="auto" w:fill="${COLOR_MINT_BG}"/>
    <w:pBdr>
      <w:top w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
      <w:left w:val="single" w:sz="18" w:space="10" w:color="${COLOR_PRIMARY}"/>
      <w:bottom w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
      <w:right w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
    </w:pBdr>
    <w:ind w:left="180" w:right="180"/>
    <w:spacing w:before="120" w:after="160"/>
    <w:jc w:val="center"/>
  </w:pPr>${ommlResult.omml}</w:p>`;
}

function renderCodeBlockXml(language: string, code: string): string {
  let out = `<w:p><w:pPr>
    <w:shd w:val="clear" w:color="auto" w:fill="${COLOR_CODE_BG}"/>
    <w:pBdr>
      <w:top w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
      <w:left w:val="single" w:sz="16" w:space="10" w:color="${COLOR_PRIMARY}"/>
      <w:bottom w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
      <w:right w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
    </w:pBdr>
    <w:ind w:left="140" w:right="140"/>
    <w:spacing w:before="100" w:after="140" w:line="240" w:lineRule="auto"/>
  </w:pPr>`;
  if (language.trim()) {
    out += `<w:r><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:b/><w:color w:val="${COLOR_PRIMARY}"/><w:sz w:val="18"/></w:rPr>`;
    out += `<w:t>${xmlEscape(language.trim().toUpperCase())}</w:t><w:br/></w:r>`;
  }
  out += `<w:r><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:color w:val="${COLOR_NAVY}"/><w:sz w:val="19"/></w:rPr>`;
  const codeLines = code.split('\n');
  codeLines.forEach((line, idx) => {
    if (idx > 0) out += '<w:br/>';
    out += `<w:t xml:space="preserve">${xmlEscape(line)}</w:t>`;
  });
  out += '</w:r></w:p>';
  return out;
}

function renderQuoteBlockXml(
  block: Extract<DocBlock, { type: 'quoteBlock' }>
): string {
  const variant: CalloutVariant = block.variant ?? 'quote';
  const theme = CALLOUT_THEMES[variant];
  const isRtl = block.direction === 'rtl';

  let out = `<w:p><w:pPr>
    <w:keepLines/>
    <w:shd w:val="clear" w:color="auto" w:fill="${theme.fill}"/>
    <w:pBdr>
      <w:top w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
      <w:${isRtl ? 'right' : 'left'} w:val="single" w:sz="22" w:space="10" w:color="${theme.border}"/>
      <w:bottom w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
      <w:${isRtl ? 'left' : 'right'} w:val="single" w:sz="4" w:space="6" w:color="${COLOR_BORDER}"/>
    </w:pBdr>
    <w:ind w:left="200" w:right="180"/>
    <w:spacing w:before="100" w:after="140" w:line="276" w:lineRule="auto"/>
    ${isRtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}
  </w:pPr>`;

  if (block.label) {
    out += renderRunXml(
      { text: `${block.label.toUpperCase()}: `, bold: true },
      {
        forceBold: true,
        colorHex: theme.labelColor,
        sizeHalfPt: 20,
        paragraphDirection: block.direction,
      }
    );
  }

  for (const run of block.runs) {
    out += renderRunXml(run, {
      forceItalic: theme.italic,
      colorHex: theme.textColor,
      paragraphDirection: block.direction,
    });
  }
  out += '</w:p>';
  return out;
}

function renderHorizontalRuleXml(): string {
  return `<w:p><w:pPr>
    <w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${COLOR_BORDER}"/></w:pBdr>
    <w:spacing w:before="80" w:after="160"/>
  </w:pPr></w:p>`;
}

function renderImageBlockXml(rel: EmbeddedImageRel): string {
  const safeName = xmlEscape(rel.image.fileName || `image-${rel.docPrId}`);
  const captionXml = rel.image.caption
    ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="40" w:after="160"/></w:pPr><w:r><w:rPr><w:i/><w:color w:val="${COLOR_MUTED}"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEscape(rel.image.caption)}</w:t></w:r></w:p>`
    : '';

  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="60"/></w:pPr><w:r><w:drawing>
  <wp:inline distT="0" distB="0" distL="0" distR="0"
    xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
    xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <wp:extent cx="${rel.widthEmu}" cy="${rel.heightEmu}"/>
    <wp:docPr id="${rel.docPrId}" name="${safeName}"/>
    <a:graphic>
      <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
        <pic:pic>
          <pic:nvPicPr>
            <pic:cNvPr id="${rel.docPrId}" name="${safeName}"/>
            <pic:cNvPicPr/>
          </pic:nvPicPr>
          <pic:blipFill>
            <a:blip r:embed="${rel.rId}"/>
            <a:stretch><a:fillRect/></a:stretch>
          </pic:blipFill>
          <pic:spPr>
            <a:xfrm><a:off x="0" y="0"/><a:ext cx="${rel.widthEmu}" cy="${rel.heightEmu}"/></a:xfrm>
            <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          </pic:spPr>
        </pic:pic>
      </a:graphicData>
    </a:graphic>
  </wp:inline>
</w:drawing></w:r></w:p>${captionXml}`;
}

function computeImageEmu(
  image: DocImageData,
  contentWidthTwips: number
): { widthEmu: number; heightEmu: number } {
  const maxWidthEmu = Math.floor(contentWidthTwips * 635 * 0.85);
  const maxHeightEmu = Math.floor(4.5 * 914400);
  const srcW = image.width && image.width > 0 ? image.width : 800;
  const srcH = image.height && image.height > 0 ? image.height : 500;
  const pxToEmu = 9525; // 96 DPI

  let w = srcW * pxToEmu;
  let h = srcH * pxToEmu;
  if (w > maxWidthEmu) {
    const scale = maxWidthEmu / w;
    w = maxWidthEmu;
    h = Math.floor(h * scale);
  }
  if (h > maxHeightEmu) {
    const scale = maxHeightEmu / h;
    h = maxHeightEmu;
    w = Math.floor(w * scale);
  }
  return {
    widthEmu: Math.max(w, 914400),
    heightEmu: Math.max(h, 571500),
  };
}

function buildDocumentXml(
  doc: StructuredDocument,
  imageRelByBlockIndex: Map<number, EmbeddedImageRel>
): string {
  const pageSpec = DOC_PAGE_SPECS[doc.pageSize];
  const contentWidthTwips = pageSpec.docxWidthTwips - MARGIN_TWIPS * 2;

  let body = renderDocumentHeaderBlock(doc, contentWidthTwips);

  doc.blocks.forEach((block, idx) => {
    switch (block.type) {
      case 'heading': {
        const styleId = `Heading${block.level}`;
        body += renderParagraphXml(block.runs, {
          direction: block.direction,
          styleId,
          keepNext: true,
        });
        break;
      }
      case 'sectionBanner': {
        body += renderSectionBannerXml(block, contentWidthTwips);
        break;
      }
      case 'paragraph': {
        body += renderParagraphXml(block.runs, {
          direction: block.direction,
        });
        break;
      }
      case 'bulletList': {
        for (const item of block.items) {
          body += renderParagraphXml(item.runs, {
            direction: item.direction,
            numId: 1,
            spacingAfter: 80,
          });
        }
        break;
      }
      case 'numberedList': {
        for (const item of block.items) {
          const hasExplicitFormatting =
            Boolean(item.marksLabel) || Boolean(item.indentLevel && item.indentLevel > 0);
          if (!hasExplicitFormatting) {
            body += renderParagraphXml(item.runs, {
              direction: item.direction,
              numId: 2,
              spacingAfter: 90,
            });
          } else {
            const isRtl = item.direction === 'rtl';
            const leftInd = item.indentLevel && item.indentLevel > 0 ? 780 : 420;
            const hanging = item.indentLevel && item.indentLevel > 0 ? 300 : 300;
            body += '<w:p><w:pPr>';
            body += `<w:ind w:left="${leftInd}" w:hanging="${hanging}"/>`;
            if (item.marksLabel) {
              body += `<w:tabs><w:tab w:val="right" w:pos="${contentWidthTwips}"/></w:tabs>`;
            }
            body += `<w:spacing w:after="90" w:line="276" w:lineRule="auto"/>`;
            if (isRtl) body += '<w:bidi/><w:jc w:val="right"/>';
            body += '</w:pPr>';
            if (item.marker) {
              body += renderRunXml(
                { text: `${item.marker} `, bold: true },
                { forceBold: true, colorHex: COLOR_PRIMARY, sizeHalfPt: 21 }
              );
            }
            for (const run of item.runs) {
              body += renderRunXml(run, { paragraphDirection: item.direction });
            }
            if (item.marksLabel) {
              body += '<w:r><w:tab/></w:r>';
              body += renderRunXml(
                { text: item.marksLabel, bold: true },
                { forceBold: true, colorHex: COLOR_PRIMARY, sizeHalfPt: 20 }
              );
            }
            body += '</w:p>';
          }
        }
        break;
      }
      case 'mcqOptions': {
        body += renderMcqOptionsXml(block.options, contentWidthTwips);
        break;
      }
      case 'trueFalseList': {
        body += renderTrueFalseListXml(block.items, contentWidthTwips);
        break;
      }
      case 'diagramBox': {
        body += renderDiagramBoxXml(block, contentWidthTwips);
        break;
      }
      case 'answerLines': {
        body += renderAnswerLinesXml(block.lineCount, block.promptLabel);
        break;
      }
      case 'table': {
        body += renderTableXml(block, contentWidthTwips);
        break;
      }
      case 'mathBlock': {
        body += renderMathBlockXml(block);
        break;
      }
      case 'codeBlock': {
        body += renderCodeBlockXml(block.language, block.code);
        break;
      }
      case 'quoteBlock': {
        body += renderQuoteBlockXml(block);
        break;
      }
      case 'horizontalRule': {
        body += renderHorizontalRuleXml();
        break;
      }
      case 'image': {
        const rel = imageRelByBlockIndex.get(idx);
        if (rel) {
          body += renderImageBlockXml(rel);
        }
        break;
      }
      case 'pageBreak': {
        body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        break;
      }
    }
  });

  // Page section properties (A4 or US Letter + 1-inch margins + header/footer refs)
  body += `<w:sectPr>
    <w:headerReference w:type="default" r:id="rId3"/>
    <w:footerReference w:type="default" r:id="rId4"/>
    <w:pgSz w:w="${pageSpec.docxWidthTwips}" w:h="${pageSpec.docxHeightTwips}"/>
    <w:pgMar w:top="${MARGIN_TWIPS}" w:right="${MARGIN_TWIPS}" w:bottom="${MARGIN_TWIPS}" w:left="${MARGIN_TWIPS}" w:header="${HEADER_FOOTER_TWIPS}" w:footer="${HEADER_FOOTER_TWIPS}" w:gutter="0"/>
  </w:sectPr>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
  <w:body>
${body}
  </w:body>
</w:document>`;
}

export interface GeneratedDocxResult {
  bytes: Uint8Array;
  byteLength: number;
  extractedSectionCount: number;
  extractedTableCount: number;
  embeddedImageCount: number;
  mathExpressionsCount: number;
}

/**
 * Generates a real, editable Microsoft Word (.docx) file locally in memory with native
 * Word OMML equations and validates the generated OOXML archive using independent validators.
 */
export function generateDocxBytes(doc: StructuredDocument): GeneratedDocxResult {
  const pageSpec = DOC_PAGE_SPECS[doc.pageSize];
  const contentWidthTwips = pageSpec.docxWidthTwips - MARGIN_TWIPS * 2;

  // Prepare embedded image relationships
  const imageRels: EmbeddedImageRel[] = [];
  const imageRelByBlockIndex = new Map<number, EmbeddedImageRel>();
  let hasPng = false;
  let hasJpeg = false;

  doc.blocks.forEach((block, idx) => {
    if (block.type !== 'image') return;
    const seq = imageRels.length + 1;
    const ext: 'png' | 'jpeg' = block.image.mimeType === 'image/png' ? 'png' : 'jpeg';
    if (ext === 'png') hasPng = true;
    else hasJpeg = true;
    const { widthEmu, heightEmu } = computeImageEmu(block.image, contentWidthTwips);
    const rel: EmbeddedImageRel = {
      rId: `rIdImg${seq}`,
      mediaPath: `word/media/image${seq}.${ext}`,
      targetPath: `media/image${seq}.${ext}`,
      extension: ext,
      image: block.image,
      docPrId: 100 + seq,
      widthEmu,
      heightEmu,
    };
    imageRels.push(rel);
    imageRelByBlockIndex.set(idx, rel);
  });

  const zipEntries: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(buildContentTypesXml(hasPng, hasJpeg)),
    '_rels/.rels': strToU8(buildRootRelsXml()),
    'docProps/core.xml': strToU8(buildCorePropsXml(doc)),
    'docProps/app.xml': strToU8(buildAppPropsXml()),
    'word/_rels/document.xml.rels': strToU8(buildDocumentRelsXml(imageRels)),
    'word/styles.xml': strToU8(buildStylesXml()),
    'word/numbering.xml': strToU8(buildNumberingXml()),
    'word/header1.xml': strToU8(buildHeaderXml(doc)),
    'word/footer1.xml': strToU8(buildFooterXml()),
    'word/document.xml': strToU8(buildDocumentXml(doc, imageRelByBlockIndex)),
  };

  for (const rel of imageRels) {
    zipEntries[rel.mediaPath] = rel.image.bytes;
  }

  const docxBytes = zipSync(zipEntries, { level: 6 });

  // Mandatory post-generation validation (mirrors Android DocxGenerator.kt)
  const securityCheck = validateDocumentBytes(docxBytes, {
    fileName: 'export.docx',
    declaredMimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  if (!securityCheck.ok) {
    throw new Error(`Generated Word document failed integrity validation: ${securityCheck.error}`);
  }

  const parsed = parseDocxBytes(docxBytes);
  if (!parsed.extractedMarkdown.trim()) {
    throw new Error('Generated Word document contained no readable text.');
  }

  return {
    bytes: docxBytes,
    byteLength: docxBytes.byteLength,
    extractedSectionCount: parsed.sections.length,
    extractedTableCount: parsed.tablesCount,
    embeddedImageCount: parsed.embeddedImages.length,
    mathExpressionsCount: parsed.mathExpressionsCount,
  };
}
