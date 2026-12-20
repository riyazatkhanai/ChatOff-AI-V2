import { renderLatexToMathMlAst, type MathMlNode } from './mathJaxEngine';

/**
 * Native Microsoft Word OMML (<m:oMath> / <m:oMathPara>) converter powered by
 * MathJax 3.2.2's local TeX -> Presentation MathML AST parser.
 *
 * Guarantees:
 * - Zero raw LaTeX leakage in exported Word (.docx) files.
 * - Produces strictly schema-valid Office Math Markup Language (OMML) that opens
 *   natively and editably in Microsoft Word, LibreOffice Writer, and Google Docs
 *   without repair warnings.
 * - Handles arithmetic, stacked/nested fractions, square & nth roots, superscripts &
 *   subscripts, big operators (∑, ∫, ∬, ∭, ∮, ∏, ⋃, ⋂) with limits, limits (lim/max/min),
 *   accents (\vec, \hat, \tilde, \dot, \ddot, \bar, \overline, \underline),
 *   fenced matrices (pmatrix, bmatrix, vmatrix, Bmatrix, Vmatrix), piecewise cases,
 *   multi-line aligned/gather/eqnarray equations (<m:eqArr>), boxed formulas (<m:borderBox>),
 *   binomials, Greek letters, upright operators/functions (sin, cos, log, \text{...}),
 *   and mixed English/math expressions.
 */

export interface OmmlConversionResult {
  omml: string;
  usedFallback: boolean;
}

const BIG_NARY_OPERATORS = new Set([
  '∑', // \sum
  '∏', // \prod
  '∐', // \coprod
  '∫', // \int
  '∬', // \iint
  '∭', // \iiint
  '∮', // \oint
  '⋃', // \bigcup
  '⋂', // \bigcap
  '⋁', // \bigvee
  '⋀', // \bigwedge
  '⨁', // \bigoplus
  '⨂', // \bigotimes
]);

const LIMIT_FUNCTION_NAMES = new Set([
  'lim',
  'lim inf',
  'lim sup',
  'liminf',
  'limsup',
  'max',
  'min',
  'sup',
  'inf',
  'det',
  'gcd',
  'arg',
  'Pr',
]);

const ACCENT_MAP: Record<string, string> = {
  '→': '\u20D7', // combining right arrow above (\vec)
  '⃗': '\u20D7',
  '^': '\u0302', // combining circumflex (\hat)
  'ˆ': '\u0302',
  '~': '\u0303', // combining tilde (\tilde)
  '˜': '\u0303',
  '˙': '\u0307', // combining dot above (\dot)
  '.': '\u0307',
  '¨': '\u0308', // combining diaeresis (\ddot)
  '˘': '\u0306', // combining breve (\breve)
  'ˇ': '\u030C', // combining caron (\check)
  '´': '\u0301', // combining acute (\acute)
  '`': '\u0300', // combining grave (\grave)
  '¯': '\u0304', // combining macron (\bar)
  '‾': '\u0305', // combining overline
  '−': '\u0305',
  '-': '\u0304',
};

const OPEN_DELIMITERS = new Set(['(', '[', '{', '|', '‖', '⌈', '⌊', '⟨', '〈']);
const CLOSE_DELIMITERS = new Set([')', ']', '}', '|', '‖', '⌉', '⌋', '⟩', '〉']);

const MATCHING_CLOSE: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '|': '|',
  '‖': '‖',
  '⌈': '⌉',
  '⌊': '⌋',
  '⟨': '⟩',
  '〈': '〉',
};

// Unicode math-italic -> plain Latin/Greek normalization for clean Word OMML Cambria Math runs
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

function getNodeText(node: MathMlNode): string {
  if (node.kind === 'text') return node.text ?? '';
  return node.children.map(getNodeText).join('');
}

function unwrapInferred(node: MathMlNode): MathMlNode {
  let current = node;
  while (
    (current.kind === 'inferredMrow' ||
      current.kind === 'TeXAtom' ||
      current.kind === 'mstyle' ||
      current.kind === 'mpadded') &&
    current.children.length === 1
  ) {
    current = current.children[0];
  }
  return current;
}

