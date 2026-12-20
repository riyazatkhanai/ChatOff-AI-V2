import {
  inspectAndExtractDocxZipSafely,
  isSafeHyperlink,
} from './documentSecurityGuard.ts';
import { validateImageBytes } from './imageSecurityGuard.ts';

/**
 * Pure TypeScript OOXML (.docx) Intelligence Engine.
 * Ported from Android DocxParser.kt:
 * - Safe ZIP extraction with bomb, ratio, entry-count, macro, and path traversal checks.
 * - Strict zero-XXE XML parser (disallows DOCTYPE/ENTITY, validates balanced XML).
 * - Extracts headings, paragraphs, bold/italic cues, ordered/bulleted lists,
 *   Markdown tables, OMML math equations, safe external hyperlinks, headers/footers,
 *   and validated embedded images while preserving exact document order and RTL/LTR text.
 */

export interface DocxEmbeddedImage {
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: Uint8Array;
}

export interface DocxSection {
  title: string;
  content: string;
  approximatePage: number;
}

export interface ParsedDocxDocument {
  extractedMarkdown: string;
  headers: string[];
  footers: string[];
  tablesCount: number;
  mathExpressionsCount: number;
  embeddedImages: DocxEmbeddedImage[];
  sections: DocxSection[];
  estimatedPageCount: number;
}

interface XmlElementNode {
  kind: 'element';
  name: string; // local name (namespace prefix stripped)
  rawName: string;
  attrs: Record<string, string>; // local attribute names -> decoded values
  children: XmlNode[];
}

interface XmlTextNode {
  kind: 'text';
  text: string;
}

type XmlNode = XmlElementNode | XmlTextNode;

const MAX_XML_NODES = 120_000;

function decodeXmlEntities(raw: string): string {
  if (!raw.includes('&')) return raw;
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_m, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const codePoint = entity.startsWith('#x')
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
        if (Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
          try {
            return String.fromCodePoint(codePoint);
          } catch {
            return '';
          }
        }
        return '';
      }
    }
  });
}

function localName(qualified: string): string {
  const colonIdx = qualified.indexOf(':');
  return colonIdx >= 0 ? qualified.slice(colonIdx + 1) : qualified;
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const key = localName(match[1]);
    const val = decodeXmlEntities(match[2] ?? match[3] ?? '');
    attrs[key] = val;
  }
  return attrs;
}

/**
 * Strict, non-validating XML parser that blocks DOCTYPE/ENTITY (zero XXE risk)
 * and rejects malformed/unclosed XML structures.
 */
