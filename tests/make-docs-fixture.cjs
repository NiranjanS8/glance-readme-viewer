// Creates disposable manual-test folders; never modifies a user's project.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
(async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'glance-docs-manual-'));
  const root = path.join(base, 'docs');
  for (const directory of ['with-readme','without-readme','node_modules']) await fs.mkdir(path.join(root, directory), { recursive: true });
  const source = `---
title: Deployment handbook
date: 2026-12-12
tags: [release, operations, guide, fourth]
owner:
  team: Documentation
  contact:
    name: Example
    detail: {region: local}
malicious: '<script>window.attacked=true</script><img src=x onerror=alert(1)>'
long: '${'A long metadata value. '.repeat(35)}'
---
# Docs maintenance fixture

Find the word Documentation while the frontmatter is collapsed.

## Install

Links to inspect:

[Missing file](missing.md)
[Missing heading](#not-a-heading)
![Missing image](missing.png)
[Wrong case](target.md#target)
[Outside folder](../outside.md)
[Directory with README](with-readme)
[Directory without README](without-readme)
[Target heading](Target.md#target)
[Reference link][target]

~~~md
[Ignored fenced link](should-not-be-checked.md)
~~~

\`[Ignored inline link](also-not-checked.md)\`

[target]: Target.md#target
`;
  const files = {
    'README.md': source,
    'Target.md': '# Target\n\nLook for linked from below.\n',
    'another.md': '# Another source\n\n[One](Target.md#target)\n\n[Two](Target.md)\n',
    'isolated.md': '# No backlinks\n\nNothing links to this document.\n',
    'invalid.md': '---\ntitle: [unclosed array\n---\n# Invalid YAML\n',
    'unclosed.md': '---\ntitle: no closing delimiter\n\n# Ordinary content\n',
    'rule.md': '---\n\n# A horizontal rule\n\nThis is ordinary Markdown.\n',
    'with-readme/README.md': '# Directory readme\n',
    'node_modules/ignored.md': '[Ignored directory](absent.md)'
  };
  await Promise.all(Object.entries(files).map(([name, content]) => fs.writeFile(path.join(root, name), content)));
  await fs.writeFile(path.join(base, 'outside.md'), '# Must not be read by the docs-folder checker');
  await fs.writeFile(path.join(base, 'single.md'), '---\ntitle: Single document\n---\n# Single\n\n[Missing](missing.md)\n[Bad heading](#absent)\n');
  const large = path.join(base, 'large'); await fs.mkdir(large);
  for (let start = 0; start < 2000; start += 50) await Promise.all(Array.from({ length: 50 }, (_, offset) => {
    const i = start + offset;
    return fs.writeFile(path.join(large, `guide-${i}.md`), `# Guide ${i}\n\n[Next](guide-${(i + 1) % 2000}.md)\n[Missing](absent.md)\n`);
  }));
  console.log(`Docs folder: ${root}\nSingle file: ${path.join(base, 'single.md')}\nLarge folder: ${large}`);
})().catch(error => { console.error(error); process.exitCode = 1; });