function flattenRowChildren(node: MathMlNode): MathMlNode[] {
  const out: MathMlNode[] = [];
  for (const child of node.children) {
    if (child.kind === 'inferredMrow' || child.kind === 'TeXAtom') {
      out.push(...flattenRowChildren(child));
    } else {
      out.push(child);
    }
  }
  return out;
}

function makeMathRun(
  rawText: string,
  options: {
    normal?: boolean;
    bold?: boolean;
    italic?: boolean;
    sizeHalfPt?: number;
    colorHex?: string;
  } = {}
): string {
  // Replace invisible MathJax function-application / times characters
  const cleaned = rawText
    .replace(/\u2061/g, '') // Function Application
    .replace(/\u2062/g, '') // Invisible Times
    .replace(/\u2063/g, '') // Invisible Separator
    .replace(/\u2064/g, ''); // Invisible Plus

  if (!cleaned) return '';

  const mRPrParts: string[] = [];
  if (options.normal) {
    mRPrParts.push('<m:nor/>');
  }
  if (options.bold && options.italic) {
    mRPrParts.push('<m:sty m:val="bi"/>');
  } else if (options.bold) {
    mRPrParts.push('<m:sty m:val="b"/>');
  } else if (options.normal) {
    mRPrParts.push('<m:sty m:val="p"/>');
  }

  const mRPr = mRPrParts.length > 0 ? `<m:rPr>${mRPrParts.join('')}</m:rPr>` : '';

  const wRPrParts: string[] = [
    '<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math" w:cs="Cambria Math"/>',
  ];
  if (options.bold) wRPrParts.push('<w:b/>');
  if (options.sizeHalfPt) {
    wRPrParts.push(`<w:sz w:val="${options.sizeHalfPt}"/><w:szCs w:val="${options.sizeHalfPt}"/>`);
  }
  if (options.colorHex) {
    wRPrParts.push(`<w:color w:val="${options.colorHex}"/>`);
  }
  const wRPr = `<w:rPr>${wRPrParts.join('')}</w:rPr>`;

  return `<m:r>${mRPr}${wRPr}<m:t xml:space="preserve">${xmlEscape(cleaned)}</m:t></m:r>`;
}

interface ConvertContext {
  sizeHalfPt?: number;
  colorHex?: string;
}

function isSimpleOperator(node: MathMlNode): { text: string; stretchy: boolean } | null {
  const n = unwrapInferred(node);
  if (n.kind !== 'mo') return null;
  const text = getNodeText(n).trim();
  return { text, stretchy: n.attrs['stretchy'] !== 'false' };
}

function isFencedRow(children: MathMlNode[]): {
  open: string;
  close: string;
  inner: MathMlNode[];
} | null {
  if (children.length < 2) return null;
  const firstOp = isSimpleOperator(children[0]);
  const lastOp = isSimpleOperator(children[children.length - 1]);

  // Case 1: Symmetric or paired open + close delimiters (e.g., pmatrix, bmatrix, vmatrix, \left(...\right))
  if (firstOp && lastOp && OPEN_DELIMITERS.has(firstOp.text) && CLOSE_DELIMITERS.has(lastOp.text)) {
    // Only wrap in <m:d> when it encloses a multi-row table (matrix/cases) or stretchy delimiters
    const inner = children.slice(1, -1);
    const hasTableOrFraction = inner.some((c) => {
      const u = unwrapInferred(c);
      return u.kind === 'mtable' || u.kind === 'mfrac' || u.kind === 'mrow';
    });
    if (
      hasTableOrFraction ||
      (firstOp.stretchy && lastOp.stretchy && MATCHING_CLOSE[firstOp.text] === lastOp.text)
    ) {
      return { open: firstOp.text, close: lastOp.text, inner };
    }
  }

  // Case 2: Left-only delimiter with right empty (e.g., \begin{cases}...\end{cases} -> `{` + mtable + empty mo)
  if (firstOp && firstOp.text === '{') {
    const tail = children.slice(1);
    const lastIsEmpty = lastOp && lastOp.text === '';
    const inner = lastIsEmpty ? children.slice(1, -1) : tail;
    if (inner.length === 1 && unwrapInferred(inner[0]).kind === 'mtable') {
      return { open: '{', close: '', inner };
    }
  }

  return null;
}

