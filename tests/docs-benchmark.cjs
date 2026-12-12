// Worker benchmark plus host event-loop heartbeat; no Electron UI claim.
const { Worker } = require('node:worker_threads');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'glance-index-benchmark-'));
  const files = Array.from({ length: 2000 }, (_, i) => `guide-${i}.md`);
  for (let i = 0; i < files.length; i += 50) await Promise.all(files.slice(i, i + 50).map((file, offset) =>
    fs.writeFile(path.join(root, file), `---\ntitle: Guide ${i + offset}\ntags: [api, reference]\n---\n# Guide\n\n${'Reading prose with `code`. '.repeat(40)}\n\n## Install\n\n[Next](guide-${(i + offset + 1) % files.length}.md#install)\n![image](missing.png)\n[site](https://example.com)\n`)));
  const worker = new Worker(path.join(__dirname, '../link-index-worker.js'));
  let beats = 0, maxGap = 0, previous = performance.now();
  const timer = setInterval(() => { const now = performance.now(); maxGap = Math.max(maxGap, now - previous); previous = now; beats++; }, 10);
  try {
    const run = id => new Promise((resolve, reject) => {
      worker.once('message', resolve); worker.once('error', reject);
      worker.postMessage({ id, root, files, single: false });
    });
    const cold = await run(1); const cached = await run(2);
    console.log(JSON.stringify({ cold: cold.result?.stats || cold, cached: cached.result?.stats || cached, heartbeat: { beats, maxGapMs: maxGap } }, null, 2));
  } finally { clearInterval(timer); await worker.terminate(); await fs.rm(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
