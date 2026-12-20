import {
  createElement,
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { renderLatexToSvgAst, type MathSvgNode } from '../services/mathJaxEngine';

const SVG_ATTR_TO_REACT_PROP: Record<string, string> = {
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  'font-family': 'fontFamily',
  'font-size': 'fontSize',
  'font-style': 'fontStyle',
  'font-weight': 'fontWeight',
  'text-anchor': 'textAnchor',
};

const CSS_PROP_TO_CAMEL: Record<string, keyof CSSProperties> = {
  'vertical-align': 'verticalAlign',
  color: 'color',
  fill: 'fill',
  stroke: 'stroke',
  overflow: 'overflow',
};

function toReactStyle(styleMap: Record<string, string> | undefined): CSSProperties | undefined {
  if (!styleMap) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(styleMap)) {
    const camel = CSS_PROP_TO_CAMEL[k];
    if (camel) out[camel] = v;
  }
  return Object.keys(out).length > 0 ? (out as CSSProperties) : undefined;
}

function renderSvgNode(node: MathSvgNode, scopePrefix: string, key: string | number): ReactNode {
  if (node.kind === 'text') {
    return node.value;
  }

  const props: Record<string, unknown> = { key };
  for (const [attr, val] of Object.entries(node.attrs)) {
    if (attr === 'id') {
      props.id = `${scopePrefix}_${val}`;
      continue;
    }
    if (attr === 'href') {
      props.href = val.startsWith('#') ? `#${scopePrefix}_${val.slice(1)}` : val;
      continue;
    }
    const reactProp = SVG_ATTR_TO_REACT_PROP[attr] ?? attr;
    props[reactProp] = val;
  }

  const style = toReactStyle(node.style);
  if (style) {
    props.style = style;
  }

  const children = node.children.map((child, idx) =>
    renderSvgNode(child, scopePrefix, idx)
  );

  return createElement(node.tag, props, ...children);
}

export interface MathFormulaProps {
  latex: string;
  display: boolean;
  fallbackText: string;
}

/**
 * Memoized pure-React MathJax 3 SVG formula component.
 *
 * - Renders MathJax's SVG AST directly as React SVG elements (zero `dangerouslySetInnerHTML`).
 * - Namespaces internal `<defs>` IDs per mounted component instance via `useId()` so cached
 *   equations reused across multiple bubbles never collide on unmount.
 * - Isolates LTR math direction (`dir="ltr"`) cleanly inside Urdu/Arabic RTL paragraphs.
 * - Falls back seamlessly to readable Unicode text when MathJax is unavailable or input is invalid.
 */
export const MathFormula = memo(function MathFormula({
  latex,
  display,
  fallbackText,
}: MathFormulaProps) {
  const rawId = useId();
  const scopePrefix = useMemo(
    () => `mjx_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [rawId]
  );

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const rendered = useMemo(() => renderLatexToSvgAst(latex, display), [latex, display]);

  if (!rendered) {
    return (
      <span
        dir="ltr"
        role="math"
        aria-label={fallbackText}
        data-mathjax-fallback="true"
        data-math-display={display ? 'true' : 'false'}
        className={
          display
            ? 'inline-block font-serif text-[15px] sm:text-base font-medium text-inherit'
            : 'inline font-serif font-medium text-inherit'
        }
      >
        {fallbackText}
      </span>
    );
  }

  return (
    <span
      dir="ltr"
      role="math"
      aria-label={fallbackText}
      data-mathjax-rendered="true"
      data-math-display={display ? 'true' : 'false'}
      className={
        display
          ? 'chatoff-math-svg chatoff-math-display inline-block align-middle text-inherit'
          : 'chatoff-math-svg chatoff-math-inline inline-block align-baseline mx-[0.06em] text-inherit'
      }
    >
      {renderSvgNode(rendered.svg, scopePrefix, 'root')}
    </span>
  );
});
