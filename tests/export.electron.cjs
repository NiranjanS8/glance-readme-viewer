// Run from readme-viewer: node_modules/.bin/electron tests/export.electron.cjs
// Uses temporary fixtures and replaces native save/print dialogs for automation.
const { app, BrowserWindow, dialog, nativeTheme, ipcMain } = require('electron');
ipcMain.on('reading:initial', (event) => { event.returnValue = { size: 100, width: 'default', spacing: 'default', focus: false }; });
const fs = require('node:fs/promises');
const sync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createExporter } = require('../export');
const temp = sync.mkdtempSync(path.join(os.tmpdir(), 'glance-export-smoke-'));
app.setPath('userData', path.join(temp, 'profile'));
app.disableHardwareAcceleration();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const deadline = setTimeout(() => { console.error('Export smoke test timeout'); app.exit(1); }, 60000);
app.whenReady().then(async () => {
  const filename = path.join(temp, 'README & (test).md');
  await fs.writeFile(filename, '# Export test');
  await fs.writeFile(path.join(temp, 'local.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="70"><rect width="300" height="70" fill="white" stroke="black"/><text x="10" y="40">Local image</text></svg>');
  await fs.writeFile(path.join(temp, 'large.png'), Buffer.alloc(5 * 1024 * 1024 + 1));
  const parent = new BrowserWindow({ show: false, webPreferences: {
    preload: path.resolve(__dirname, '../preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true
  } });
  await parent.loadURL('data:text/html,<title>Export smoke controller</title>');
  let destination = path.join(temp, 'output.html');
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: destination });
  const exporter = createExporter({ getWindow: () => parent,
    getDocument: () => ({ filePath: filename, root: temp, revision: 1 }),
    getExportFolder: () => null, setExportFolder() {}, stateChanged() {} });
  const html = `<h1 id="first">Export test</h1>
    <p><a href="#second">anchor</a> <a href="other.md">relative</a>
    <a href="https://example.com">external</a> <a href="https://example.com/">https://example.com/</a></p>
    <img data-export-src="glance-file://local/local.svg" alt="local">
    <img data-export-src="glance-file://local/large.png" alt="too large">
    <img data-export-src="glance-file://local/missing.png" alt="missing">
    <img src="https://example.com/badge.png" alt="badge">
    <table><tr><th>Feature</th><th>Result</th></tr><tr><td>Table</td><td>Works</td></tr></table>
    ${['note','tip','important','warning','caution'].map(kind => `<blockquote class="alert alert-${kind}" data-alert-label="${kind}"><p>Quiet alert</p></blockquote>`).join('')}
    <span class="math-source math-block" data-tex="x^2 + y^2" data-display="true"></span>
    <div class="mermaid-block" data-mermaid-source="flowchart LR&#10;A[Read] --&gt; B[Export]"></div>
    <div class="mermaid-block" data-mermaid-source="flowchart LR&#10;A[&quot;&lt;img src=x onerror=alert(1)&gt;&quot;] --&gt; B[Safe]"></div>
    <script>window.__glanceAttack=true</script>
    <img src="x" onerror="window.__glanceAttack=true">
    <a href="javascript:alert(1)">unsafe</a><iframe srcdoc="<script>alert(1)</script>"></iframe>
    <h2 id="second">Second heading</h2>
    <pre><code>${'long code '.repeat(40)}</code></pre>
    <pre><code>${'long block\n'.repeat(45)}</code></pre>
    ${'<h2>More reading</h2><p>'.concat('Prose for page breaks. '.repeat(100), '</p>').repeat(8)}
    <section class="footnotes"><ol><li id="fn1">A footnote <a href="#first">back</a></li></ol></section>`;
  await parent.webContents.executeJavaScript(`window.testNotices=[];window.api.onExportNotice(x=>window.testNotices.push(x));window.api.onExportSnapshotRequest(id=>window.api.sendExportSnapshot(id,${JSON.stringify(html)}));`);
  async function run(kind) {
    exporter.start(kind);
    for (let i = 0; i < 600 && exporter.busy(); i++) await pause(50);
    assert.equal(exporter.busy(), false);
    const notices = await parent.webContents.executeJavaScript('window.testNotices');
    assert.match(notices.at(-1).message, /^Exported to /);
  }
  await run('html');
  const output = await fs.readFile(destination, 'utf8');
  assert.ok(!/<script\b|<iframe\b|\bonerror\s*=|href="javascript:/i.test(output));
  assert.ok(output.includes('data:font/woff2;base64,'));
  assert.ok(output.includes('diagram-light') && output.includes('diagram-dark'));
  assert.ok(!output.includes('data-export-src') && !output.includes('glance-file:'));
  const viewer = new BrowserWindow({ show: false, width: 1000, height: 1000,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'glance-export-check' } });
  viewer.webContents.session.webRequest.onBeforeRequest((details, callback) => callback({ cancel: /^https?:/.test(details.url) }));
  for (const theme of ['light','dark']) {
    nativeTheme.themeSource = theme;
    await viewer.loadFile(destination);
    const result = await viewer.webContents.executeJavaScript(`({
      scripts: document.querySelectorAll('script,iframe,[onerror],a[href^="javascript:"]').length,
      attack: Boolean(window.__glanceAttack),
      local: document.querySelector('img[alt="local"]').src.startsWith('data:image/svg+xml'),
      remote: document.querySelector('img[alt="badge"]').getAttribute('src'),
      math: document.querySelectorAll('.katex').length,
      diagrams: document.querySelectorAll('img.diagram-light').length,
      urlCount: document.querySelectorAll('a[data-print-url]').length,
      shortCode: document.querySelectorAll('pre.short-code').length
    })`);
    assert.equal(result.scripts, 0); assert.equal(result.attack, false); assert.equal(result.local, true);
    assert.equal(result.remote, 'https://example.com/badge.png'); assert.equal(result.math, 1);
    assert.equal(result.diagrams, 2); assert.equal(result.urlCount, 1); assert.equal(result.shortCode, 1);
    const screenshot = await viewer.webContents.capturePage();
    await fs.writeFile(path.join(temp, `${theme}.png`), screenshot.toPNG());
    destination = path.join(temp, `${theme}.pdf`);
    await run('pdf');
    const pdf = await fs.readFile(destination);
    assert.ok(pdf.subarray(0, 5).toString() === '%PDF-');
    assert.ok(pdf.includes(Buffer.from('/Outlines')));
    assert.ok(pdf.includes(Buffer.from('/StructTreeRoot')));
    destination = path.join(temp, 'output.html');
  }
  exporter.dispose();
  clearTimeout(deadline);
  console.log(`PASS export smoke: sanitizer, images, math, dual diagrams, themes, PDF outline/tags. Artifacts: ${temp}`);
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
