const assert = require('node:assert/strict');
const { test } = require('node:test');
const { entry, search } = require('../quick-open');
const paths = ['docs/api/auth.md', 'docs/install.md', 'install.md', 'docs/installation.md', 'a/README.md', 'b/README.md'];
const index = paths.map((path) => entry(path));
test('ordered, case insensitive matching with AND words', () => {
  assert.equal(search(index, 'API AUTH')[0].item.path, 'docs/api/auth.md');
  assert.equal(search(index, 'auth api')[0].item.path, 'docs/api/auth.md');
  assert.equal(search(index, 'zzzz').length, 0);
  assert.equal(search(index, 'latsni').length, 0);
});
test('filename, consecutive, boundary, length and alphabetical ranking', () => {
  const first = (paths, query) => search(paths.map((path) => entry(path)), query)[0].item.path;
  assert.equal(first(['install/other.md', 'docs/install.md'], 'inst'), 'docs/install.md');
  assert.equal(first(['i-n-s-t.md', 'install.md'], 'inst'), 'install.md');
  assert.equal(first(['xauth.md', 'x-auth.md'], 'auth'), 'x-auth.md');
  assert.equal(first(['installation.md', 'install.md'], 'inst'), 'install.md');
  assert.deepEqual(search(index, 'readme').map((result) => result.item.path), ['a/README.md', 'b/README.md']);
});
test('recency precedes alphabetical remainder, including restored recents', () => {
  const results = search(index, '', new Map([['install.md', -2], ['docs/install.md', 1]]));
  assert.deepEqual(results.slice(0, 2).map((result) => result.item.path), ['docs/install.md', 'install.md']);
  assert.equal(entry('README.md').directory, '');
});
test('highlight positions and result cap', () => {
  const result = search([entry('docs/install.md')], 'inst')[0];
  assert.deepEqual([...result.positions], [5, 6, 7, 8]);
  assert.equal(search(Array.from({length: 5000}, (_, i) => entry(`docs/${i}.md`)), '').length, 50);
});
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { scanMarkdown, createTreeWatcher, guardPath } = require('../folder');
test('uncapped folder scan, deep paths, guarded reads and real watcher changes', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'glance-index-test-'));
  let watcher;
  try {
    for (let start = 0; start < 5001; start += 100) {
      await Promise.all(Array.from({ length: Math.min(100, 5001 - start) }, (_, i) =>
        fs.writeFile(path.join(root, `file-${start + i}.md`), '')));
    }
    const deep = path.join(root, ...Array(10).fill('nested'));
    await fs.mkdir(deep, { recursive: true });
    await fs.writeFile(path.join(deep, 'deep.md'), '');
    const scan = await scanMarkdown(root);
    assert.equal(scan.files.length, 5002);
    assert.equal(scan.truncated, false);
    assert.ok(scan.files.some((file) => file.endsWith('/deep.md')));
    assert.equal((await guardPath(root, '../outside.md')).reason, 'outside');
    assert.equal((await guardPath(root, 'missing.md')).reason, 'missing');
    assert.equal((await guardPath(root, scan.files[0])).ok, true);
    // Watch a small directory so this tests events without thousands of OS handles.
    let changes = 0;
    watcher = createTreeWatcher({ onChange: () => { changes += 1; } });
    watcher.watch(deep);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const waitForChange = async (before) => {
      for (let i = 0; i < 60 && changes === before; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(changes > before);
    };
    let before = changes;
    await fs.writeFile(path.join(deep, 'added.md'), '');
    await waitForChange(before);
    before = changes;
    await fs.writeFile(path.join(deep, 'added.md'), '# Changed content');
    await waitForChange(before);
    before = changes;
    await fs.rename(path.join(deep, 'added.md'), path.join(deep, 'renamed.md'));
    await waitForChange(before);
    before = changes;
    await fs.unlink(path.join(deep, 'renamed.md'));
    await waitForChange(before);
  } finally {
    if (watcher) watcher.stop();
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('glance-index-test-'));
    await fs.rm(root, { recursive: true, force: true });
  }
});
