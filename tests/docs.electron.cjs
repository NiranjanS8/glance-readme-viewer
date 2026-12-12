// Run: node_modules/.bin/electron tests/docs.electron.cjs
// Exercises the real isolated preload and reader, with filesystem IPC fixtures.
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-docs-ui-'));
app.setPath('userData', path.join(temp, 'profile'));
app.disableHardwareAcceleration();
let preference = false, title = '', report = '';
const source = '---\ntitle: Metadata title\ndate: 2026-12-12\ntags: [alpha, beta]\nnested: {author: me}\nmalicious: "<script>window.attacked=true</script>"\nlong: ' + 'long '.repeat(120) + '\n---\n# Heading\n\n[missing](none.md)\n\n## Second\n';
const doc = { mode: 'folder', filePath: path.join(temp, 'README.md'), relativePath: 'README.md', content: source };
const snapshot = { root: temp, single: false, checking: false,
  metadata: { 'README.md': { title: 'Metadata title', tags: 'alpha beta' } },
  backlinks: { 'README.md': [{ file: 'source.md', line: 3, heading: 'Heading' }] },
  problems: [{ file: 'README.md', line: 11, target: 'none.md', label: 'missing file' }] };
ipcMain.on('reading:initial', event => { event.returnValue = { size: 100, width: 'default', spacing: 'default' }; });
ipcMain.handle('files:recent', () => []);
ipcMain.handle('toc:get-enabled', () => true);
ipcMain.handle('frontmatter:get', () => preference);
ipcMain.handle('links:get', () => snapshot);
ipcMain.handle('links:open', () => ({ status: 'ok', document: doc }));
ipcMain.handle('clipboard:write-text', (_event, value) => { report = value; return true; });
ipcMain.on('frontmatter:set', (_event, value) => { preference = value; });
ipcMain.on('window:setTitle', (_event, value) => { title = value; });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const deadline = setTimeout(() => { console.error('UI test timed out'); app.exit(1); }, 25000);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: {
    preload: path.resolve(__dirname, '../preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true
  } });
  const errors = [];
  win.webContents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push(message); });
  const js = expression => win.webContents.executeJavaScript(expression);
  await win.loadFile(path.resolve(__dirname, '../index.html'));
  win.webContents.send('folder:opened', { root: temp, name: 'docs', files: ['README.md','source.md'], document: doc });
  await pause(400);
  assert.equal(await js("document.querySelector('.frontmatter-toggle').getAttribute('aria-expanded')"), 'false');
  assert.equal(await js("!!document.querySelector('.frontmatter script') || !!window.attacked"), false);
  assert.equal(title, 'Metadata title - README.md');
  assert.equal(await js("document.querySelector('h1').dataset.line"), '9');
  await js("document.querySelector('.frontmatter-toggle').click()"); await pause(30);
  assert.equal(preference, true);
  assert.equal(await js("document.querySelector('.frontmatter-values').hidden"), false);
  assert.match(await js("document.querySelector('.backlinks').textContent"), /source.md Heading/);
  win.webContents.send('links:show'); await pause(50);
  assert.equal(await js("document.querySelector('#linksSummary').textContent"), '1 problem in 1 file');
  await js("document.querySelector('#copyLinkReport').click()"); await pause(30);
  assert.equal(report, 'README.md:11 missing file none.md');
  await js("document.querySelector('#linksResults button').click()"); await pause(100);
  assert.equal(await js("document.activeElement.id"), 'readingPane');
  assert.equal(await js("CSS.highlights.has('glance-link-target')"), true);
  win.webContents.send('view:quick-open'); await pause(30);
  await js("document.querySelector('#quickInput').value='metadata';document.querySelector('#quickInput').dispatchEvent(new Event('input'))");
  assert.match(await js("document.querySelector('#quickResults').textContent"), /README.md/);
  await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  for (const theme of ['light','dark']) {
    await js(`document.documentElement.dataset.theme='${theme}'`);
    assert.equal(await js("getComputedStyle(document.querySelector('.frontmatter-toggle')).fontSize"), '13px');
  }
  assert.deepEqual(errors, []);
  console.log('Reader UI: frontmatter safety, persistence, title, lines, backlinks, checker, copy, navigation, Quick Open and themes passed');
  win.destroy(); clearTimeout(deadline); app.exit(0);
}).catch(error => { console.error(error); clearTimeout(deadline); app.exit(1); });
