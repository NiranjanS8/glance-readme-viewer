/* Shared by the reader and the index worker. No filesystem access. */
(function (root) {
  const yaml = typeof module !== 'undefined' ? require('./node_modules/js-yaml/dist/js-yaml.min.js') : root.jsyaml;
  function slug(text) {
    return String(text).trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-');
  }
  function frontmatter(source) {
    const lines = source.split(/\r?\n/);
    if (lines[0] !== '---') return { body: source, data: null };
    const end = lines.findIndex((line, i) => i > 0 && (line === '---' || line === '...'));
    if (end < 0) return { body: source, data: null };
    const raw = lines.slice(0, end + 1).join('\n');
    const body = '\n'.repeat(end + 1) + lines.slice(end + 1).join('\n');
    try {
      if (new TextEncoder().encode(raw).length > 32768) throw new Error('limit');
      let depth = 0, nodes = 0;
      const data = yaml.load(lines.slice(1, end).join('\n'), { schema: yaml.JSON_SCHEMA,
        listener(event, state) {
          if (event === 'open') { if (++depth > 32 || ++nodes > 4000) throw new Error('limit'); }
          else { depth--; if (state.anchor !== null) throw new Error('anchors disabled'); }
        } });
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('mapping required');
      return { body, data, raw };
    } catch { return { body, data: null, raw, error: true }; }
  }
  function text(value) {
    if (Array.isArray(value)) return value.map(text).join(', ');
    return value && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
  }
  function headingText(tokens) {
    return tokens.filter(token => ['text', 'code_inline'].includes(token.type))
      .map(token => token.content).join('');
  }
  // Attach source positions while Markdown-it still knows each inline rule's
  // consumed range. This covers references/autolinks and multiline paragraphs.
  function sourceLines(md) {
    md.core.ruler.before('inline', 'source-lines', (state) => {
      for (const token of state.tokens) if (token.type === 'inline' && token.map) {
        token.meta = { ...token.meta, sourceLine: token.map[0] + 1 };
      }
    });
    md.inline.parse = (source, parser, env, tokens) => {
      const base = env.__sourceLine || 1;
      const state = new md.inline.State(source, parser, env, tokens);
      const starts = [0];
      for (let i = 0; i < source.length; i++) if (source[i] === '\n') starts.push(i + 1);
      const lineAt = position => {
        let lo = 0, hi = starts.length;
        while (lo + 1 < hi) { const mid = (lo + hi) >>> 1; if (starts[mid] <= position) lo = mid; else hi = mid; }
        return base + lo;
      };
      // Instrument each rule locally through State.push, which is also used
      // for nested image/link tokens. Token extraction remains parser-based.
      const push = state.push.bind(state);
      state.push = (type, tag, nesting) => {
        const token = push(type, tag, nesting);
        token.meta = { ...token.meta, sourceLine: lineAt(state.pos) };
        return token;
      };
      md.inline.tokenize(state);
      for (const rule of md.inline.ruler2.getRules('')) rule(state);
    };
    md.core.ruler.at('inline', (state) => {
      for (const token of state.tokens) if (token.type === 'inline') {
        state.env.__sourceLine = token.meta?.sourceLine || 1;
        parseInline(token, state);
      }
      delete state.env.__sourceLine;
    });
    function parseInline(token, state) { md.inline.parse(token.content, state.md, state.env, token.children); }
    md.core.ruler.push('render-source-lines', (state) => {
      for (const token of state.tokens) {
        if (token.map && token.nesting !== -1) token.attrSet('data-line', String(token.map[0] + 1));
        for (const child of token.children || []) if (child.type === 'link_open' || child.type === 'image') {
          child.attrSet('data-line', String(child.meta?.sourceLine || token.map?.[0] + 1 || 1));
        }
      }
    });
  }
  const api = { slug, frontmatter, text, sourceLines, headingText };
  if (typeof module !== 'undefined') module.exports = api;
  else root.DocumentMetadata = api;
})(globalThis);
