const { BrowserWindow, dialog, ipcMain, shell, app } = require('electron');
const path = require('path');
const { randomUUID } = require('crypto');
const { fileURLToPath } = require('url');
const { isInside } = require('./folder');
const assets = require('./export-assets');

function createExporter({ getWindow, getDocument, getExportFolder, setExportFolder, stateChanged }) {
  let job = null;
  let lastExport = null;
  const notify = (payload) => getWindow()?.webContents.send('export:notice', payload);
  const isApp = (event) => event.sender === getWindow()?.webContents && event.senderFrame === event.sender.mainFrame;
  const isWorker = (event) => job?.worker && event.sender === job.worker.webContents && event.senderFrame === event.sender.mainFrame;
  function finish() {
    if (!job) return;
    clearTimeout(job.timer);
    if (job.worker && !job.worker.isDestroyed()) job.worker.destroy();
    job = null;
    stateChanged();
  }
  function fail(error) {
    if (!job) return;
    notify({ message: `${job.kind === 'print' ? 'Could not print' : 'Could not export'}: ${assets.failureReason(error)}` });
    finish();
  }

  function start(kind) {
    if (process.platform !== 'win32' || job || !['pdf', 'html', 'print'].includes(kind)) return;
    const document = getDocument();
    if (!document?.filePath) return;
    job = { ...document, id: randomUUID(), kind, imageBudget: { bytes: 0 }, phase: 'snapshot' };
    job.timer = setTimeout(() => fail(Error('timeout')), 120000);
    stateChanged();
    getWindow().webContents.send('export:snapshot-request', job.id);
  }

  ipcMain.on('export:request', (event, kind) => { if (isApp(event)) start(kind); });
  ipcMain.on('export:snapshot', async (event, payload) => {
    if (!isApp(event) || !job || job.phase !== 'snapshot' || payload?.id !== job.id) return;
    const current = job;
    try {
      const document = getDocument();
      if (document?.filePath !== current.filePath || document?.revision !== current.revision) throw Error('document changed');
      if (typeof payload.html !== 'string' || Buffer.byteLength(payload.html) > assets.MAX_HTML) {
        throw Object.assign(Error('size'), { code: 'TOO_LARGE' });
      }
      current.phase = 'dialog';
      current.html = payload.html;
      if (current.kind !== 'print') {
        const extension = current.kind === 'pdf' ? 'pdf' : 'html';
        const filename = path.basename(current.filePath, path.extname(current.filePath)) + `.${extension}`;
        // Native dialog owns the destination; no renderer-supplied path is accepted.
        clearTimeout(current.timer);
        const chosen = await dialog.showSaveDialog(getWindow(), {
          title: current.kind === 'pdf' ? 'Export as PDF' : 'Export as HTML',
          defaultPath: path.join(getExportFolder() || path.dirname(current.filePath), filename),
          filters: [{ name: extension === 'pdf' ? 'PDF' : 'HTML', extensions: [extension] }]
        });
        if (job !== current) return;
        if (chosen.canceled || !chosen.filePath) { finish(); return; }
        current.destination = chosen.filePath;
        current.timer = setTimeout(() => fail(Error('timeout')), 120000);
      }
      current.styles = await assets.exportStyles(current.html.includes('math-source'));
      if (job !== current) return;
      current.phase = 'render';
      const worker = new BrowserWindow({ show: false, parent: getWindow(), width: 1000, height: 800,
        webPreferences: { preload: path.join(__dirname, 'export-preload.js'),
          contextIsolation: true, nodeIntegration: false, sandbox: true,
          partition: `glance-export-${randomUUID()}` } });
      current.worker = worker;
      worker.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
      worker.webContents.session.webRequest.onBeforeRequest((details, callback) => {
        let allowed = details.url.startsWith('data:');
        try { allowed ||= details.url.startsWith('file:') && isInside(__dirname, fileURLToPath(details.url)); } catch {}
        callback({ cancel: !allowed });
      });
      worker.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      worker.webContents.on('will-navigate', (event) => event.preventDefault());
      worker.webContents.on('render-process-gone', () => { if (job === current) fail(Error('renderer unavailable')); });
      await worker.loadFile(path.join(__dirname, 'export-window.html'));
    } catch (error) { if (job === current) fail(error); }
  });

  ipcMain.handle('export:load', (event) => {
    if (!isWorker(event) || job.phase !== 'render') throw Error('Invalid export request');
    return { html: job.html, css: job.styles.css, csp: assets.CSP, kind: job.kind,
      filename: path.basename(job.filePath), version: app.getVersion() };
  });
  ipcMain.handle('export:images', async (event, sources) => {
    if (!isWorker(event) || job.phase !== 'render' || job.imagesRequested) throw Error('Invalid export request');
    job.imagesRequested = true;
    if (!Array.isArray(sources) || sources.length > 2000 || sources.some((source) => typeof source !== 'string' || source.length > 32768) ||
        sources.reduce((size, source) => size + Buffer.byteLength(source), 0) > 2 * 1024 * 1024) {
      throw Error('Too many images');
    }
    return assets.inlineImages(job.root, [...new Set(sources)], job.imageBudget);
  });
  ipcMain.on('export:failed', (event) => { if (isWorker(event)) fail(Error('rendering failed')); });
  ipcMain.on('export:complete', async (event, result) => {
    if (!isWorker(event) || job.phase !== 'render') return;
    const current = job;
    current.phase = 'write';
    try {
      if (typeof result?.html !== 'string' || Buffer.byteLength(result.html) > assets.MAX_HTML) {
        throw Object.assign(Error('size'), { code: 'TOO_LARGE' });
      }
      if (current.kind === 'print') {
        clearTimeout(current.timer); // The user may leave the native print dialog open.
        await new Promise((resolve, reject) => current.worker.webContents.print({ silent: false,
          printBackground: true, pageSize: assets.paperSize(app.getSystemLocale()),
          margins: { marginType: 'custom', top: 68, bottom: 68, left: 68, right: 68 }
        }, (success, reason) => success || /cancel/i.test(reason || '') ? resolve() : reject(Error('print failed'))));
      } else {
        const content = current.kind === 'html' ? result.html : await current.worker.webContents.printToPDF(
          assets.pdfOptions(path.basename(current.filePath), app.getSystemLocale()));
        if (job !== current) return;
        clearTimeout(current.timer);
        await assets.atomicWrite(current.destination, content);
        if (job !== current) return;
        lastExport = current.destination;
        await setExportFolder(path.dirname(current.destination));
        const notes = Array.isArray(result.notes) ? result.notes.slice(0, 50).filter((note) => typeof note === 'string').map((note) => note.slice(0, 200)) : [];
        if (!current.styles.fontsEmbedded) notes.push('system font fallback used');
        notify({ message: `Exported to ${path.basename(current.destination)}`, reveal: true, notes });
      }
      if (job === current) finish();
    } catch (error) { if (job === current) fail(error); }
  });
  ipcMain.on('export:reveal', (event) => {
    if (isApp(event) && lastExport) shell.showItemInFolder(lastExport);
  });
  return { start, busy: () => Boolean(job), dispose: finish };
}

module.exports = { createExporter };
