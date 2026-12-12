const fs = require('fs/promises');
const path = require('path');
const { guardPath, toPosix } = require('./folder');
const Metadata = require('./document-metadata');
const md = require('./node_modules/markdown-it/dist/markdown-it.js')({ html: true, linkify: true, typographer: true });
md.use(Metadata.sourceLines);
md.use(require('./node_modules/markdown-it-anchor/dist/markdownItAnchor.js'), { slugify: Metadata.slug, getTokensText: Metadata.headingText });
md.use(require('./node_modules/markdown-it-footnote/dist/markdown-it-footnote.min.js'));
md.use(require('./node_modules/markdown-it-emoji/dist/markdown-it-emoji.min.js'));
// Tokenization only: use the reader's math rules without loading KaTeX.
md.use(require('./node_modules/markdown-it-texmath/texmath.js'), { engine: {}, delimiters: 'dollars' });

function extract(source) {
  const metadata = Metadata.frontmatter(source);
  const tokens = md.parse(metadata.body, {});
  const headings = [], links = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === 'heading_open') headings.push({ slug: token.attrGet('id'),
      text: Metadata.headingText(tokens[i + 1].children),
      line: token.map[0] + 1 });
    let line = token.map ? token.map[0] + 1 : 1;
    for (const child of token.children || []) {
      if (child.type === 'softbreak' || child.type === 'hardbreak') line++;
      if (child.type !== 'link_open' && child.type !== 'image') continue;
      const target = child.attrGet(child.type === 'image' ? 'src' : 'href');
      const kind = /^(https?:|mailto:)/i.test(target) || target.startsWith('//') ? 'external'
        : target.startsWith('#') ? 'anchor' : /^[a-z][a-z\d+.-]*:/i.test(target) ? 'other' : 'relative';
      links.push({ target, kind, image: child.type === 'image', line: child.meta?.sourceLine || line });
    }
  }
  return { headings, links, metadata: metadata.data ? {
    title: Metadata.text(metadata.data.title), tags: Metadata.text(metadata.data.tags) } : null };
}