export function parseXmlSafely(xmlBytes: Uint8Array): XmlElementNode {
  const xml = new TextDecoder('utf-8', { fatal: false })
    .decode(xmlBytes)
    .replace(/^\uFEFF/, '');

  const lowerHead = xml.slice(0, 4096).toLowerCase();
  if (lowerHead.includes('<!doctype') || lowerHead.includes('<!entity')) {
    throw new Error('Disallowed XML DOCTYPE or ENTITY declaration found in DOCX.');
  }

  const rootWrapper: XmlElementNode = {
    kind: 'element',
    name: '__root__',
    rawName: '__root__',
    attrs: {},
    children: [],
  };
  const stack: XmlElementNode[] = [rootWrapper];
  let nodeCount = 0;
  let pos = 0;
  const len = xml.length;

  while (pos < len) {
    const lt = xml.indexOf('<', pos);
    if (lt === -1) {
      const trailing = xml.slice(pos);
      if (trailing.length > 0 && stack.length > 1) {
        stack[stack.length - 1].children.push({
          kind: 'text',
          text: decodeXmlEntities(trailing),
        });
      }
      break;
    }

    if (lt > pos) {
      const textChunk = xml.slice(pos, lt);
      if (stack.length > 1) {
        stack[stack.length - 1].children.push({
          kind: 'text',
          text: decodeXmlEntities(textChunk),
        });
      }
    }

    // Comment <!-- ... -->
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      if (end === -1) throw new Error('Malformed XML: unclosed comment.');
      pos = end + 3;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      if (end === -1) throw new Error('Malformed XML: unclosed CDATA section.');
      if (stack.length > 1) {
        stack[stack.length - 1].children.push({
          kind: 'text',
          text: xml.slice(lt + 9, end),
        });
      }
      pos = end + 3;
      continue;
    }

    // Processing instruction <? ... ?>
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      if (end === -1) throw new Error('Malformed XML: unclosed processing instruction.');
      pos = end + 2;
      continue;
    }

    // Disallow any <! declarations mid-file
    if (xml.startsWith('<!', lt)) {
      throw new Error('Disallowed XML declaration found in DOCX.');
    }

    // Find closing '>' outside quoted attribute values
    let gt = lt + 1;
    let inQuote: string | null = null;
    while (gt < len) {
      const ch = xml[gt];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === '>') {
        break;
      }
      gt += 1;
    }
    if (gt >= len || xml[gt] !== '>') {
      throw new Error('Malformed XML: unclosed tag.');
    }

    const inside = xml.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (!inside) throw new Error('Malformed XML: empty tag.');

    // Closing tag </name>
    if (inside.startsWith('/')) {
      const closeRaw = inside.slice(1).trim();
      const top = stack[stack.length - 1];
      if (stack.length <= 1 || top.rawName !== closeRaw) {
        throw new Error(`Malformed XML: mismatched closing tag </${closeRaw}>.`);
      }
      stack.pop();
      continue;
    }

    const selfClosing = inside.endsWith('/');
    const tagBody = selfClosing ? inside.slice(0, -1).trim() : inside;
    const spaceMatch = /\s/.exec(tagBody);
    const rawTagName = spaceMatch ? tagBody.slice(0, spaceMatch.index) : tagBody;
    const attrPart = spaceMatch ? tagBody.slice(spaceMatch.index + 1) : '';

    if (!/^[A-Za-z_][\w:.-]*$/.test(rawTagName)) {
      throw new Error(`Malformed XML: invalid tag name "${rawTagName}".`);
    }

    nodeCount += 1;
    if (nodeCount > MAX_XML_NODES) {
      throw new Error('DOCX XML structure exceeds safe complexity limits.');
    }

    const elem: XmlElementNode = {
      kind: 'element',
      name: localName(rawTagName),
      rawName: rawTagName,
      attrs: attrPart ? parseAttributes(attrPart) : {},
      children: [],
    };
    stack[stack.length - 1].children.push(elem);

    if (!selfClosing) {
      stack.push(elem);
    }
  }

  if (stack.length !== 1) {
    throw new Error(`Malformed XML: unclosed element <${stack[stack.length - 1].rawName}>.`);
  }

  const rootElement = rootWrapper.children.find(
    (child): child is XmlElementNode => child.kind === 'element'
  );
  if (!rootElement) {
    throw new Error('Malformed XML: missing root element.');
  }
  return rootElement;
}

function getChildElements(node: XmlElementNode, name?: string): XmlElementNode[] {
  const out: XmlElementNode[] = [];
  for (const child of node.children) {
    if (child.kind === 'element' && (!name || child.name === name)) {
      out.push(child);
    }
  }
  return out;
}

function findFirstElement(node: XmlElementNode, name: string): XmlElementNode | null {
  for (const child of node.children) {
    if (child.kind === 'element') {
      if (child.name === name) return child;
      const nested = findFirstElement(child, name);
      if (nested) return nested;
    }
  }
  return null;
}

function getTextContent(node: XmlElementNode): string {
  let out = '';
  for (const child of node.children) {
    if (child.kind === 'text') {
      out += child.text;
    } else {
      out += getTextContent(child);
    }
  }
  return out;
}