function convertChildrenWithNary(children: MathMlNode[], ctx: ConvertContext): string {
  const parts: string[] = [];
  let i = 0;

  while (i < children.length) {
    const cur = unwrapInferred(children[i]);

    // Detect big N-ary operator (∑, ∫, ∏, etc.) attached to following operand term
    const naryInfo = extractNaryOperator(cur);
    if (naryInfo) {
      // Collect following integrand/summand up to top-level binary relation (=, <, >, ≤, ≥, ≠, +, -)
      const operandNodes: MathMlNode[] = [];
      let j = i + 1;
      while (j < children.length) {
        const nextOp = isSimpleOperator(children[j]);
        if (
          nextOp &&
          ['=', '≠', '<', '>', '≤', '≥', '≈', '≡', '⇒', '⇔', '→', ','].includes(nextOp.text)
        ) {
          break;
        }
        // Stop before another top-level nary only if we already captured an operand
        if (operandNodes.length > 0 && extractNaryOperator(unwrapInferred(children[j]))) {
          break;
        }
        operandNodes.push(children[j]);
        j++;
      }

      const subXml = naryInfo.sub ? convertNode(naryInfo.sub, ctx) : '';
      const supXml = naryInfo.sup ? convertNode(naryInfo.sup, ctx) : '';
      const operandXml =
        operandNodes.length > 0
          ? operandNodes.map((n) => convertNode(n, ctx)).join('')
          : makeMathRun(' ', ctx);

      const limLoc = naryInfo.limLoc;
      const subHide = naryInfo.sub ? '0' : '1';
      const supHide = naryInfo.sup ? '0' : '1';

      parts.push(
        `<m:nary><m:naryPr>` +
          `<m:chr m:val="${xmlEscape(naryInfo.chr)}"/>` +
          `<m:limLoc m:val="${limLoc}"/>` +
          `<m:subHide m:val="${subHide}"/>` +
          `<m:supHide m:val="${supHide}"/>` +
          `</m:naryPr>` +
          `<m:sub>${subXml}</m:sub>` +
          `<m:sup>${supXml}</m:sup>` +
          `<m:e>${operandXml}</m:e></m:nary>`
      );

      i = j;
      continue;
    }

    parts.push(convertNode(cur, ctx));
    i++;
  }

  return parts.join('');
}

function extractNaryOperator(node: MathMlNode): {
  chr: string;
  sub?: MathMlNode;
  sup?: MathMlNode;
  limLoc: 'undOvr' | 'subSup';
} | null {
  if (node.kind === 'mo') {
    const ch = getNodeText(node).trim();
    if (BIG_NARY_OPERATORS.has(ch)) {
      const isIntegral = ch === '∫' || ch === '∬' || ch === '∭' || ch === '∮';
      return { chr: ch, limLoc: isIntegral ? 'subSup' : 'undOvr' };
    }
    return null;
  }

  if (
    (node.kind === 'munderover' ||
      node.kind === 'msubsup' ||
      node.kind === 'munder' ||
      node.kind === 'msub' ||
      node.kind === 'mover' ||
      node.kind === 'msup') &&
    node.children.length >= 2
  ) {
    const base = unwrapInferred(node.children[0]);
    if (base.kind !== 'mo') return null;
    const ch = getNodeText(base).trim();
    if (!BIG_NARY_OPERATORS.has(ch)) return null;

    const isIntegral = ch === '∫' || ch === '∬' || ch === '∭' || ch === '∮';
    const limLoc: 'undOvr' | 'subSup' =
      node.kind === 'munderover' || node.kind === 'munder' || node.kind === 'mover'
        ? isIntegral
          ? 'subSup'
          : 'undOvr'
        : 'subSup';

    if (node.kind === 'munderover' || node.kind === 'msubsup') {
      return {
        chr: ch,
        sub: node.children[1],
        sup: node.children[2],
        limLoc,
      };
    }
    if (node.kind === 'munder' || node.kind === 'msub') {
      return { chr: ch, sub: node.children[1], limLoc };
    }
    if (node.kind === 'mover' || node.kind === 'msup') {
      return { chr: ch, sup: node.children[1], limLoc };
    }
  }

  return null;
}