class LinkIndex {
  constructor() { this.cache = new Map(); this.anchorCache = new Map(); this.root = null; }
  async build(root, files, single = false) {
    const started = performance.now();
    this.directories = new Map();
    if (root !== this.root) { this.cache.clear(); this.anchorCache.clear(); this.root = root; }
    const retained = new Set(files), skipped = [];
    for (const key of this.cache.keys()) if (!retained.has(key)) this.cache.delete(key);
    let parsed = 0;
    const parseFile = async (file) => {
      try {
        const safe = await guardPath(root, file);
        if (!safe.ok) { this.cache.delete(file); return; }
        const stat = await fs.stat(safe.path);
        if (!stat.isFile() || stat.size > 2 * 1024 * 1024) { this.cache.delete(file); skipped.push(file); return; }
        const stamp = `${stat.mtimeMs}:${stat.size}`;
        if (this.cache.get(file)?.stamp === stamp) return;
        const source = await fs.readFile(safe.path, 'utf8');
        if (Buffer.byteLength(source) > 2 * 1024 * 1024) { skipped.push(file); return; }
        this.cache.set(file, { ...extract(source), stamp }); parsed++;
      } catch { this.cache.delete(file); skipped.push(file); }
    }
    for (let i = 0; i < files.length; i += 16) await Promise.all(files.slice(i, i + 16).map(parseFile));
    const problems = [], backlinks = {}, metadata = {};
    const destinations = new Map();
    const resolve = async (candidate) => {
      if (destinations.has(candidate)) return destinations.get(candidate);
      const result = await this.resolve(root, candidate).catch(() => ({ error: 'missing' }));
      destinations.set(candidate, result); return result;
    };
    for (const [file, entry] of this.cache) {
      if (entry.metadata) metadata[file] = entry.metadata;
      for (const link of entry.links) {
        if (!['relative', 'anchor'].includes(link.kind)) continue;
        let target, anchor;
        try {
          const hash = link.target.indexOf('#');
          target = decodeURIComponent((hash < 0 ? link.target : link.target.slice(0, hash)).split('?')[0]);
          anchor = hash < 0 ? '' : decodeURIComponent(link.target.slice(hash + 1));
        } catch { problems.push({ file, ...link, label: link.image ? 'missing image' : 'missing file' }); continue; }
        const absolute = target ? path.resolve(target.startsWith('/') ? root : path.dirname(path.join(root, file)), target.replace(/^\//, '')) : path.join(root, file);
        const result = await resolve(absolute);
        const report = (label, correct) => problems.push({ file, ...link, label, ...(correct ? { correct } : {}) });
        if (result.error) { report(result.error === 'missing' ? link.image ? 'missing image' : 'missing file' : result.error); continue; }
        if (result.caseMismatch) report('case mismatch', result.correct);
        const destination = result.file;
        const indexed = this.cache.get(destination);
        // Single-file mode checks target headings on demand, but never adds
        // those documents' outgoing links or backlinks to the source index.
        const headings = indexed?.headings || (single && anchor ? await this.targetHeadings(root, destination) : null);
        const heading = anchor && headings?.find(h => h.slug === anchor);
        if (anchor && headings && !heading) report('missing heading');
        if (!single && !link.image && destination !== file && indexed) {
          (backlinks[destination] ||= []).push({ file, line: link.line, heading: heading?.text || '' });
        }
      }
    }
    problems.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    return { root, single, problems, backlinks, metadata, skipped, stats: {
      files: this.cache.size, parsed, milliseconds: performance.now() - started,
      heapBytes: process.memoryUsage().heapUsed } };
  }
  async targetHeadings(root, file) {
    if (!/\.(md|markdown|mdown|txt)$/i.test(file) || file.split('/').some(part => part.startsWith('.') || ['node_modules','dist','build'].includes(part))) return null;
    try {
      const safe = await guardPath(root, file);
      if (!safe.ok) return null;
      const stat = await fs.stat(safe.path);
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return null;
      const stamp = `${stat.mtimeMs}:${stat.size}`;
      if (this.anchorCache.get(file)?.stamp === stamp) return this.anchorCache.get(file).headings;
      const source = await fs.readFile(safe.path, 'utf8');
      if (Buffer.byteLength(source) > 2 * 1024 * 1024) return null;
      const headings = extract(source).headings;
      this.anchorCache.set(file, { stamp, headings });
      return headings;
    } catch { return null; }
  }
  async directory(root, candidate) {
    if (!this.directories.has(candidate)) {
      const safe = await guardPath(root, candidate);
      if (!safe.ok) throw Error('outside');
      const names = await fs.readdir(safe.path);
      this.directories.set(candidate, { names: new Set(names), lower: new Map(names.map(name => [name.toLowerCase(), name])) });
    }
    return this.directories.get(candidate);
  }
  async resolve(root, candidate) {
    const safe = await guardPath(root, candidate);
    if (!safe.ok) return { error: safe.reason === 'outside' ? 'outside folder' : 'missing' };
    let actual = root;
    for (const part of path.relative(root, candidate).split(path.sep).filter(Boolean)) {
      const { names, lower } = await this.directory(root, actual);
      const name = names.has(part) ? part : lower.get(part.toLowerCase());
      if (!name) return { error: 'missing' };
      actual = path.join(actual, name);
    }
    const correct = toPosix(path.relative(root, actual));
    const caseMismatch = toPosix(path.relative(root, candidate)) !== correct;
    let target = safe.path;
    if ((await fs.stat(target)).isDirectory()) {
      const names = await fs.readdir(target);
      const readme = names.find(n => n.toLowerCase() === 'readme.md');
      if (!readme) return { error: 'points to a folder' };
      const guarded = await guardPath(root, path.join(target, readme));
      if (!guarded.ok) return { error: guarded.reason === 'outside' ? 'outside folder' : 'missing' };
      if (!(await fs.stat(guarded.path)).isFile()) return { error: 'points to a folder' };
      actual = path.join(actual, readme);
    }
    return { file: toPosix(path.relative(root, actual)), caseMismatch, correct };
  }
}
module.exports = { LinkIndex, extract };
