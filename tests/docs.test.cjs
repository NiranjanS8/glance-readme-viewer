const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { extract, LinkIndex } = require('../link-index');
const Metadata = require('../document-metadata');
const QuickOpen = require('../quick-open');
const { scanMarkdown } = require('../folder');

test('bounded safe frontmatter, literal HTML, invalid/unclosed blocks and other formats', () => {
  const result = Metadata.frontmatter('---\ntitle: "<script>alert(1)</script>"\ndate: 2026-12-12\ntags: [one, two]\ninfo: {author: me}\n---\n# Body');
  assert.equal(result.data.title, '<script>alert(1)</script>');
  assert.equal(result.data.date, '2026-12-12');
  assert.equal(result.body.split('\n')[6], '# Body');
  for (const yaml of ['bad: [', 'x: !!js/function function(){}', 'x: &a [1]\ny: *a', 'x: ' + '['.repeat(1000), 'x: ' + 'a'.repeat(32768)]) {
    const invalid = Metadata.frontmatter(`---\n${yaml}\n---\n# Heading`);
    assert.equal(invalid.error, true); assert.ok(invalid.body.endsWith('# Heading'));
  }
  for (const source of ['---\n# Just a rule', '+++\ntitle = "toml"\n+++', '{"title":"json"}\n# Heading']) {
    assert.equal(Metadata.frontmatter(source).body, source);
    assert.equal(Metadata.frontmatter(source).data, null);
  }
});

test('token extraction keeps duplicate slugs and exact source lines, ignores code and metadata', () => {
  const source = ['---','title: "[not a link](no.md)"','---','# Same','', '# Same','',
    '[first](one.md)','next [ref][id]','![image](picture.png)','<https://example.com>',
    '`[code](ignored.md)`','', '```md','[fenced](ignored.md)','```','',
    '[id]: two.md#same-1', '', '> [nested](nested.md)', '', '- [list](list.md)', '',
    'note[^1]', '', '[^1]: [footnote](foot.md)'].join('\n');
  const doc = extract(source);
  assert.deepEqual(doc.headings.map(h => h.slug), ['same', 'same-1']);
  assert.deepEqual(doc.links.map(l => [l.target, l.line]), [
    ['one.md',8], ['two.md#same-1',9], ['picture.png',10], ['https://example.com',11],
    ['nested.md',20], ['list.md',22], ['foot.md',26]
  ]);
  const parser = require('markdown-it')({ html: true, linkify: true }).use(Metadata.sourceLines)
    .use(require('markdown-it-anchor'), { slugify: Metadata.slug });
  const html = parser.render(Metadata.frontmatter(source).body);
  assert.match(html, /href="two.md#same-1" data-line="9"/);
  assert.match(html, /id="same-1"/);
  parser.use(require('markdown-it-texmath'), { engine: {}, delimiters: 'dollars' });
  const mathHeading = '# Equation $_x_$\n\n# Equation $_x_$';
  assert.deepEqual(extract(mathHeading).headings.map(h => h.slug),
    parser.parse(mathHeading, {}).filter(t => t.type === 'heading_open').map(t => t.attrGet('id')));
});

test('offline checker, backlinks, file stamps, mutations, ignored directories and single-file mode', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'glance-docs-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'docs')); await fs.mkdir(path.join(root, 'empty'));
  await fs.mkdir(path.join(root, 'node_modules'));
  await fs.writeFile(path.join(root, 'node_modules/skip.md'), '[broken](none.md)');
  await fs.writeFile(path.join(root, 'docs/README.md'), '# Heading\n\n# Heading');
  await fs.writeFile(path.join(root, 'a.md'), '# Start\n[good](docs/README.md#heading-1)\n[again](docs/README.md)\n[bad](absent.md)\n![bad](absent.png)\n[anchor](#lost)\n[out](../outside.md)\n[dir](empty)\n[okay](docs)\n[external](https://example.com)\n[bad heading](docs/README.md#lost)\n[case](docs/readme.md)');
  const index = new LinkIndex(); const files = (await scanMarkdown(root)).files;
  assert.ok(!files.some(file => file.includes('node_modules')));
  const result = await index.build(root, files);
  assert.deepEqual(new Set(result.problems.map(p => p.label)), new Set(['missing file','missing image','missing heading','outside folder','points to a folder','case mismatch']));
  assert.equal(result.backlinks['docs/README.md'][0].heading, 'Heading');
  assert.equal(result.problems.find(p => p.label === 'case mismatch').correct, 'docs/README.md');
  assert.equal((await index.build(root, files)).stats.parsed, 0);
  await fs.writeFile(path.join(root, 'a.md'), '# Start\n[good](docs/README.md#heading)');
  const changed = await index.build(root, files);
  assert.equal(changed.stats.parsed, 1); assert.equal(changed.problems.length, 0);
  const single = await index.build(root, ['a.md'], true);
  assert.deepEqual(single.backlinks, {});
  await fs.writeFile(path.join(root, 'a.md'), '# Start\n[bad](docs/README.md#lost)');
  assert.equal((await index.build(root, ['a.md'], true)).problems[0].label, 'missing heading');
  await fs.unlink(path.join(root, 'docs/README.md'));
  const missing = await index.build(root, ['a.md']);
  assert.equal(missing.problems[0].label, 'missing file');
  await fs.writeFile(path.join(root, 'huge.md'), Buffer.alloc(2 * 1024 * 1024 + 1));
  assert.deepEqual((await index.build(root, ['a.md','huge.md'])).skipped, ['huge.md']);
});

test('metadata fuzzy matching stays below path matches and returns no filename highlight', () => {
  const a = QuickOpen.entry('z.md'); a.metadata = 'installation guide deployment';
  const b = QuickOpen.entry('install.md');
  const result = QuickOpen.search([a,b], 'inst');
  assert.equal(result[0].item.path, 'install.md'); assert.equal(result[1].positions.size, 0);
  assert.equal(QuickOpen.search([a,b], 'guide deploy')[0].item.path, 'z.md');
});