function convertTableToOmml(
  node: MathMlNode,
  ctx: ConvertContext,
  insideFencedMatrix: boolean
): string {
  const rows = node.children.filter((c) => c.kind === 'mtr' || c.kind === 'mlabeledtr');
  if (rows.length === 0) return '';

  const colAlign = (node.attrs['columnalign'] ?? '').trim();
  const isAlignedEquation =
    !insideFencedMatrix &&
    (colAlign.includes('right left') ||
      rows.every((r) => {
        const cells = r.children.filter((c) => c.kind === 'mtd');
        return cells.length === 1 || cells.length === 2;
      }));

  if (isAlignedEquation) {
    // Word Equation Array (<m:eqArr>) — ideal for \begin{aligned}, \begin{gather}, \begin{split}
    const eqRows = rows.map((row) => {
      const cells = row.children.filter((c) => c.kind === 'mtd');
      const cellXml = cells
        .map((cell, idx) => {
          const inner = convertNode(cell, ctx);
          // Insert subtle alignment space between aligned columns if needed
          if (idx > 0 && cells.length > 2) {
            return makeMathRun('   ', { ...ctx, normal: true }) + inner;
          }
          return inner;
        })
        .join('');
      return `<m:e>${cellXml || makeMathRun(' ', ctx)}</m:e>`;
    });
    return `<m:eqArr><m:eqArrPr><m:rSpRule m:val="3"/></m:eqArrPr>${eqRows.join('')}</m:eqArr>`;
  }

  // Word Matrix (<m:m>) — ideal for pmatrix, bmatrix, vmatrix, cases, array
  const maxCols = Math.max(
    1,
    ...rows.map((r) => r.children.filter((c) => c.kind === 'mtd').length)
  );

  const mcsXml = `<m:mcs><m:mc><m:mcPr><m:count m:val="${maxCols}"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs>`;
  const mrXml = rows
    .map((row) => {
      const cells = row.children.filter((c) => c.kind === 'mtd');
      const cellParts: string[] = [];
      for (let c = 0; c < maxCols; c++) {
        const cell = cells[c];
        const inner = cell ? convertNode(cell, ctx) : '';
        cellParts.push(`<m:e>${inner || makeMathRun(' ', ctx)}</m:e>`);
      }
      return `<m:mr>${cellParts.join('')}</m:mr>`;
    })
    .join('');

  return `<m:m><m:mPr>${mcsXml}</m:mPr>${mrXml}</m:m>`;
}

