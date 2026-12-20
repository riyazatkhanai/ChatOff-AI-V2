/**
 * Lightweight, zero-dependency, pure-data syntax tokenizer for CHATOFF AI educational code blocks.
 *
 * Security & correctness guarantees:
 * - Produces pure typed token arrays rendered as React text spans (zero HTML string injection).
 * - Preserves every character verbatim (including literal LaTeX in `latex`/`tex` code blocks).
 * - Never invokes MathJax or executes code.
 */

export type CodeTokenKind =
  | 'plain'
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'function'
  | 'type'
  | 'operator';

export interface CodeToken {
  kind: CodeTokenKind;
  value: string;
}

const LANGUAGE_KEYWORDS: Record<string, ReadonlySet<string>> = {
  javascript: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'default',
    'delete', 'do', 'else', 'export', 'extends', 'false', 'finally', 'for', 'from',
    'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null', 'of', 'return',
    'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined',
    'var', 'void', 'while', 'yield',
  ]),
  typescript: new Set([
    'abstract', 'as', 'async', 'await', 'boolean', 'break', 'case', 'catch', 'class',
    'const', 'continue', 'default', 'do', 'else', 'enum', 'export', 'extends', 'false',
    'finally', 'for', 'from', 'function', 'if', 'implements', 'import', 'in', 'interface',
    'let', 'new', 'null', 'number', 'of', 'private', 'protected', 'public', 'readonly',
    'return', 'static', 'string', 'super', 'switch', 'this', 'throw', 'true', 'try',
    'type', 'typeof', 'undefined', 'unknown', 'var', 'void', 'while',
  ]),
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
    'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global', 'if', 'import',
    'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass', 'print', 'raise',
    'return', 'True', 'try', 'while', 'with', 'yield',
  ]),
  sql: new Set([
    'ADD', 'ALL', 'ALTER', 'AND', 'AS', 'ASC', 'BETWEEN', 'BY', 'CASE', 'CREATE', 'DELETE',
    'DESC', 'DISTINCT', 'DROP', 'ELSE', 'END', 'FROM', 'GROUP', 'HAVING', 'IN', 'INNER',
    'INSERT', 'INTO', 'IS', 'JOIN', 'LEFT', 'LIMIT', 'NOT', 'NULL', 'ON', 'OR', 'ORDER',
    'OUTER', 'RIGHT', 'SELECT', 'SET', 'TABLE', 'THEN', 'UNION', 'UPDATE', 'VALUES',
    'WHEN', 'WHERE',
  ]),
  c_like: new Set([
    'auto', 'bool', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const',
    'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'false', 'final',
    'finally', 'float', 'for', 'fun', 'if', 'implements', 'import', 'include', 'int',
    'interface', 'long', 'namespace', 'new', 'null', 'override', 'package', 'private',
    'protected', 'public', 'return', 'short', 'static', 'struct', 'super', 'switch',
    'this', 'throw', 'true', 'try', 'using', 'val', 'var', 'void', 'while',
  ]),
  bash: new Set([
    'case', 'cd', 'do', 'done', 'echo', 'elif', 'else', 'esac', 'exit', 'export', 'fi',
    'for', 'function', 'if', 'in', 'local', 'npm', 'npx', 'python', 'python3', 'return',
    'then', 'until', 'while',
  ]),
};

function resolveLanguageProfile(rawLang: string): {
  keywords: ReadonlySet<string> | null;
  hashComment: boolean;
  slashComment: boolean;
  dashComment: boolean;
  caseInsensitiveKeywords: boolean;
  isMarkup: boolean;
  isLiteral: boolean;
} {
  const lang = rawLang.trim().toLowerCase();
  if (!lang || lang === 'text' || lang === 'plain' || lang === 'txt' || lang === 'latex' || lang === 'tex' || lang === 'markdown' || lang === 'md') {
    return {
      keywords: null,
      hashComment: false,
      slashComment: false,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: false,
      isLiteral: true,
    };
  }
  if (lang === 'py' || lang === 'python') {
    return {
      keywords: LANGUAGE_KEYWORDS.python,
      hashComment: true,
      slashComment: false,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: false,
      isLiteral: false,
    };
  }
  if (lang === 'js' || lang === 'jsx' || lang === 'javascript') {
    return {
      keywords: LANGUAGE_KEYWORDS.javascript,
      hashComment: false,
      slashComment: true,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: false,
      isLiteral: false,
    };
  }
  if (lang === 'ts' || lang === 'tsx' || lang === 'typescript') {
    return {
      keywords: LANGUAGE_KEYWORDS.typescript,
      hashComment: false,
      slashComment: true,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: false,
      isLiteral: false,
    };
  }
  if (lang === 'sql') {
    return {
      keywords: LANGUAGE_KEYWORDS.sql,
      hashComment: false,
      slashComment: false,
      dashComment: true,
      caseInsensitiveKeywords: true,
      isMarkup: false,
      isLiteral: false,
    };
  }
  if (lang === 'sh' || lang === 'bash' || lang === 'shell' || lang === 'zsh') {
    return {
      keywords: LANGUAGE_KEYWORDS.bash,
      hashComment: true,
      slashComment: false,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: false,
      isLiteral: false,
    };
  }
  if (lang === 'html' || lang === 'xml' || lang === 'svg') {
    return {
      keywords: null,
      hashComment: false,
      slashComment: false,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: true,
      isLiteral: false,
    };
  }
  if (lang === 'json') {
    return {
      keywords: new Set(['true', 'false', 'null']),
      hashComment: false,
      slashComment: false,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: false,
      isLiteral: false,
    };
  }
  if (['c', 'cpp', 'c++', 'java', 'kotlin', 'kt', 'cs', 'csharp', 'go', 'rust', 'swift', 'css'].includes(lang)) {
    return {
      keywords: LANGUAGE_KEYWORDS.c_like,
      hashComment: false,
      slashComment: true,
      dashComment: false,
      caseInsensitiveKeywords: false,
      isMarkup: false,
      isLiteral: false,
    };
  }
  return {
    keywords: LANGUAGE_KEYWORDS.javascript,
    hashComment: true,
    slashComment: true,
    dashComment: false,
    caseInsensitiveKeywords: false,
    isMarkup: false,
    isLiteral: false,
  };
}

