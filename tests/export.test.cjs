const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const sync = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const assets = require('../export-assets');

test('PDF locale, margins, accessible options and escaped footer', () => {
  assert.equal(assets.paperSize('en-US'), 'Letter');
  assert.equal(assets.paperSize('en-CA'), 'Letter');
  assert.equal(assets.paperSize('en-IN'), 'A4');
  const options = assets.pdfOptions('a & <script>alert(1)</script>.md', 'en-US');
  assert.equal(options.generateDocumentOutline, true);
  assert.equal(options.generateTaggedPDF, true);
  assert.equal(options.printBackground, true);
  assert.equal(options.margins.left, 18 / 25.4);
  assert.ok(!options.footerTemplate.includes('<script>'));
  assert.ok(options.footerTemplate.includes('&lt;script&gt;'));
  assert.ok(options.footerTemplate.includes('pageNumber') && options.footerTemplate.includes('totalPages'));
});

test('embedded styles use offline woff2, include math only on demand and keep print light', async () => {
  const plain = await assets.exportStyles(false);
  const math = await assets.exportStyles(true);
  assert.equal(plain.fontsEmbedded, true);
  assert.ok(Buffer.byteLength(plain.css) < 600 * 1024);
  assert.ok(plain.css.includes('prefers-color-scheme: dark'));
  assert.ok(plain.css.includes('@media print'));
  assert.ok(plain.css.includes('--bg: #FFFFFF'));
  assert.ok(plain.css.includes('--reading-scale: 1; --reading-width: 720px; --reading-leading: 1.65;'));
  assert.ok(!plain.css.includes('KaTeX_Main'));
  assert.ok(math.css.includes('KaTeX_Main'));
  assert.ok(!math.css.includes('url(fonts/'));
  assert.ok(!math.css.includes('.ttf') && !math.css.includes('.woff)'));
  assert.equal(assets.CSP, "default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; font-src data:");
});

test('image reads enforce root, single/total caps and missing-file handling', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'glance-export-images-'));
  try {
    await fs.writeFile(path.join(root, 'small & (test).png'), Buffer.from([137, 80, 78, 71]));
    await fs.writeFile(path.join(root, 'big.png'), Buffer.alloc(assets.MAX_IMAGE + 1));
    const url = 'glance-file://local/small%20%26%20(test).png';
    const result = await assets.inlineImages(root, [url, 'glance-file://local/big.png',
      'glance-file://local/missing.png', 'glance-file://local/%2e%2e%2foutside.png', 'https://example.com/badge.png']);
    assert.ok(result[0].data.startsWith('data:image/png;base64,'));
    assert.equal(result[1].reason, 'image size limit');
    assert.ok(result.slice(2).every((item) => !item.data));
    const capped = await assets.inlineImages(root, [url], { bytes: assets.MAX_IMAGES - 1 });
    assert.equal(capped[0].reason, 'image size limit');
  } finally {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('glance-export-images-'));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('atomic writes replace on success and leave no partial output on rename failure', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'glance-export-write-'));
  try {
    const target = path.join(root, 'file & (draft).html');
    await fs.writeFile(target, 'previous');
    await assets.atomicWrite(target, 'complete');
    assert.equal(await fs.readFile(target, 'utf8'), 'complete');
    const directory = path.join(root, 'directory.html');
    await fs.mkdir(directory);
    await assert.rejects(assets.atomicWrite(directory, 'no partial file'));
    assert.deepEqual((await fs.readdir(root)).sort(), ['directory.html', 'file & (draft).html']);
    assert.equal(assets.failureReason({ code: 'ENOSPC' }), 'disk full');
    assert.equal(assets.failureReason({ code: 'EPERM' }), 'permission denied');
  } finally {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('glance-export-write-'));
    await fs.rm(root, { recursive: true, force: true });
  }
});

function harness() {
  const handlers = new Map();
  const sent = [];
  const writes = [];
  const revealed = [];
  const pdfCalls = [];
  const printCalls = [];
  const appContents = { mainFrame: {}, send: (...args) => sent.push(args) };
  const appWindow = { webContents: appContents };
  let active = { filePath: 'C:\\docs\\file.md', root: 'C:\\docs', revision: 1 };
  let worker;
  let savedFolder;
  let dialogResult = { canceled: false, filePath: 'C:\\exports\\selected.html' };
  const mocks = {
    BrowserWindow: class {
      constructor() {
        worker = this;
        this.webContents = { mainFrame: {}, session: { setPermissionRequestHandler() {}, webRequest: { onBeforeRequest() {} } },
          setWindowOpenHandler() {}, on() {}, printToPDF: async (options) => { pdfCalls.push(options); return Buffer.from('%PDF-'); },
          print: (options, callback) => { printCalls.push(options); callback(true); } };
      }
      async loadFile() {} isDestroyed() { return false; } destroy() {}
    },
    ipcMain: { on: (name, handler) => handlers.set(name, handler), handle: (name, handler) => handlers.set(name, handler) },
    app: { getVersion: () => '0.1.4', getSystemLocale: () => 'en-US' },
    dialog: { showSaveDialog: async () => dialogResult },
    shell: { showItemInFolder: (file) => revealed.push(file) }
  };
  const context = vm.createContext({ module: { exports: {} }, process: { platform: 'win32' }, Buffer, URL, setTimeout, clearTimeout,
    __dirname: path.join(__dirname, '..'), require: (name) => {
      if (name === 'electron') return mocks;
      if (name === './folder') return require('../folder');
      if (name === './export-assets') return { ...assets, exportStyles: async () => ({ css: '', fontsEmbedded: true }),
        atomicWrite: async (...args) => writes.push(args) };
      return require(name);
    } });
  vm.runInContext(sync.readFileSync(path.join(__dirname, '../export.js'), 'utf8'), context);
  const exporter = context.module.exports.createExporter({ getWindow: () => appWindow, getDocument: () => active,
    getExportFolder: () => savedFolder, setExportFolder: (value) => { savedFolder = value; }, stateChanged() {} });
  const event = (contents = appContents) => ({ sender: contents, senderFrame: contents.mainFrame });
  return { exporter, handlers, sent, writes, revealed, pdfCalls, printCalls, event, appContents,
    workerEvent: () => event(worker.webContents),
    navigate: () => { active = { ...active, revision: 2 }; },
    cancel: () => { dialogResult = { canceled: true }; } };
}

