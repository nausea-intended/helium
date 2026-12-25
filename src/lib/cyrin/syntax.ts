/**
 * Authentic VS Code Dark+ syntax highlighter returning safe HTML spans.
 */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const RUST_CONTROL = new Set([
  'if', 'else', 'while', 'for', 'in', 'loop', 'break', 'continue', 'return',
  'match', 'as', 'where', 'async', 'await', 'use', 'mod',
]);
const RUST_KEYWORDS = new Set([
  'fn', 'let', 'mut', 'const', 'pub', 'struct', 'enum', 'impl', 'trait',
  'ref', 'self', 'Self', 'true', 'false', 'move', 'type', 'unsafe',
]);
const TS_CONTROL = new Set([
  'import', 'export', 'from', 'return', 'if', 'else', 'for', 'while',
  'switch', 'case', 'break', 'try', 'catch', 'throw', 'await', 'as',
]);
const TS_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'new', 'async', 'interface', 'type',
  'true', 'false', 'null', 'undefined', 'void', 'typeof', 'class', 'extends',
]);

export function highlightCode(code: string, lang: string): string {
  if (!code) return '';

  if (lang === 'json') {
    const escaped = escapeHtml(code);
    return escaped.replace(
      /(&quot;|")(\\.|[^"\\])*(&quot;|")(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?([eE][+-]?\d+)?/g,
      (match, _q1, _s, _q2, colon, bool) => {
        if (colon) {
          const key = match.slice(0, match.length - colon.length);
          return `<span class="text-[#9CDCFE]">${key}</span>${colon}`;
        }
        if (bool) return `<span class="text-[#569CD6]">${match}</span>`;
        if (match.startsWith('"')) return `<span class="text-[#CE9178]">${match}</span>`;
        return `<span class="text-[#B5CEA8]">${match}</span>`;
      }
    );
  }

  if (lang === 'rvcf' || lang === 'rvsl' || lang === 'rvsp') {
    return code
      .split('\n')
      .map((line) => {
        const trimmed = line.trimStart();
        if (trimmed.startsWith('#')) {
          return `<span class="text-[#6A9955]">${escapeHtml(line)}</span>`;
        }
        const eq = line.indexOf('=');
        if (eq > 0 && lang !== 'rvsp') {
          return `<span class="text-[#9CDCFE]">${escapeHtml(line.slice(0, eq))}</span><span class="text-[#D4D4D4]">=</span><span class="text-[#CE9178]">${escapeHtml(line.slice(eq + 1))}</span>`;
        }
        return escapeHtml(line).replace(
          /^(\s*)(verify|notify|pack|build|run|set)(\b)/,
          '$1<span class="text-[#C586C0]">$2</span>$3'
        );
      })
      .join('\n');
  }

  if (lang === 'markdown') {
    return code
      .split('\n')
      .map((line) => {
        if (/^#{1,6}\s/.test(line)) {
          return `<span class="text-[#569CD6] font-semibold">${escapeHtml(line)}</span>`;
        }
        return escapeHtml(line)
          .replace(/(`[^`]+`)/g, '<span class="text-[#CE9178]">$1</span>')
          .replace(/(\*\*[^*]+\*\*)/g, '<span class="text-[#D4D4D4] font-semibold">$1</span>');
      })
      .join('\n');
  }

  if (lang === 'rust' || lang === 'typescript' || lang === 'javascript') {
    const control = lang === 'rust' ? RUST_CONTROL : TS_CONTROL;
    const keywords = lang === 'rust' ? RUST_KEYWORDS : TS_KEYWORDS;
    const tokenRe =
      /\/\/.*$|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?:\s*\()?/gm;
    let out = '';
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(code)) !== null) {
      out += escapeHtml(code.slice(last, m.index));
      const raw = m[0];
      if (raw.startsWith('//')) {
        out += `<span class="text-[#6A9955]">${escapeHtml(raw)}</span>`;
      } else if (raw.startsWith('"') || raw.startsWith("'") || raw.startsWith('`')) {
        out += `<span class="text-[#CE9178]">${escapeHtml(raw)}</span>`;
      } else if (/^\d/.test(raw)) {
        out += `<span class="text-[#B5CEA8]">${raw}</span>`;
      } else {
        const hasParen = raw.endsWith('(');
        const ident = hasParen ? raw.slice(0, -1).trimEnd() : raw;
        const suffix = hasParen ? raw.slice(ident.length) : '';
        if (control.has(ident)) {
          out += `<span class="text-[#C586C0]">${escapeHtml(ident)}</span>${escapeHtml(suffix)}`;
        } else if (keywords.has(ident)) {
          out += `<span class="text-[#569CD6]">${escapeHtml(ident)}</span>${escapeHtml(suffix)}`;
        } else if (hasParen) {
          out += `<span class="text-[#DCDCAA]">${escapeHtml(ident)}</span>${escapeHtml(suffix)}`;
        } else if (/^[A-Z][A-Za-z0-9_]*$/.test(ident)) {
          out += `<span class="text-[#4EC9B0]">${escapeHtml(ident)}</span>${escapeHtml(suffix)}`;
        } else {
          out += `<span class="text-[#9CDCFE]">${escapeHtml(ident)}</span>${escapeHtml(suffix)}`;
        }
      }
      last = tokenRe.lastIndex;
    }
    out += escapeHtml(code.slice(last));
    return out;
  }

  return escapeHtml(code);
}