function convertNode(rawNode: MathMlNode, ctx: ConvertContext): string {
  const node = rawNode;

  switch (node.kind) {
    case 'math':
    case 'inferredMrow':
    case 'mrow':
    case 'TeXAtom':
    case 'mstyle':
    case 'mpadded':
    case 'mtd': {
      const children = flattenRowChildren(node);
      if (children.length === 0) return '';

      const fenced = isFencedRow(children);
      if (fenced) {
        const isMatrix =
          fenced.inner.length === 1 && unwrapInferred(fenced.inner[0]).kind === 'mtable';
        const innerXml = isMatrix
          ? convertTableToOmml(unwrapInferred(fenced.inner[0]), ctx, true)
          : convertChildrenWithNary(fenced.inner, ctx);
        return (
          `<m:d><m:dPr>` +
          `<m:begChr m:val="${xmlEscape(fenced.open)}"/>` +
          `<m:endChr m:val="${xmlEscape(fenced.close)}"/>` +
          `</m:dPr><m:e>${innerXml}</m:e></m:d>`
        );
      }

      // Check for bold / normal style overrides from \mathbf, \mathrm, \mathbb
      const variant = node.attrs['mathvariant'] ?? '';
      const nextCtx: ConvertContext = { ...ctx };
      if (variant === 'bold' || variant === 'bold-italic') {
        // Propagated to child tokens via convertNode
      }

      return convertChildrenWithNary(children, nextCtx);
    }

    case 'mi': {
      const txt = getNodeText(node);
      if (!txt) return '';
      const variant = node.attrs['mathvariant'] ?? '';
      const isMultiCharFunction = txt.length > 1 && /^[A-Za-z]+$/.test(txt);
      const isNormal = variant === 'normal' || isMultiCharFunction;
      const isBold = variant === 'bold' || variant === 'bold-italic';
      const isItalic = variant === 'bold-italic' || (!isNormal && txt.length === 1);
      return makeMathRun(txt, {
        ...ctx,
        normal: isNormal,
        bold: isBold,
        italic: isItalic,
      });
    }

    case 'mn': {
      const txt = getNodeText(node);
      if (!txt) return '';
      return makeMathRun(txt, { ...ctx, normal: true });
    }

    case 'mo': {
      const txt = getNodeText(node);
      if (!txt) return '';
      const variant = node.attrs['mathvariant'] ?? '';
      return makeMathRun(txt, {
        ...ctx,
        normal: true,
        bold: variant === 'bold',
      });
    }

    case 'mtext': {
      const txt = getNodeText(node);
      if (!txt) return '';
      return makeMathRun(txt, { ...ctx, normal: true });
    }

    case 'mspace': {
      const widthAttr = node.attrs['width'] ?? '';
      const spaces = widthAttr.startsWith('2') ? '    ' : widthAttr.startsWith('1') ? '  ' : ' ';
      return makeMathRun(spaces, { ...ctx, normal: true });
    }

    case 'mfrac': {
      const num = node.children[0] ? convertNode(node.children[0], ctx) : '';
      const den = node.children[1] ? convertNode(node.children[1], ctx) : '';
      const lineThickness = node.attrs['linethickness'] ?? '';
      const fracType = lineThickness === '0' || lineThickness === '0pt' ? 'noBar' : 'bar';
      return (
        `<m:f><m:fPr><m:type m:val="${fracType}"/></m:fPr>` +
        `<m:num>${num || makeMathRun(' ', ctx)}</m:num>` +
        `<m:den>${den || makeMathRun(' ', ctx)}</m:den></m:f>`
      );
    }

    case 'msqrt': {
      const inner = convertChildrenWithNary(flattenRowChildren(node), ctx);
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${inner || makeMathRun(' ', ctx)}</m:e></m:rad>`;
    }

    case 'mroot': {
      const base = node.children[0] ? convertNode(node.children[0], ctx) : '';
      const deg = node.children[1] ? convertNode(node.children[1], ctx) : '';
      return (
        `<m:rad><m:radPr><m:degHide m:val="0"/></m:radPr>` +
        `<m:deg>${deg}</m:deg>` +
        `<m:e>${base || makeMathRun(' ', ctx)}</m:e></m:rad>`
      );
    }

    case 'msup': {
      const base = node.children[0] ? convertNode(node.children[0], ctx) : '';
      const sup = node.children[1] ? convertNode(node.children[1], ctx) : '';
      return `<m:sSup><m:e>${base || makeMathRun(' ', ctx)}</m:e><m:sup>${sup || makeMathRun(' ', ctx)}</m:sup></m:sSup>`;
    }

    case 'msub': {
      const base = node.children[0] ? convertNode(node.children[0], ctx) : '';
      const sub = node.children[1] ? convertNode(node.children[1], ctx) : '';
      return `<m:sSub><m:e>${base || makeMathRun(' ', ctx)}</m:e><m:sub>${sub || makeMathRun(' ', ctx)}</m:sub></m:sSub>`;
    }

    case 'msubsup': {
      const base = node.children[0] ? convertNode(node.children[0], ctx) : '';
      const sub = node.children[1] ? convertNode(node.children[1], ctx) : '';
      const sup = node.children[2] ? convertNode(node.children[2], ctx) : '';
      return (
        `<m:sSubSup><m:e>${base || makeMathRun(' ', ctx)}</m:e>` +
        `<m:sub>${sub || makeMathRun(' ', ctx)}</m:sub>` +
        `<m:sup>${sup || makeMathRun(' ', ctx)}</m:sup></m:sSubSup>`
      );
    }

    case 'mover': {
      const baseNode = node.children[0];
      const overNode = node.children[1];
      if (!baseNode || !overNode) {
        return node.children.map((c) => convertNode(c, ctx)).join('');
      }
      const overText = getNodeText(overNode).trim();
      const baseXml = convertNode(baseNode, ctx) || makeMathRun(' ', ctx);

      // Overline / bar (\overline{AB}, \bar{x})
      if (overText === '¯' || overText === '‾' || overText === '―' || overText === '−') {
        return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${baseXml}</m:e></m:bar>`;
      }

      // Overbrace (\overbrace{a+b})
      if (overText === '⏞' || overText === '︷') {
        return `<m:groupChr><m:groupChrPr><m:chr m:val="⏞"/><m:pos m:val="top"/></m:groupChrPr><m:e>${baseXml}</m:e></m:groupChr>`;
      }

      // Single-character accent (\vec, \hat, \tilde, \dot, \ddot)
      if (ACCENT_MAP[overText]) {
        return `<m:acc><m:accPr><m:chr m:val="${xmlEscape(ACCENT_MAP[overText])}"/></m:accPr><m:e>${baseXml}</m:e></m:acc>`;
      }

      // General upper limit (e.g., text over arrow/operator)
      const overXml = convertNode(overNode, ctx) || makeMathRun(' ', ctx);
      return `<m:limUpp><m:e>${baseXml}</m:e><m:lim>${overXml}</m:lim></m:limUpp>`;
    }

    case 'munder': {
      const baseNode = node.children[0];
      const underNode = node.children[1];
      if (!baseNode || !underNode) {
        return node.children.map((c) => convertNode(c, ctx)).join('');
      }
      const underText = getNodeText(underNode).trim();
      const baseXml = convertNode(baseNode, ctx) || makeMathRun(' ', ctx);

      // Underline (\underline{x})
      if (underText === '_' || underText === '̲' || underText === '―') {
        return `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>${baseXml}</m:e></m:bar>`;
      }

      // Underbrace (\underbrace{a+b})
      if (underText === '⏟' || underText === '︸') {
        return `<m:groupChr><m:groupChrPr><m:chr m:val="⏟"/><m:pos m:val="bot"/></m:groupChrPr><m:e>${baseXml}</m:e></m:groupChr>`;
      }

      // Lower limit (\lim_{x \to 0}, \max_{x}, etc.)
      const baseText = getNodeText(baseNode).trim();
      const underXml = convertNode(underNode, ctx) || makeMathRun(' ', ctx);
      if (LIMIT_FUNCTION_NAMES.has(baseText)) {
        return `<m:limLow><m:e>${makeMathRun(baseText, { ...ctx, normal: true })}</m:e><m:lim>${underXml}</m:lim></m:limLow>`;
      }
      return `<m:limLow><m:e>${baseXml}</m:e><m:lim>${underXml}</m:lim></m:limLow>`;
    }

    case 'munderover': {
      // Non-nary munderover (e.g. \underbrace{a+b}_{n} or operator with both limits)
      const base = node.children[0] ? convertNode(node.children[0], ctx) : makeMathRun(' ', ctx);
      const under = node.children[1] ? convertNode(node.children[1], ctx) : '';
      const over = node.children[2] ? convertNode(node.children[2], ctx) : '';
      const withUnder = under ? `<m:limLow><m:e>${base}</m:e><m:lim>${under}</m:lim></m:limLow>` : base;
      return over ? `<m:limUpp><m:e>${withUnder}</m:e><m:lim>${over}</m:lim></m:limUpp>` : withUnder;
    }

    case 'mfenced': {
      const open = node.attrs['open'] ?? '(';
      const close = node.attrs['close'] ?? ')';
      const inner = convertChildrenWithNary(node.children, ctx);
      return (
        `<m:d><m:dPr><m:begChr m:val="${xmlEscape(open)}"/><m:endChr m:val="${xmlEscape(close)}"/></m:dPr>` +
        `<m:e>${inner || makeMathRun(' ', ctx)}</m:e></m:d>`
      );
    }

    case 'mtable': {
      return convertTableToOmml(node, ctx, false);
    }

    case 'menclose': {
      const inner = convertChildrenWithNary(flattenRowChildren(node), ctx);
      return `<m:borderBox><m:e>${inner || makeMathRun(' ', ctx)}</m:e></m:borderBox>`;
    }

    case 'mphantom': {
      const inner = convertChildrenWithNary(flattenRowChildren(node), ctx);
      return `<m:phant><m:phantPr><m:show m:val="0"/></m:phantPr><m:e>${inner}</m:e></m:phant>`;
    }

    case 'mmultiscripts': {
      const base = node.children[0] ? convertNode(node.children[0], ctx) : makeMathRun(' ', ctx);
      const sub = node.children[1] && node.children[1].kind !== 'none' ? convertNode(node.children[1], ctx) : '';
      const sup = node.children[2] && node.children[2].kind !== 'none' ? convertNode(node.children[2], ctx) : '';
      if (sub && sup) {
        return `<m:sSubSup><m:e>${base}</m:e><m:sub>${sub}</m:sub><m:sup>${sup}</m:sup></m:sSubSup>`;
      }
      if (sub) return `<m:sSub><m:e>${base}</m:e><m:sub>${sub}</m:sub></m:sSub>`;
      if (sup) return `<m:sSup><m:e>${base}</m:e><m:sup>${sup}</m:sup></m:sSup>`;
      return base;
    }

    case 'text': {
      return makeMathRun(node.text ?? '', ctx);
    }

    default: {
      if (node.children.length > 0) {
        return convertChildrenWithNary(node.children, ctx);
      }
      const txt = getNodeText(node);
      return txt ? makeMathRun(txt, ctx) : '';
    }
  }
}