test('IPC rejects foreign senders and stale snapshots; cancellation creates no file', async () => {
  const h = harness();
  try {
    h.handlers.get('export:request')(h.event({ mainFrame: {} }), 'html');
    assert.equal(h.exporter.busy(), false);
    h.exporter.start('html');
    const id = h.sent.at(-1)[1];
    h.navigate();
    await h.handlers.get('export:snapshot')(h.event(), { id, html: '<h1>x</h1>' });
    assert.equal(h.exporter.busy(), false);
    assert.equal(h.writes.length, 0);
    h.cancel();
    h.exporter.start('html');
    await h.handlers.get('export:snapshot')(h.event(), { id: h.sent.at(-1)[1], html: '<h1>x</h1>' });
    assert.equal(h.exporter.busy(), false);
    assert.equal(h.writes.length, 0);
  } finally { h.exporter.dispose(); }
});

test('export writes only the native dialog destination and reveal never accepts a renderer path', async () => {
  const h = harness();
  try {
    h.exporter.start('html');
    await h.handlers.get('export:snapshot')(h.event(), { id: h.sent.at(-1)[1], html: '<h1>x</h1>', filePath: 'C:\\untrusted.html' });
    await h.handlers.get('export:complete')(h.event(), { html: 'foreign renderer', notes: [] });
    assert.equal(h.writes.length, 0);
    await h.handlers.get('export:complete')(h.workerEvent(), { html: '<!DOCTYPE html>safe snapshot', notes: [] });
    assert.equal(h.writes[0][0], 'C:\\exports\\selected.html');
    h.handlers.get('export:reveal')(h.event(), 'C:\\untrusted.html');
    assert.deepEqual(h.revealed, ['C:\\exports\\selected.html']);
    assert.equal(h.exporter.busy(), false);
  } finally { h.exporter.dispose(); }
});

test('oversized snapshots are rejected before dialogs or writes', async () => {
  const h = harness();
  try {
    h.exporter.start('html');
    await h.handlers.get('export:snapshot')(h.event(), { id: h.sent.at(-1)[1], html: 'x'.repeat(assets.MAX_HTML + 1) });
    assert.equal(h.writes.length, 0);
    assert.match(h.sent.at(-1)[1].message, /too large/);
    assert.equal(h.exporter.busy(), false);
  } finally { h.exporter.dispose(); }
});


test('PDF uses the OS locale and enabled tagging; Print uses the native dialog', async () => {
  const h = harness();
  try {
    for (const kind of ['pdf', 'print']) {
      h.exporter.start(kind);
      await h.handlers.get('export:snapshot')(h.event(), { id: h.sent.at(-1)[1], html: '<h1>Title</h1>' });
      await h.handlers.get('export:complete')(h.workerEvent(), { html: '<!DOCTYPE html>Title', notes: [] });
    }
    assert.equal(h.pdfCalls[0].pageSize, 'Letter');
    assert.equal(h.pdfCalls[0].generateTaggedPDF, true);
    assert.equal(h.pdfCalls[0].generateDocumentOutline, true);
    assert.equal(h.printCalls[0].silent, false);
    assert.equal(h.printCalls[0].printBackground, true);
    assert.equal(h.writes.length, 1);
  } finally { h.exporter.dispose(); }
});

test('malicious Markdown remains literal and the export reuses the app sanitizer policy', () => {
  const markdown = require('markdown-it')({ html: false });
  const malicious = '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<iframe></iframe>\n\n[bad](javascript:alert(1))';
  const rendered = markdown.render(malicious);
  assert.ok(!/<script\b|<img\b|<iframe\b|href="javascript:/i.test(rendered));
  const context = vm.createContext({});
  vm.runInContext(sync.readFileSync(path.join(__dirname, '../document-safety.js'), 'utf8'), context);
  for (const tag of ['script','iframe','object','embed','style','form']) {
    assert.ok(context.DocumentSafety.markdown.FORBID_TAGS.includes(tag));
  }
  const renderer = sync.readFileSync(path.join(__dirname, '../export-renderer.js'), 'utf8');
  assert.ok(renderer.includes('DOMPurify.sanitize(payload.html, DocumentSafety.markdown)'));
  assert.ok(renderer.includes('DOMPurify.sanitize(rendered, DocumentSafety.math)'));
});