function parseRelationships(relsBytes: Uint8Array): Map<string, string> {
  const map = new Map<string, string>();
  try {
    const root = parseXmlSafely(relsBytes);
    for (const rel of getChildElements(root, 'Relationship')) {
      const id = rel.attrs.Id;
      const target = rel.attrs.Target;
      const targetMode = rel.attrs.TargetMode;
      if (id && targetMode === 'External' && isSafeHyperlink(target)) {
        map.set(id, target.trim());
      }
    }
  } catch {
    // Non-fatal if relationships XML is absent or malformed
  }
  return map;
}

function parseOrderedNumberingIds(numberingBytes: Uint8Array): Set<string> {
  const abstractOrdered = new Set<string>();
  const orderedNumIds = new Set<string>();
  try {
    const root = parseXmlSafely(numberingBytes);
    for (const abstractNum of getChildElements(root, 'abstractNum')) {
      const absId = abstractNum.attrs.abstractNumId;
      if (!absId) continue;
      for (const lvl of getChildElements(abstractNum, 'lvl')) {
        const numFmt = getChildElements(lvl, 'numFmt')[0];
        const fmt = (numFmt?.attrs.val ?? '').toLowerCase();
        if (fmt && fmt !== 'bullet' && fmt !== 'none') {
          abstractOrdered.add(absId);
          break;
        }
      }
    }
    for (const num of getChildElements(root, 'num')) {
      const numId = num.attrs.numId;
      const absRef = getChildElements(num, 'abstractNumId')[0]?.attrs.val;
      if (numId && absRef && abstractOrdered.has(absRef)) {
        orderedNumIds.add(numId);
      }
    }
  } catch {
    // Non-fatal fallback to bulleted list formatting
  }
  return orderedNumIds;
}