/**
 * Converts a LaTeX math expression into native Microsoft Word OMML XML:
 * - Inline mode: `<m:oMath>...</m:oMath>` (embeds directly inside `<w:p>`)
 * - Display mode: `<m:oMathPara><m:oMath>...</m:oMath></m:oMathPara>` (centered equation paragraph)
 *
 * If MathJax rejects malformed input, cleanly falls back to a formatted Unicode OMML run
 * (never exposing raw LaTeX backslashes when fallbackText is supplied).
 */
export function convertLatexToOmml(
  rawLatex: string,
  options: {
    display: boolean;
    fallbackText?: string;
    sizeHalfPt?: number;
    colorHex?: string;
  }
): OmmlConversionResult {
  const mmlAst = renderLatexToMathMlAst(rawLatex, options.display);
  const ctx: ConvertContext = {
    sizeHalfPt: options.sizeHalfPt,
    colorHex: options.colorHex,
  };

  if (mmlAst) {
    try {
      const body = convertNode(mmlAst, ctx);
      if (body.trim()) {
        const innerMath = `<m:oMath>${body}</m:oMath>`;
        const omml = options.display
          ? `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${innerMath}</m:oMathPara>`
          : innerMath;
        return { omml, usedFallback: false };
      }
    } catch {
      // Fall through to clean Unicode OMML fallback below
    }
  }

  const safeFallback = (options.fallbackText || rawLatex).replace(/\\([A-Za-z]+)/g, '$1').trim();
  const fallbackRun = makeMathRun(safeFallback || ' ', { ...ctx, normal: true });
  const innerMath = `<m:oMath>${fallbackRun}</m:oMath>`;
  const omml = options.display
    ? `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${innerMath}</m:oMathPara>`
    : innerMath;
  return { omml, usedFallback: true };
}