export function formatCodeLanguageLabel(rawLang: string): string {
  const clean = rawLang.trim();
  if (!clean) return 'Code';
  const lower = clean.toLowerCase();
  const displayMap: Record<string, string> = {
    js: 'JavaScript',
    javascript: 'JavaScript',
    ts: 'TypeScript',
    typescript: 'TypeScript',
    tsx: 'TSX',
    jsx: 'JSX',
    py: 'Python',
    python: 'Python',
    html: 'HTML',
    css: 'CSS',
    sql: 'SQL',
    json: 'JSON',
    bash: 'Bash',
    sh: 'Shell',
    shell: 'Shell',
    cpp: 'C++',
    'c++': 'C++',
    c: 'C',
    java: 'Java',
    kt: 'Kotlin',
    kotlin: 'Kotlin',
    latex: 'LaTeX',
    tex: 'LaTeX',
    md: 'Markdown',
    markdown: 'Markdown',
  };
  return displayMap[lower] ?? clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Tokenizes a code string into flat, non-overlapping syntax tokens.
 * Concatenating all `token.value` strings is guaranteed to reproduce `code` verbatim.
 */
export function tokenizeCode(code: string, language: string): CodeToken[] {
  if (!code) return [];
  const profile = resolveLanguageProfile(language);
  if (profile.isLiteral) {
    return [{ kind: 'plain', value: code }];
  }

  const tokens: CodeToken[] = [];
  let plainBuf = '';
  const flushPlain = () => {
    if (plainBuf) {
      tokens.push({ kind: 'plain', value: plainBuf });
      plainBuf = '';
    }
  };

  const n = code.length;
  let i = 0;

  while (i < n) {
    const ch = code[i];

    // HTML/XML comment <!-- ... -->
    if (profile.isMarkup && code.startsWith('<!--', i)) {
      flushPlain();
      const end = code.indexOf('-->', i + 4);
      const stop = end === -1 ? n : end + 3;
      tokens.push({ kind: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // HTML/XML tag names <tag or </tag
    if (profile.isMarkup && ch === '<') {
      const m = code.slice(i).match(/^<\/?[A-Za-z][A-Za-z0-9:-]*/);
      if (m) {
        flushPlain();
        tokens.push({ kind: 'keyword', value: m[0] });
        i += m[0].length;
        continue;
      }
    }

    // Block comment /* ... */
    if (profile.slashComment && ch === '/' && code[i + 1] === '*') {
      flushPlain();
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      tokens.push({ kind: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Line comment // ...
    if (profile.slashComment && ch === '/' && code[i + 1] === '/') {
      flushPlain();
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      tokens.push({ kind: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Line comment # ...
    if (profile.hashComment && ch === '#') {
      flushPlain();
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      tokens.push({ kind: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // SQL line comment -- ...
    if (profile.dashComment && ch === '-' && code[i + 1] === '-') {
      flushPlain();
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      tokens.push({ kind: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Quoted strings ('...', "...", `...`)
    if (ch === '"' || ch === "'" || ch === '`') {
      flushPlain();
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote) {
          j++;
          break;
        }
        if (quote !== '`' && code[j] === '\n') {
          break;
        }
        j++;
      }
      tokens.push({ kind: 'string', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers
    if (/\d/.test(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(code[i - 1]))) {
      const m = code.slice(i).match(/^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
      if (m) {
        flushPlain();
        tokens.push({ kind: 'number', value: m[0] });
        i += m[0].length;
        continue;
      }
    }

    // Identifiers, keywords, PascalCase types, and function calls
    if (/[A-Za-z_$]/.test(ch)) {
      const m = code.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
      if (m) {
        const word = m[0];
        const lookup = profile.caseInsensitiveKeywords ? word.toUpperCase() : word;
        if (profile.keywords && profile.keywords.has(lookup)) {
          flushPlain();
          tokens.push({ kind: 'keyword', value: word });
        } else if (code[i + word.length] === '(') {
          flushPlain();
          tokens.push({ kind: 'function', value: word });
        } else if (/^[A-Z][A-Za-z0-9]+$/.test(word)) {
          flushPlain();
          tokens.push({ kind: 'type', value: word });
        } else {
          plainBuf += word;
        }
        i += word.length;
        continue;
      }
    }

    plainBuf += ch;
    i++;
  }

  flushPlain();
  return tokens;
}