function extractSimpleXmlText(xmlBytes: Uint8Array): string {
  try {
    const root = parseXmlSafely(xmlBytes);
    const parts: string[] = [];
    const walk = (el: XmlElementNode) => {
      if (el.name === 't') {
        parts.push(getTextContent(el));
        return;
      }
      for (const child of el.children) {
        if (child.kind === 'element') walk(child);
      }
      if (el.name === 'p') {
        parts.push(' ');
      }
    };
    walk(root);
    return parts.join('').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

function readOmmlMath(node: XmlElementNode): string {
  const parts: string[] = [];
  for (const child of node.children) {
    if (child.kind !== 'element') continue;
    switch (child.name) {
      case 't':
        parts.push(getTextContent(child));
        break;
      case 'f': {
        const numNode = getChildElements(child, 'num')[0];
        const denNode = getChildElements(child, 'den')[0];
        const num = numNode ? readOmmlMath(numNode) : '';
        const den = denNode ? readOmmlMath(denNode) : '';
        if (num || den) parts.push(`(${num})/(${den})`);
        break;
      }
      case 'rad': {
        const degNode = getChildElements(child, 'deg')[0];
        const exprNode = getChildElements(child, 'e')[0];
        const deg = degNode ? readOmmlMath(degNode) : '';
        const expr = exprNode ? readOmmlMath(exprNode) : '';
        parts.push(deg ? `(${expr})^(1/${deg})` : `√(${expr})`);
        break;
      }
      case 'sSup': {
        const baseNode = getChildElements(child, 'e')[0];
        const supNode = getChildElements(child, 'sup')[0];
        const base = baseNode ? readOmmlMath(baseNode) : '';
        const sup = supNode ? readOmmlMath(supNode) : '';
        parts.push(sup ? `${base}^(${sup})` : base);
        break;
      }
      case 'sSub': {
        const baseNode = getChildElements(child, 'e')[0];
        const subNode = getChildElements(child, 'sub')[0];
        const base = baseNode ? readOmmlMath(baseNode) : '';
        const sub = subNode ? readOmmlMath(subNode) : '';
        parts.push(sub ? `${base}_(${sub})` : base);
        break;
      }
      default: {
        const nested = readOmmlMath(child);
        if (nested) parts.push(nested);
        break;
      }
    }
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function readRunText(runNode: XmlElementNode): string {
  const rPr = getChildElements(runNode, 'rPr')[0];
  let bold = false;
  let italic = false;
  if (rPr) {
    const bEl = getChildElements(rPr, 'b')[0];
    if (bEl) {
      const v = (bEl.attrs.val ?? '').toLowerCase();
      bold = v !== '0' && v !== 'false';
    }
    const iEl = getChildElements(rPr, 'i')[0];
    if (iEl) {
      const v = (iEl.attrs.val ?? '').toLowerCase();
      italic = v !== '0' && v !== 'false';
    }
  }

  let raw = '';
  for (const child of runNode.children) {
    if (child.kind !== 'element') continue;
    if (child.name === 't') {
      raw += getTextContent(child);
    } else if (child.name === 'tab') {
      raw += '  ';
    } else if (child.name === 'br' || child.name === 'cr') {
      raw += '\n';
    }
  }

  if (!raw) return '';
  if (bold && italic && raw.trim()) return `***${raw}***`;
  if (bold && raw.trim()) return `**${raw}**`;
  if (italic && raw.trim()) return `*${raw}*`;
  return raw;
}

interface ParagraphResult {
  text: string;
  headingTitle: string | null;
  mathCount: number;
}

function readParagraph(
  pNode: XmlElementNode,
  hyperlinks: Map<string, string>,
  orderedNumIds: Set<string>,
  listCounters: Map<string, number>
): ParagraphResult {
  let styleName = '';
  let numId: string | null = null;
  let ilvl = 0;
  let mathCount = 0;

  const pPr = getChildElements(pNode, 'pPr')[0];
  if (pPr) {
    const pStyle = getChildElements(pPr, 'pStyle')[0];
    if (pStyle?.attrs.val) styleName = pStyle.attrs.val;
    const numPr = getChildElements(pPr, 'numPr')[0];
    if (numPr) {
      const numIdEl = getChildElements(numPr, 'numId')[0];
      if (numIdEl?.attrs.val) numId = numIdEl.attrs.val;
      const ilvlEl = getChildElements(numPr, 'ilvl')[0];
      if (ilvlEl?.attrs.val) {
        const parsed = Number.parseInt(ilvlEl.attrs.val, 10);
        if (Number.isFinite(parsed) && parsed >= 0) ilvl = parsed;
      }
    }
  }

  let out = '';
  const appendInline = (el: XmlElementNode): string => {
    switch (el.name) {
      case 'r':
        return readRunText(el);
      case 'hyperlink': {
        const relId = el.attrs.id;
        const url = relId ? hyperlinks.get(relId) : undefined;
        let linkContent = '';
        for (const sub of el.children) {
          if (sub.kind === 'element') linkContent += appendInline(sub);
        }
        const trimmedLink = linkContent.trim();
        if (!trimmedLink) return '';
        return url ? `[${trimmedLink}](${url})` : trimmedLink;
      }
      case 'oMath':
      case 'oMathPara': {
        const expr = readOmmlMath(el);
        if (expr) {
          mathCount += 1;
          return ` $${expr}$ `;
        }
        return '';
      }
      case 'sdt':
      case 'sdtContent':
      case 'ins':
      case 'smartTag': {
        let nested = '';
        for (const sub of el.children) {
          if (sub.kind === 'element') nested += appendInline(sub);
        }
        return nested;
      }
      default:
        return '';
    }
  };

  for (const child of pNode.children) {
    if (child.kind === 'element') {
      out += appendInline(child);
    }
  }

  const rawText = out.trim();
  if (!rawText) return { text: '', headingTitle: null, mathCount };

  const lowerStyle = styleName.toLowerCase();
  let headingLevel = 0;
  if (lowerStyle === 'title' || lowerStyle === 'heading1' || lowerStyle === 'heading 1') {
    headingLevel = 1;
  } else if (lowerStyle === 'subtitle' || lowerStyle === 'heading2' || lowerStyle === 'heading 2') {
    headingLevel = 2;
  } else if (lowerStyle.startsWith('heading')) {
    const levelMatch = /(\d)/.exec(lowerStyle);
    const parsedLevel = levelMatch ? Number.parseInt(levelMatch[1], 10) : 3;
    headingLevel = Math.min(6, Math.max(1, parsedLevel));
  }

  if (headingLevel > 0) {
    const cleanHeading = rawText.replace(/\*\*/g, '').trim();
    const prefix = '#'.repeat(headingLevel);
    return { text: `${prefix} ${cleanHeading}`, headingTitle: cleanHeading, mathCount };
  }

  if (numId && numId !== '0') {
    const indent = '  '.repeat(Math.min(3, Math.max(0, ilvl)));
    if (orderedNumIds.has(numId)) {
      const counterKey = `${numId}:${ilvl}`;
      const nextNum = (listCounters.get(counterKey) ?? 0) + 1;
      listCounters.set(counterKey, nextNum);
      return { text: `${indent}${nextNum}. ${rawText}`, headingTitle: null, mathCount };
    }
    return { text: `${indent}- ${rawText}`, headingTitle: null, mathCount };
  }

  return { text: rawText, headingTitle: null, mathCount };
}

function readTable(
  tblNode: XmlElementNode,
  hyperlinks: Map<string, string>
): { markdown: string; mathCount: number } {
  const rows: string[][] = [];
  let mathCount = 0;
  const dummyCounters = new Map<string, number>();

  for (const tr of getChildElements(tblNode, 'tr')) {
    const rowCells: string[] = [];
    for (const tc of getChildElements(tr, 'tc')) {
      const cellLines: string[] = [];
      for (const child of tc.children) {
        if (child.kind === 'element' && child.name === 'p') {
          const p = readParagraph(child, hyperlinks, new Set(), dummyCounters);
          mathCount += p.mathCount;
          const cleaned = p.text.replace(/\n/g, ' ').replace(/\|/g, '\\|').trim();
          if (cleaned) cellLines.push(cleaned);
        }
      }
      rowCells.push(cellLines.join(' '));
    }
    if (rowCells.length > 0) rows.push(rowCells);
  }

  if (rows.length === 0) return { markdown: '', mathCount };

  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const lines: string[] = [];
  rows.forEach((row, idx) => {
    const padded = Array.from({ length: colCount }, (_, i) => row[i] ?? '');
    lines.push(`| ${padded.join(' | ')} |`);
    if (idx === 0) {
      lines.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`);
    }
  });

  return { markdown: lines.join('\n').trim(), mathCount };
}

interface BodyBlock {
  heading: string | null;
  text: string;
}

function buildSections(blocks: BodyBlock[], estimatedPages: number): DocxSection[] {
  if (blocks.length === 0) return [];
  const sections: DocxSection[] = [];
  let currentHeading = 'Introduction';
  let currentBuf = '';
  let charOffset = 0;
  const totalChars = Math.max(
    1,
    blocks.reduce((sum, b) => sum + b.text.length, 0)
  );

  const flush = () => {
    const txt = currentBuf.trim();
    if (txt) {
      const approxPage = Math.max(
        1,
        Math.min(estimatedPages, Math.round((charOffset / totalChars) * estimatedPages) || 1)
      );
      sections.push({
        title: currentHeading,
        content: txt,
        approximatePage: approxPage,
      });
    }
    currentBuf = '';
  };

  for (const block of blocks) {
    if (block.heading && currentBuf.length > 200) {
      flush();
      currentHeading = block.heading;
    } else if (block.heading && !currentBuf) {
      currentHeading = block.heading;
    }

    if (currentBuf.length + block.text.length > 1600 && currentBuf) {
      flush();
    }
    currentBuf = currentBuf ? `${currentBuf}\n\n${block.text}` : block.text;
    charOffset += block.text.length;
  }
  flush();
  return sections;
}

/**
 * Parses a validated Word (.docx) binary buffer into structured Markdown,
 * section chunks, headers/footers, tables, OMML equations, and validated embedded images.
 */
export function parseDocxBytes(docxBytes: Uint8Array): ParsedDocxDocument {
  const archive = inspectAndExtractDocxZipSafely(docxBytes);
  if (!archive.ok) {
    throw new Error(archive.error);
  }

  const {
    documentXml,
    relsXml,
    numberingXml,
    headerXmls,
    footerXmls,
    mediaEntries,
  } = archive.value;

  const hyperlinks = relsXml ? parseRelationships(relsXml) : new Map<string, string>();
  const orderedNumIds = numberingXml ? parseOrderedNumberingIds(numberingXml) : new Set<string>();

  const headers = [...headerXmls]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((h) => extractSimpleXmlText(h.bytes))
    .filter((t) => t.length > 0);

  const footers = [...footerXmls]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((f) => extractSimpleXmlText(f.bytes))
    .filter((t) => t.length > 0);

  const docRoot = parseXmlSafely(documentXml);
  const body = findFirstElement(docRoot, 'body') ?? docRoot;

  const blocks: BodyBlock[] = [];
  const markdownLines: string[] = [];
  let tablesCount = 0;
  let mathCount = 0;
  const listCounters = new Map<string, number>();

  const processBodyNode = (node: XmlElementNode) => {
    for (const child of node.children) {
      if (child.kind !== 'element') continue;
      if (child.name === 'p') {
        const parsedP = readParagraph(child, hyperlinks, orderedNumIds, listCounters);
        mathCount += parsedP.mathCount;
        if (parsedP.text.trim()) {
          markdownLines.push(parsedP.text);
          blocks.push({ heading: parsedP.headingTitle, text: parsedP.text });
        }
      } else if (child.name === 'tbl') {
        const tbl = readTable(child, hyperlinks);
        mathCount += tbl.mathCount;
        if (tbl.markdown.trim()) {
          tablesCount += 1;
          markdownLines.push(tbl.markdown);
          blocks.push({ heading: null, text: tbl.markdown });
        }
      } else if (child.name === 'sdt' || child.name === 'sdtContent') {
        processBodyNode(child);
      }
    }
  };
  processBodyNode(body);

  const fullParts: string[] = [];
  if (headers.length > 0) {
    fullParts.push(`[Document Header: ${headers.join(' | ')}]`);
  }
  const bodyMarkdown = markdownLines.join('\n\n').trim();
  if (bodyMarkdown) {
    fullParts.push(bodyMarkdown);
  }
  if (footers.length > 0) {
    fullParts.push(`[Document Footer: ${footers.join(' | ')}]`);
  }

  const extractedMarkdown = fullParts.join('\n\n').trim();
  const estimatedPageCount = Math.max(1, Math.floor(extractedMarkdown.length / 2200) + 1);
  const sections = buildSections(blocks, estimatedPageCount);

  // Validate embedded media images via Phase 6 imageSecurityGuard
  const embeddedImages: DocxEmbeddedImage[] = [];
  for (const media of mediaEntries) {
    const check = validateImageBytes(media.bytes, {
      fileName: media.name,
      declaredMimeType: media.mimeType,
    });
    if (check.ok) {
      embeddedImages.push({
        name: check.value.sanitizedFileName,
        mimeType: check.value.canonicalMimeType,
        bytes: media.bytes,
      });
    }
  }

  return {
    extractedMarkdown,
    headers,
    footers,
    tablesCount,
    mathExpressionsCount: mathCount,
    embeddedImages,
    sections,
    estimatedPageCount,
  };
}
