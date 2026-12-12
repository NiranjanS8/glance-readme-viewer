const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, net, protocol, shell } = require('electron');
const path = require('path');
const { Worker } = require('worker_threads');
const { pathToFileURL } = require('url');
const fs = require('fs/promises');
const { createFileWatcher } = require('./watcher');
const { createExporter } = require('./export');
const { DEFAULT_READING, WIDTHS, SPACING, normalizeReading, adjustReading } = require('./reading-settings');
const { isExecutable, describeEditor, detectEditor, launchEditor } = require('./editor');
const { createTreeWatcher, guardPath, isInside, scanMarkdown, toPosix } = require('./folder');

const ALLOWED_EXTS = new Set(['.md', '.markdown', '.mdown', '.txt']);
const IMAGE_SCHEME = 'glance-file';
const HELP_PATH = path.join(__dirname, 'HELP.md');

// Folder search caps. The per-file limit keeps one noisy file from filling the
// sidebar; the total limit keeps a huge folder from producing an endless list.
const SEARCH_MAX_RESULTS = 200;
const SEARCH_PER_FILE = 5;
const SEARCH_CONTEXT = 60;
const SEARCH_BATCH_GROUPS = 8;
const SEARCH_YIELD_EVERY = 12;

// Relative images are served from disk through our own scheme, never file://.
// It has to be declared before the app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: IMAGE_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true }
  }
]);

let mainWindow = null;
let activeFilePath = null;
let activeRelative = null; // active file relative to the allowed root, posix
let allowedRoot = null; // real path: the open folder, or the open file's directory
let folderRoot = null; // real path of the open folder, null in single-file mode
let folderName = null;
let folderFiles = [];
let folderTruncated = false;
let folderLimit = 0;
let settings = {
  frontmatterOpen: false,
  reading: { ...DEFAULT_READING },
  liveReload: true,
  tableOfContents: true,
  reopenLastFolder: true,
  lastFolder: null,
  lastFile: null,
  lastExportFolder: null,
  editorPath: null,
  recentFiles: [],
  lastSession: []
};

// Bumped for every new search so a read that finishes late cannot publish into
// a newer result set.
let searchToken = 0;
let activeSearchId = 0;

// Every document the window has opened. The renderer may search only these
// absolute paths, so opened-file search cannot become an arbitrary file reader.
const openedPaths = new Set();

// Paths handed to the app by Explorer, a shortcut, or a second instance. They
// wait here until the renderer has loaded, then open one after another.
const pendingOpenPaths = [];
let rendererReady = false;
let drainingOpenPaths = false;

function commandLinePaths(argv) {
  const args = app.isPackaged ? argv.slice(1) : argv.slice(2);
  return args.filter((arg) => typeof arg === 'string' && arg.length > 0 && !arg.startsWith('-'));
}

function queueOpenPath(candidate) {
  if (typeof candidate !== 'string' || candidate.length === 0) return;
  const resolved = path.resolve(candidate);
  if (!pendingOpenPaths.includes(resolved)) pendingOpenPaths.push(resolved);
  if (rendererReady && mainWindow) void drainPendingOpenPaths();
}

async function drainPendingOpenPaths() {
  if (!rendererReady || drainingOpenPaths || !mainWindow) return;
  drainingOpenPaths = true;
  try {
    while (pendingOpenPaths.length > 0) {
      const candidate = pendingOpenPaths.shift();
      try {
        await openExternalPath(candidate);
      } catch {
        // one bad path must not strand the rest of the queue
      }
    }
  } finally {
    drainingOpenPaths = false;
  }
}

// A launch can arrive while the first window is still being created, so both
// the startup path and `second-instance` go through here: the app is a single
// window, and a second one would never receive the opened document.
function ensureWindow() {
  if (mainWindow || BrowserWindow.getAllWindows().length > 0) return;
  createWindow();
}

function createWindow() {
  rendererReady = false;
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 800,
    minHeight: 500,
    title: 'Glance',
    backgroundColor: '#F7F6F2',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (process.platform === 'win32') {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
      const command = input.key === '+' || input.key === '=' ? 'larger'
        : input.key === '-' ? 'smaller' : input.key === '0' ? 'reset-size' : null;
      if (!command) return;
      event.preventDefault();
      changeReading(command);
    });
  }
  mainWindow.loadFile('index.html');
  const createdWindow = mainWindow;
  mainWindow.on('closed', () => {
    exporter.dispose();
    clearTimeout(linkTimer); linkSequence++;
    linkWorker?.terminate(); linkWorker = null;
    rendererReady = false;
    fileWatcher.stop();
    treeWatcher.stop();
    cancelActiveSearch();
    if (mainWindow === createdWindow) mainWindow = null;
  });

  // A reload starts a fresh renderer; hold external opens until it has loaded.
  mainWindow.webContents.on('did-start-loading', () => {
    rendererReady = false;
  });

  // The renderer is ready once the page has loaded. A file handed in on the
  // command line takes precedence over the saved folder; otherwise reopening
  // the last folder here also covers a manual reload.
  mainWindow.webContents.on('did-finish-load', async () => {
    rendererReady = true;
    if (pendingOpenPaths.length > 0) {
      await drainPendingOpenPaths();
      return;
    }
    await restoreLastView();
  });

  // Never navigate inside the app window; open http(s) externally and drop
  // everything else. Rendered links are intercepted in the renderer too — this
  // is the backstop for middle-clicks and scripted navigation.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
  });
}

// Live reload: only the file the window is showing is watched, and only in
// the main process — the renderer receives fresh contents (or a missing-file
// notice) over IPC.
const fileWatcher = createFileWatcher({
  onChange: ({ filePath, content }) => {
    if (!mainWindow || filePath !== activeFilePath) return;
    mainWindow.webContents.send('file:changed', { filePath, content });
    scheduleLinkIndex();
  },
  onMissing: ({ filePath }) => {
    if (!mainWindow || filePath !== activeFilePath) return;
    mainWindow.webContents.send('file:missing', { filePath });
  }
});

// A second watcher for the folder tree. It only ever reports "something in the
// tree changed"; the scan below decides what the tree now looks like.
async function refreshFolderIndex(root = folderRoot) {
  if (!root) return;
  if (root !== folderRoot) return;
  const scanned = await scanMarkdown(root);
  if (root !== folderRoot) return; // the folder changed while we scanned
  folderFiles = scanned.files;
  folderTruncated = scanned.truncated;
  folderLimit = scanned.limit;
  scheduleLinkIndex();
  if (!mainWindow) return;
  mainWindow.webContents.send('folder:changed', {
    name: folderName,
    root,
    files: folderFiles,
    truncated: folderTruncated,
    limit: folderLimit
  });
}
const treeWatcher = createTreeWatcher({
  onChange: ({ root, contentOnly }) => contentOnly ? scheduleLinkIndex() : refreshFolderIndex(root)
});

// --- Live reload preference, kept in userData/settings.json ---

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

async function loadSettings() {
  let stored = {};
  try {
    stored = JSON.parse(await fs.readFile(settingsPath(), 'utf8'));
  } catch {
    // first launch, or a settings file we cannot use
  }
  settings = {
    frontmatterOpen: stored.frontmatterOpen === true,
    reading: normalizeReading(stored.reading),
    liveReload: stored.liveReload !== false,
    tableOfContents: stored.tableOfContents !== false,
    reopenLastFolder: stored.reopenLastFolder !== false,
    lastFolder: typeof stored.lastFolder === 'string' ? stored.lastFolder : null,
    lastFile: typeof stored.lastFile === 'string' ? stored.lastFile : null,
    lastExportFolder: typeof stored.lastExportFolder === 'string' ? stored.lastExportFolder : null,
    editorPath: typeof stored.editorPath === 'string' ? stored.editorPath : null,
    recentFiles: Array.isArray(stored.recentFiles)
      ? stored.recentFiles.filter((value) => typeof value === 'string').slice(0, 100) : [],
    lastSession: Array.isArray(stored.lastSession)
      ? stored.lastSession.filter((candidate) => typeof candidate === 'string' && candidate.length > 0)
      : []
  };
}

// Saves are serialized: opening a file and saving the session both fire in the
// same tick, and overlapping writes could leave whichever finished last.
let settingsWrite = Promise.resolve();

function saveSettings() {
  const snapshot = JSON.stringify(settings, null, 2) + '\n';
  settingsWrite = settingsWrite
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(path.dirname(settingsPath()), { recursive: true });
      await fs.writeFile(settingsPath(), snapshot);
    })
    .catch(() => {
      // preferences are best-effort; the app works without them
    });
  return settingsWrite;
}

// Off means no watcher runs at all, for this file and the next one opened.
function watchActiveFile() {
  if (settings.liveReload) {
    fileWatcher.watch(activeFilePath);
  } else {
    fileWatcher.stop();
  }
}

function rememberActiveFile(filePath) {
  const next = typeof filePath === 'string' && filePath.length > 0 ? filePath : null;
  if (settings.lastFile === next) return;
  settings.lastFile = next;
  saveSettings();
}

function watchTree() {
  if (settings.liveReload && folderRoot) {
    treeWatcher.watch(folderRoot);
  } else {
    treeWatcher.stop();
  }
}

// Editor actions use main's document state. The renderer supplies only the
// heading line in reply to a one-shot request, never an executable or file path.
let detectedEditor = null;
let editorRequest = null;
let editorRequestId = 0;
const exporter = createExporter({
  getWindow: () => mainWindow,
  getDocument: () => activeFilePath ? { filePath: activeFilePath, root: allowedRoot, revision: editorRequestId } : null,
  getExportFolder: () => settings.lastExportFolder,
  setExportFolder: (directory) => { settings.lastExportFolder = directory; return saveSettings(); },
  stateChanged: () => syncEditorMenu()
});

function editorNotice(message) {
  mainWindow?.webContents.send('editor:notice', message);
}

function syncEditorMenu() {
  const menu = Menu.getApplicationMenu();
  const checkLinks = menu?.getMenuItemById('checkLinks');
  if (checkLinks) checkLinks.enabled = Boolean(activeFilePath || folderRoot);
  const open = menu?.getMenuItemById('openInEditor');
  const editor = settings.editorPath ? describeEditor(settings.editorPath) : detectedEditor;
  if (open) open.label = editor ? `Open in Editor (${editor.name})` : 'Open in Editor';
  for (const id of ['exportPdf', 'exportHtml', 'printDocument']) {
    const item = menu?.getMenuItemById(id);
    if (item) item.enabled = Boolean(activeFilePath) && !exporter.busy();
  }
  for (const id of ['openInEditor', 'showInExplorer', 'copyFilePath']) {
    const item = menu?.getMenuItemById(id);
    if (item) item.enabled = Boolean(activeFilePath);
  }
}

function selectedEditor() {
  if (isExecutable(settings.editorPath)) return describeEditor(settings.editorPath);
  if (settings.editorPath) {
    settings.editorPath = null;
    saveSettings();
  }
  if (!detectedEditor || !isExecutable(detectedEditor.executable)) detectedEditor = detectEditor();
  syncEditorMenu();
  return detectedEditor;
}

async function chooseEditor() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose Editor', properties: ['openFile'],
    filters: [{ name: 'Windows executable', extensions: ['exe'] }]
  });
  if (result.canceled || !result.filePaths.length) return;
  const candidate = path.resolve(result.filePaths[0]);
  if (!isExecutable(candidate)) {
    editorNotice('Choose an existing .exe file');
    return;
  }
  settings.editorPath = candidate;
  await saveSettings();
  syncEditorMenu();
}

function requestOpenInEditor() {
  if (!activeFilePath || !mainWindow) return;
  editorRequest = { id: ++editorRequestId, filePath: activeFilePath, root: allowedRoot };
  mainWindow.webContents.send('editor:request-line', editorRequest.id);
}

async function currentDocumentPath() {
  const filePath = activeFilePath;
  if (!filePath) return null;
  const guarded = await guardPath(allowedRoot, filePath);
  if (!guarded.ok || filePath !== activeFilePath) return null;
  const info = await fs.stat(guarded.path).catch(() => null);
  return info?.isFile() && filePath === activeFilePath ? guarded.path : null;
}

async function showCurrentInExplorer() {
  const file = await currentDocumentPath();
  if (file) shell.showItemInFolder(file);
  else if (activeFilePath) editorNotice('file not found');
}

async function copyCurrentFilePath() {
  const file = await currentDocumentPath();
  if (file) clipboard.writeText(file);
  else if (activeFilePath) editorNotice('file not found');
}

// Every open path (menu, shortcut, dialog, drag-and-drop, sidebar, link) ends
// up here, so the watcher always follows what the window is showing.
function setActiveFile(filePath) {
  activeFilePath = filePath;
  editorRequest = null;
  editorRequestId += 1;
  syncEditorMenu();
  activeRelative = allowedRoot ? toPosix(path.relative(allowedRoot, filePath)) : null;
  rememberActiveFile(filePath);
  if (mainWindow) mainWindow.setTitle(`${path.basename(filePath)} — Glance`);
  watchActiveFile();
}

function setLiveReload(enabled) {
  settings.liveReload = enabled;
  saveSettings();
  const item = Menu.getApplicationMenu()?.getMenuItemById('liveReload');
  if (item) item.checked = enabled;
  watchActiveFile();
  watchTree();
}

function setTableOfContents(enabled) {
  settings.tableOfContents = enabled;
  saveSettings();
  const item = Menu.getApplicationMenu()?.getMenuItemById('tableOfContents');
  if (item) item.checked = enabled;
  if (mainWindow) mainWindow.webContents.send('toc:enabled-changed', enabled);
}

// --- Documents and folders ---

// Reads a file that has already passed the path guard and makes it the file
// the window is showing. `root` is what local images and links may reach.
async function readDocument(filePath, { root, folder, name, relative }) {
  const content = await fs.readFile(filePath, 'utf8');
  openedPaths.add(filePath);
  settings.recentFiles = [filePath, ...settings.recentFiles.filter((value) => value !== filePath)].slice(0, 100);
  saveSettings();
  const leavingFolder = !folder && folderRoot !== null;
  allowedRoot = root;
  folderRoot = folder ? root : null;
  folderName = folder ? name : null;
  if (leavingFolder) {
    folderFiles = [];
    folderTruncated = false;
    folderLimit = 0;
    cancelActiveSearch();
    treeWatcher.stop();
  }
  setActiveFile(filePath);
  scheduleLinkIndex();
  return {
    mode: folderRoot ? 'folder' : 'single',
    filePath,
    relativePath: relative,
    folderName,
    content
  };
}

async function resolveFile(candidate) {
  if (typeof candidate !== 'string' || candidate.length === 0) {
    return { status: 'missing', displayPath: '' };
  }
  let real;
  try {
    real = await fs.realpath(candidate);
  } catch {
    return { status: 'missing', displayPath: path.basename(candidate) };
  }
  const info = await fs.stat(real).catch(() => null);
  if (!info || !info.isFile()) {
    return { status: 'missing', displayPath: path.basename(real) };
  }
  if (!ALLOWED_EXTS.has(path.extname(real).toLowerCase())) {
    return { status: 'unsupported', displayPath: path.basename(real) };
  }
  return { status: 'ok', filePath: real };
}

// The saved session is only a hint: every entry is resolved again so a moved
// or deleted file is dropped instead of becoming an unreadable sidebar row.
async function restoredSessionEntries(activeFilePath) {
  const entries = [];
  const seen = new Set();
  for (const candidate of settings.lastSession) {
    const resolved = await resolveFile(candidate);
    if (resolved.status !== 'ok') continue;
    if (resolved.filePath === activeFilePath || seen.has(resolved.filePath)) continue;
    seen.add(resolved.filePath);
    // Restored rows are searchable before they are opened for the first time.
    openedPaths.add(resolved.filePath);
    entries.push({ filePath: resolved.filePath, name: path.basename(resolved.filePath) });
  }
  return entries;
}

// Any path the user picked: inside the open folder it stays folder mode,
// otherwise that file's own directory becomes the allowed root.
async function openPath(candidate) {
  const resolved = await resolveFile(candidate);
  if (resolved.status !== 'ok') return resolved;
  const { filePath } = resolved;

  try {
    if (folderRoot && isInside(folderRoot, filePath)) {
      const relative = toPosix(path.relative(folderRoot, filePath));
      return {
        status: 'ok',
        document: await readDocument(filePath, {
          root: folderRoot,
          folder: true,
          name: folderName,
          relative
        })
      };
    }
    return {
      status: 'ok',
      document: await readDocument(filePath, {
        root: path.dirname(filePath),
        folder: false,
        name: null,
        relative: path.basename(filePath)
      })
    };
  } catch {
    return { status: 'missing', displayPath: path.basename(filePath) };
  }
}

async function reportOpenFailure(candidate, status) {
  if (!mainWindow) return;
  const name = path.basename(candidate);
  const message =
    status === 'unsupported'
      ? `${name} is not a supported Markdown or text file.`
      : `Could not open ${name}.`;
  await dialog.showMessageBox(mainWindow, {
    type: 'error',
    title: 'Could not open',
    message
  });
}

// Explorer, shortcut drops, and second instances all arrive as a path. Folders
// open in folder mode; files become the active document in the open window.
async function openExternalPath(candidate) {
  const info = await fs.stat(candidate).catch(() => null);
  if (!info) {
    await reportOpenFailure(candidate, 'missing');
    return;
  }
  if (info.isDirectory()) {
    const opened = await openFolder(candidate);
    if (!opened) {
      await reportOpenFailure(candidate, 'failed');
      return;
    }
    if (mainWindow) mainWindow.webContents.send('folder:opened', opened);
    return;
  }
  const opened = await openPath(candidate);
  if (opened.status === 'ok') {
    if (mainWindow) mainWindow.webContents.send('file:opened', opened.document);
    return;
  }
  await reportOpenFailure(candidate, opened.status);
}

function readmeAtRoot(files) {
  return files.find(
    (relative) => !relative.includes('/') && /^readme\.(md|markdown|mdown)$/i.test(relative)
  );
}

// Opens a folder: scan it, make its real path the allowed root, watch it and
// open the requested file, falling back to the root README. Returns the payload
// the renderer needs to draw the tree.
async function openFolder(candidate, preferredFile = null) {
  if (typeof candidate !== 'string' || candidate.length === 0) return null;
  let real;
  try {
    real = await fs.realpath(candidate);
  } catch {
    return null;
  }
  const info = await fs.stat(real).catch(() => null);
  if (!info || !info.isDirectory()) return null;

  const scanned = await scanMarkdown(real);
  cancelActiveSearch();
  allowedRoot = real;
  folderRoot = real;
  folderName = path.basename(real) || real;
  folderFiles = scanned.files;
  folderTruncated = scanned.truncated;
  folderLimit = scanned.limit;
  scheduleLinkIndex();
  activeFilePath = null;
  editorRequest = null;
  editorRequestId += 1;
  syncEditorMenu();
  activeRelative = null;
  fileWatcher.stop();
  watchTree();

  if (settings.lastFolder !== real) {
    settings.lastFolder = real;
    saveSettings();
  }

  const candidates = [];
  if (typeof preferredFile === 'string' && preferredFile.length > 0 && isInside(real, preferredFile)) {
    candidates.push(toPosix(path.relative(real, preferredFile)));
  }
  const readme = readmeAtRoot(folderFiles);
  if (readme && !candidates.includes(readme)) candidates.push(readme);

  let document = null;
  for (const relative of candidates) {
    const opened = await openFolderFile(relative);
    if (opened.status === 'ok') {
      document = opened.document;
      break;
    }
  }
  if (!document) {
    rememberActiveFile(null);
    if (mainWindow) mainWindow.setTitle(`${folderName} — Glance`);
  }

  return {
    name: folderName,
    root: real,
    files: folderFiles,
    truncated: folderTruncated,
    limit: folderLimit,
    document
  };
}

async function openFolderFile(relative) {
  const displayPath = String(relative || '');
  if (!folderRoot) return { status: 'missing', displayPath };
  const guarded = await guardPath(folderRoot, displayPath);
  if (!guarded.ok) return { status: guarded.reason, displayPath };
  const info = await fs.stat(guarded.path).catch(() => null);
  if (!info || !info.isFile()) return { status: 'missing', displayPath };
  if (!ALLOWED_EXTS.has(path.extname(guarded.path).toLowerCase())) {
    return { status: 'unsupported', displayPath };
  }
  try {
    const document = await readDocument(guarded.path, {
      root: folderRoot,
      folder: true,
      name: folderName,
      relative: toPosix(path.relative(folderRoot, guarded.path))
    });
    return { status: 'ok', document };
  } catch {
    return { status: 'missing', displayPath };
  }
}

// Restore the document that was on screen, not merely the folder it lived in.
// A file inside the saved folder reopens in folder mode; any other file opens
// on its own. If that file is gone, fall back to the folder and its README.
async function restoreLastView() {
  // The file comes back even when folder restore is switched off; the setting
  // only decides whether its folder (and the tree) is reopened around it.
  if (settings.lastFile) {
    const resolved = await resolveFile(settings.lastFile);
    if (resolved.status === 'ok') {
      const savedFolder =
        settings.reopenLastFolder && settings.lastFolder
          ? await fs.realpath(settings.lastFolder).catch(() => null)
          : null;
      if (savedFolder && isInside(savedFolder, resolved.filePath)) {
        const opened = await openFolder(savedFolder, resolved.filePath);
        if (opened) {
          opened.session = await restoredSessionEntries(opened.document ? opened.document.filePath : null);
          if (mainWindow) mainWindow.webContents.send('folder:opened', opened);
          return;
        }
      }
      const opened = await openPath(resolved.filePath);
      if (opened.status === 'ok') {
        const files = await restoredSessionEntries(opened.document.filePath);
        if (mainWindow) mainWindow.webContents.send('file:opened', { document: opened.document, files });
        return;
      }
    }
  }
  if (!settings.reopenLastFolder || !settings.lastFolder) return;
  const opened = await openFolder(settings.lastFolder);
  if (opened) {
    opened.session = await restoredSessionEntries(opened.document ? opened.document.filePath : null);
    if (mainWindow) mainWindow.webContents.send('folder:opened', opened);
  }
}

function cancelActiveSearch() {
  activeSearchId = 0;
  searchToken += 1;
}

function escapePattern(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Occurrences are counted across the whole file so "N more in this file" is
// exact, but only `limit` snippets are kept. The walking line cursor keeps
// line numbers cheap for hits that appear in order.
function collectHits(text, pattern, limit) {
  const hits = [];
  let occurrence = 0;
  let line = 1;
  let cursor = 0;
  pattern.lastIndex = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match[0].length === 0) {
      pattern.lastIndex += 1;
      continue;
    }
    if (hits.length < limit) {
      while (cursor < match.index) {
        if (text.charCodeAt(cursor) === 10) line += 1;
        cursor += 1;
      }
      const start = Math.max(0, match.index - SEARCH_CONTEXT);
      const end = Math.min(text.length, match.index + match[0].length + SEARCH_CONTEXT);
      hits.push({
        line,
        snippet: text.slice(start, end).replace(/\n/g, ' '),
        matchStart: match.index - start,
        matchLength: match[0].length,
        occurrence
      });
    }
    occurrence += 1;
  }
  return { hits, more: Math.max(0, occurrence - hits.length) };
}

// Shared search loop: each entry carries a display label and a loader. Reads
// happen one at a time and groups are pushed in batches, while a superseded
// search stops at the next file boundary.
async function runFileSearch({ query, searchId, token, sender, entries }) {
  const pattern = new RegExp(escapePattern(query), 'gi');
  let emitted = 0;
  let batch = [];
  let truncated = false;

  const send = (channel, payload) => {
    if (!sender.isDestroyed()) sender.send(channel, payload);
  };
  const flush = () => {
    if (batch.length === 0) return;
    send('search:batch', { searchId, groups: batch });
    batch = [];
  };

  try {
    for (let i = 0; i < entries.length; i++) {
      if (token !== searchToken) return;
      if (emitted >= SEARCH_MAX_RESULTS) {
        truncated = true;
        break;
      }
      const entry = entries[i];
      let content;
      try {
        content = await entry.load();
      } catch {
        continue; // unreadable file: skip it, keep searching
      }
      if (typeof content !== 'string') continue;
      const text = content.replace(/\r\n?/g, '\n');
      const limit = Math.min(SEARCH_PER_FILE, SEARCH_MAX_RESULTS - emitted);
      const { hits, more } = collectHits(text, pattern, limit);
      if (hits.length === 0) continue;
      emitted += hits.length;
      const group = { relativePath: entry.label, hits, more };
      if (entry.filePath) group.filePath = entry.filePath;
      batch.push(group);
      if (batch.length >= SEARCH_BATCH_GROUPS) flush();
      if (emitted >= SEARCH_MAX_RESULTS) {
        truncated = more > 0 || i < entries.length - 1;
        break;
      }
      if (i % SEARCH_YIELD_EVERY === 0) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    if (token !== searchToken) return;
    flush();
    send('search:done', { searchId, truncated });
  } catch {
    if (token !== searchToken) return;
    flush();
    send('search:done', { searchId, truncated: false });
  }
}

// Folder search reads only files the tree scan already vetted, and every read
// still goes through the path guard.
async function runFolderSearch({ query, searchId, token, sender }) {
  const root = folderRoot;
  const entries = folderFiles.slice().map((relative) => ({
    label: relative,
    load: async () => {
      const guarded = await guardPath(root, relative);
      if (!guarded.ok) return null;
      try {
        return await fs.readFile(guarded.path, 'utf8');
      } catch {
        return null;
      }
    }
  }));
  return runFileSearch({ query, searchId, token, sender, entries });
}

// Opened-file search is limited to paths main has actually opened, and each is
// canonicalised again before reading so a moved link cannot widen the set.
async function runOpenedSearch({ query, searchId, token, sender, paths }) {
  const entries = [];
  const seen = new Set();
  for (const candidate of paths) {
    if (typeof candidate !== 'string') continue;
    const real = await fs.realpath(candidate).catch(() => null);
    if (!real || seen.has(real) || !openedPaths.has(real)) continue;
    if (!ALLOWED_EXTS.has(path.extname(real).toLowerCase())) continue;
    seen.add(real);
    const parent = path.basename(path.dirname(real));
    entries.push({
      label: parent ? `${parent}/${path.basename(real)}` : path.basename(real),
      filePath: real,
      load: async () => {
        const info = await fs.stat(real).catch(() => null);
        if (!info || !info.isFile()) return null;
        try {
          return await fs.readFile(real, 'utf8');
        } catch {
          return null;
        }
      }
    });
  }
  return runFileSearch({ query, searchId, token, sender, entries });
}

function splitHref(href) {
  const raw = String(href || '');
  const hashIndex = raw.indexOf('#');
  const hashless = hashIndex === -1 ? raw : raw.slice(0, hashIndex);
  const anchor = hashIndex === -1 ? null : raw.slice(hashIndex + 1);
  // GitHub-style links carry a query ("?plain=1"); it is not part of the path.
  const queryIndex = hashless.indexOf('?');
  const pathPart = queryIndex === -1 ? hashless : hashless.slice(0, queryIndex);
  let decoded = pathPart;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    // a malformed escape is kept as written; the guard decides if it exists
  }
  return { pathPart: decoded.replace(/\\/g, '/'), anchor };
}

// A relative link in rendered Markdown: another document opens in the app,
// anything else opens with the OS, and the guard decides what is reachable.
async function followLink(href) {
  if (!allowedRoot || !activeRelative) {
    return { status: 'missing', displayPath: String(href || '') };
  }
  const { pathPart, anchor } = splitHref(href);
  if (!pathPart) return { status: 'missing', displayPath: String(href || '') };

  const directory = activeRelative.includes('/')
    ? activeRelative.slice(0, activeRelative.lastIndexOf('/') + 1)
    : '';
  // A leading slash means "from the folder root", the way a repo link reads.
  const candidate = pathPart.startsWith('/') ? pathPart.slice(1) : directory + pathPart;
  const guarded = await guardPath(allowedRoot, candidate);
  if (!guarded.ok) return { status: guarded.reason, displayPath: candidate };

  const info = await fs.stat(guarded.path).catch(() => null);
  if (!info) return { status: 'missing', displayPath: candidate };
  if (!info.isFile()) return { status: 'unsupported', displayPath: candidate };

  if (ALLOWED_EXTS.has(path.extname(guarded.path).toLowerCase())) {
    try {
      const document = await readDocument(guarded.path, {
        root: allowedRoot,
        folder: folderRoot !== null,
        name: folderName,
        relative: toPosix(path.relative(allowedRoot, guarded.path))
      });
      return { status: 'ok', document, anchor };
    } catch {
      return { status: 'missing', displayPath: candidate };
    }
  }

  const failure = await shell.openPath(guarded.path);
  if (failure) return { status: 'failed', displayPath: candidate };
  return { status: 'external' };
}

// Serves images for the open document. Everything goes through the same guard
// as links and reads, so the scheme cannot reach outside the allowed root.
function registerFileProtocol() {
  protocol.handle(IMAGE_SCHEME, async (request) => {
    if (request.method !== 'GET' || !allowedRoot) {
      return new Response(null, { status: 404 });
    }
    let relative;
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'local') return new Response(null, { status: 404 });
      relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    } catch {
      return new Response(null, { status: 400 });
    }
    const guarded = await guardPath(allowedRoot, relative);
    if (!guarded.ok) return new Response(null, { status: 404 });
    const info = await fs.stat(guarded.path).catch(() => null);
    if (!info || !info.isFile()) return new Response(null, { status: 404 });
    try {
      return await net.fetch(pathToFileURL(guarded.path).toString());
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

async function openFolderDialog() {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open folder',
    properties: ['openDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const opened = await openFolder(result.filePaths[0]);
  if (!opened) {
    await dialog.showMessageBox(mainWindow, {
      type: 'error',
      title: 'Could not open folder',
      message: `Could not open ${result.filePaths[0]}`
    });
    return null;
  }
  return opened;
}

async function openFileDialog() {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open files',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Markdown', extensions: ['md', 'markdown', 'mdown'] },
      { name: 'Text', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const files = [];
  const seen = new Set();
  for (const candidate of result.filePaths) {
    const resolved = await resolveFile(candidate);
    if (resolved.status !== 'ok' || seen.has(resolved.filePath)) continue;
    seen.add(resolved.filePath);
    files.push({ filePath: resolved.filePath, name: path.basename(resolved.filePath) });
  }
  if (files.length === 0) {
    await dialog.showMessageBox(mainWindow, {
      type: 'error',
      title: 'Could not open files',
      message: 'Could not read the selected files.'
    });
    return null;
  }

  // The first readable file is displayed; every selected file joins the
  // session list so it can be opened from the sidebar without another dialog.
  let document = null;
  for (let index = 0; index < files.length; index += 1) {
    const opened = await openPath(files[index].filePath);
    if (opened.status !== 'ok') {
      files.splice(index, 1);
      index -= 1;
      continue;
    }
    document = opened.document;
    break;
  }
  if (!document) {
    await dialog.showMessageBox(mainWindow, {
      type: 'error',
      title: 'Could not open files',
      message: 'Could not read the selected files.'
    });
    return null;
  }

  for (const file of files) openedPaths.add(file.filePath);
  return { document, files };
}

// Reading controls replace Electron's window-wide zoom. Focus is not persisted.
let readingFocus = false;
function readingState() { return { ...settings.reading, focus: readingFocus, tocEnabled: settings.tableOfContents }; }
function syncReadingMenu() {
  const menu = Menu.getApplicationMenu();
  const label = menu?.getMenuItemById('readingSize');
  if (label) label.label = `Text Size: ${settings.reading.size}%`;
  const focus = menu?.getMenuItemById('focusMode');
  if (focus) focus.checked = readingFocus;
  for (const key of Object.keys(WIDTHS)) {
    const item = menu?.getMenuItemById(`readingWidth-${key}`);
    if (item) item.checked = settings.reading.width === key;
  }
  for (const key of Object.keys(SPACING)) {
    const item = menu?.getMenuItemById(`readingSpacing-${key}`);
    if (item) item.checked = settings.reading.spacing === key;
  }
}
function changeReading(command, preference = null) {
  const previousSize = settings.reading.size;
  if (command === 'toggle-focus') readingFocus = !readingFocus;
  else if (command === 'focus-off') readingFocus = false;
  else if (command === 'preference') settings.reading = normalizeReading({ ...settings.reading, ...preference });
  else settings.reading = adjustReading(settings.reading, command);
  if (command === 'reset') readingFocus = false;
  saveSettings();
  syncReadingMenu();
  mainWindow?.webContents.send('reading:changed', {
    ...readingState(), announce: previousSize !== settings.reading.size || command === 'reset-size'
  });
}
function readingMenu() {
  const title = (value) => value[0].toUpperCase() + value.slice(1);
  return [
    { id: 'readingSize', label: `Text Size: ${settings.reading.size}%`, enabled: false },
    { label: 'Larger Text', accelerator: 'CmdOrCtrl+=', click: () => changeReading('larger') },
    { label: 'Smaller Text', accelerator: 'CmdOrCtrl+-', click: () => changeReading('smaller') },
    { label: 'Reset Text Size', accelerator: 'CmdOrCtrl+0', click: () => changeReading('reset-size') },
    { type: 'separator' },
    { label: 'Width', submenu: Object.keys(WIDTHS).map((key) => ({
      id: `readingWidth-${key}`, label: title(key), type: 'radio', checked: settings.reading.width === key,
      click: () => changeReading('preference', { width: key })
    })) },
    { label: 'Line Spacing', submenu: Object.keys(SPACING).map((key) => ({
      id: `readingSpacing-${key}`, label: title(key), type: 'radio', checked: settings.reading.spacing === key,
      click: () => changeReading('preference', { spacing: key })
    })) },
    { type: 'separator' },
    { label: 'Reset Reading Settings', click: () => changeReading('reset') }
  ];
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Open File...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            const opened = await openFileDialog();
            if (opened && mainWindow) {
              mainWindow.webContents.send('file:opened', opened);
            }
          }
        },
        {
          // CmdOrCtrl+Shift+F now belongs to folder search, so folder opening
          // moves to the explorer-style combo.
          label: 'Open Folder...',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: async () => {
            const opened = await openFolderDialog();
            if (opened && mainWindow) {
              mainWindow.webContents.send('folder:opened', opened);
            }
          }
        },
        ...(process.platform === 'win32' ? [
          { type: 'separator' },
          { id: 'exportPdf', label: 'Export as PDF...', enabled: Boolean(activeFilePath), click: () => exporter.start('pdf') },
          { id: 'exportHtml', label: 'Export as HTML...', enabled: Boolean(activeFilePath), click: () => exporter.start('html') },
          { id: 'printDocument', label: 'Print...', accelerator: 'CmdOrCtrl+Alt+P',
            enabled: Boolean(activeFilePath), click: () => exporter.start('print') },
          { type: 'separator' },
          { id: 'openInEditor', label: settings.editorPath
              ? `Open in Editor (${describeEditor(settings.editorPath).name})` : 'Open in Editor',
            accelerator: 'CmdOrCtrl+E', enabled: Boolean(activeFilePath), click: requestOpenInEditor },
          { id: 'showInExplorer', label: 'Show in Explorer', enabled: Boolean(activeFilePath), click: showCurrentInExplorer },
          { id: 'copyFilePath', label: 'Copy File Path', enabled: Boolean(activeFilePath), click: copyCurrentFilePath },
          { label: 'Choose Editor...', click: chooseEditor },
          { label: 'Use Detected Editor', click: () => {
            settings.editorPath = null;
            detectedEditor = null;
            saveSettings();
            selectedEditor();
          } }
        ] : []),
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Quick Open',
          accelerator: 'CmdOrCtrl+P',
          click: () => mainWindow?.webContents.send('view:quick-open')
        },
        {
          id: 'back',
          label: 'Back',
          accelerator: process.platform === 'darwin' ? 'Command+[' : 'Alt+Left',
          enabled: false,
          click: () => {
            if (mainWindow) mainWindow.webContents.send('history:back');
          }
        },
        {
          id: 'forward',
          label: 'Forward',
          accelerator: process.platform === 'darwin' ? 'Command+]' : 'Alt+Right',
          enabled: false,
          click: () => {
            if (mainWindow) mainWindow.webContents.send('history:forward');
          }
        },
        { type: 'separator' },
        {
          id: 'liveReload',
          label: 'Live Reload',
          type: 'checkbox',
          checked: settings.liveReload,
          accelerator: 'CmdOrCtrl+Shift+L',
          click: (item) => setLiveReload(item.checked)
        },
        {
          id: 'tableOfContents',
          label: 'Table of Contents',
          type: 'checkbox',
          checked: settings.tableOfContents,
          accelerator: 'CmdOrCtrl+Shift+O',
          click: (item) => setTableOfContents(item.checked)
        },
        {
          id: 'reopenLastFolder',
          label: 'Reopen Last Folder',
          type: 'checkbox',
          checked: settings.reopenLastFolder,
          click: (item) => {
            settings.reopenLastFolder = item.checked;
            saveSettings();
          }
        },
        {
          label: 'Toggle Theme',
          accelerator: 'CmdOrCtrl+T',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('view:toggle-theme');
          }
        },
        {
          label: 'Toggle Sidebar',
          accelerator: 'CmdOrCtrl+B',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('view:toggle-sidebar');
          }
        },
        {
          label: 'Switch to File',
          submenu: Array.from({ length: 9 }, (_, i) => ({
            label: String(i + 1),
            accelerator: `CmdOrCtrl+${i + 1}`,
            click: () => {
              if (mainWindow) mainWindow.webContents.send('view:select-file', i + 1);
            }
          }))
        },
        { type: 'separator' },
        ...(process.platform === 'win32' ? [
          { label: 'Reading', submenu: readingMenu() },
          { id: 'focusMode', label: 'Focus Mode', type: 'checkbox', checked: readingFocus,
            accelerator: 'CmdOrCtrl+Alt+F', click: () => changeReading('toggle-focus') }
        ] : []),
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'reload' }
      ]
    },
    {
      label: 'Tools',
      submenu: [{ id: 'checkLinks', label: 'Check Links', enabled: Boolean(activeFilePath || folderRoot), accelerator: 'CmdOrCtrl+Alt+L',
        click: () => { mainWindow?.webContents.send('links:show'); scheduleLinkIndex(); } }]
    },
    {
      label: 'Help',
      submenu: [
        {
          id: 'help',
          label: 'Help',
          accelerator: 'F1',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('help:open');
          }
        },
        { type: 'separator' },
        {
          label: 'Get New Versions',
          click: () => { void shell.openExternal('https://glance.niranjans.tech/').catch(() => {}); }
        },
        {
          label: 'About Glance',
          click: async () => {
            await dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Glance',
              message: 'Glance — README viewer.\nOpen a .md file or a project folder from the File menu, or drop either here.'
            });
          }
        }
      ]
    }
  ];
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

for (const candidate of commandLinePaths(process.argv)) {
  queueOpenPath(candidate);
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  // A second launch (including dropping a file on Glance's icon) forwards its
  // path to the window that is already open instead of starting a second copy.
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
    for (const candidate of commandLinePaths(argv)) {
      queueOpenPath(candidate);
    }
    if (app.isReady()) ensureWindow();
  });

  // macOS sends Finder opens (Open With, Dock drops) through this event rather
  // than argv. It can fire before the app is ready.
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    queueOpenPath(filePath);
  });

  app.whenReady().then(async () => {
    await loadSettings();
    registerFileProtocol();
    buildMenu();
    ensureWindow();

    app.on('activate', () => {
      ensureWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    fileWatcher.stop();
    treeWatcher.stop();
  });
}

// --- IPC: renderer asks main to open a dialog + read the file ---
ipcMain.handle('dialog:openFile', () => openFileDialog());

// --- IPC: help is read only when the Help menu item is used ---
ipcMain.handle('help:read', async () => {
  try {
    return await fs.readFile(HELP_PATH, 'utf8');
  } catch {
    return null;
  }
});

// --- IPC: the table of contents preference, read once on renderer startup ---
ipcMain.handle('toc:get-enabled', () => settings.tableOfContents);

// The rail's own icon toggles the same persisted preference as the View menu.
ipcMain.on('toc:set-enabled', (_event, enabled) => setTableOfContents(enabled !== false));

// A stale response cannot launch a different document after navigation.
ipcMain.on('editor:open', async (event, payload) => {
  if (process.platform !== 'win32' || event.sender !== mainWindow?.webContents ||
      !editorRequest || payload?.requestId !== editorRequest.id) return;
  const request = editorRequest;
  editorRequest = null;
  if (request.filePath !== activeFilePath || request.root !== allowedRoot) return;
  const file = await currentDocumentPath();
  if (!file || request.id !== editorRequestId || request.filePath !== activeFilePath) {
    editorNotice('Could not open the editor');
    return;
  }
  const editor = selectedEditor();
  if (!editor || !await launchEditor(editor, file, payload.line)) {
    editorNotice('Could not open the editor');
  }
});

// Synchronous preference read is limited to the app's top frame and is used
// once by preload, before the document can render at the default size.
ipcMain.on('reading:initial', (event) => {
  event.returnValue = event.sender === mainWindow?.webContents && event.senderFrame === event.sender.mainFrame
    ? readingState() : { ...DEFAULT_READING, focus: false };
});
ipcMain.on('reading:change', (event, command) => {
  if (process.platform !== 'win32' || event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) return;
  if (['larger', 'smaller', 'reset-size', 'reset', 'toggle-focus', 'focus-off'].includes(command)) changeReading(command);
});

// --- IPC: open a known path in the session (sidebar, shortcuts, history) ---
ipcMain.handle('file:read', async (_event, filePath) => {
  if (typeof filePath !== 'string' || filePath.length === 0) return null;
  if (!ALLOWED_EXTS.has(path.extname(filePath).toLowerCase())) return null;
  const guarded = await guardPath(path.dirname(filePath), filePath);
  if (!guarded.ok) return null;
  const opened = await openPath(guarded.path);
  return opened.status === 'ok' ? opened.document : null;
});

// --- IPC: a path arrived from the outside (drag-and-drop), so it may be a
// folder and it starts a fresh session either way ---
ipcMain.handle('path:open', async (_event, candidate) => {
  if (typeof candidate !== 'string' || candidate.length === 0) {
    return { status: 'missing', displayPath: '' };
  }
  const info = await fs.stat(candidate).catch(() => null);
  if (!info) return { status: 'missing', displayPath: path.basename(candidate) };
  if (info.isDirectory()) {
    const opened = await openFolder(candidate);
    if (!opened) return { status: 'failed', displayPath: path.basename(candidate) };
    if (mainWindow) mainWindow.webContents.send('folder:opened', opened);
    return { status: 'ok' };
  }
  const opened = await openPath(candidate);
  if (opened.status !== 'ok') return opened;
  if (mainWindow) mainWindow.webContents.send('file:opened', opened.document);
  return { status: 'ok' };
});


// Worker owns parsing and filesystem checks. Its inputs come only from main's
// cached folder scan; renderer requests cannot supply a root or a path.
let linkWorker = null, linkTimer = null, linkSequence = 0;
let linkSnapshot = { problems: [], backlinks: {}, metadata: {}, skipped: [], checking: false };
function validDocsSender(event) {
  return !!mainWindow && event.sender === mainWindow.webContents && event.senderFrame === mainWindow.webContents.mainFrame;
}
function scheduleLinkIndex() {
  clearTimeout(linkTimer);
  const id = ++linkSequence;
  if (linkSnapshot.root !== allowedRoot || linkSnapshot.single !== !folderRoot) {
    linkSnapshot = { root: allowedRoot, single: !folderRoot, problems: [], backlinks: {}, metadata: {}, skipped: [] };
  }
  linkSnapshot = { ...linkSnapshot, checking: true };
  mainWindow?.webContents.send('links:changed', linkSnapshot);
  linkTimer = setTimeout(() => {
    if (!allowedRoot || (!folderRoot && !activeFilePath)) return;
    if (!linkWorker) {
      linkWorker = new Worker(path.join(__dirname, 'link-index-worker.js'));
      linkWorker.on('message', (message) => {
        if (message.id !== linkSequence) return;
        linkSnapshot = message.result ? { ...message.result, checking: false } : { ...linkSnapshot, checking: false, error: message.error };
        mainWindow?.webContents.send('links:changed', linkSnapshot);
      });
      linkWorker.on('error', () => {
        linkWorker = null;
        linkSnapshot = { ...linkSnapshot, checking: false, error: 'Could not check links' };
        mainWindow?.webContents.send('links:changed', linkSnapshot);
      });
    }
    linkWorker.postMessage({ id, root: allowedRoot, single: !folderRoot,
      files: folderRoot ? folderFiles : [toPosix(path.relative(allowedRoot, activeFilePath))] });
  }, 300);
}
ipcMain.handle('links:get', (event) => validDocsSender(event) ? linkSnapshot : null);
ipcMain.handle('frontmatter:get', (event) => validDocsSender(event) && settings.frontmatterOpen);
ipcMain.on('frontmatter:set', (event, open) => {
  if (!validDocsSender(event) || typeof open !== 'boolean') return;
  settings.frontmatterOpen = open; saveSettings();
});
ipcMain.handle('links:open', async (event, payload) => {
  if (!validDocsSender(event) || !payload || typeof payload.file !== 'string') return null;
  const entries = [...linkSnapshot.problems, ...Object.values(linkSnapshot.backlinks).flat()];
  if (!entries.some(row => row.file === payload.file && row.line === payload.line)) return null;
  if (folderRoot) return openFolderFile(payload.file);
  if (!activeFilePath) return null;
  const safe = await guardPath(allowedRoot, activeFilePath);
  return safe.ok ? openPath(safe.path) : null;
});

// --- IPC: a file picked from the folder tree ---
ipcMain.handle('folder:file', async (_event, relative) => {
  const result = await openFolderFile(relative);
  if (result.status === 'missing') await refreshFolderIndex();
  return result;
});

ipcMain.handle('files:recent', () => settings.recentFiles.map((filePath) => ({
  filePath, name: path.basename(filePath)
})));

// --- IPC: a relative link inside a rendered document ---
ipcMain.handle('link:follow', (_event, href) => followLink(href));

// --- IPC: sidebar search, in the open folder or across opened files ---
ipcMain.on('search:start', (event, payload) => {
  const searchId = payload && payload.searchId;
  const query = payload && payload.query;
  const scope = payload && payload.scope;
  if (!Number.isInteger(searchId)) return;
  const finishEmpty = () => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('search:done', { searchId, truncated: false });
    }
  };
  if (typeof query !== 'string' || query.length < 2) {
    finishEmpty();
    return;
  }
  activeSearchId = searchId;
  const token = ++searchToken;
  if (scope === 'opened') {
    const paths = Array.isArray(payload.paths) ? payload.paths : [];
    runOpenedSearch({ query, searchId, token, sender: event.sender, paths }).catch(finishEmpty);
    return;
  }
  if (!folderRoot) {
    finishEmpty();
    return;
  }
  runFolderSearch({ query, searchId, token, sender: event.sender }).catch(finishEmpty);
});

ipcMain.on('search:cancel', (_event, searchId) => {
  if (searchId !== activeSearchId) return;
  cancelActiveSearch();
});

// --- IPC: the renderer owns history; main only greys out the menu items ---
ipcMain.on('history:state', (_event, state) => {
  const menu = Menu.getApplicationMenu();
  if (!menu) return;
  const back = menu.getMenuItemById('back');
  const forward = menu.getMenuItemById('forward');
  if (back) back.enabled = Boolean(state && state.canBack);
  if (forward) forward.enabled = Boolean(state && state.canForward);
});

// --- IPC: renderer asks main to open a URL in the default browser ---
ipcMain.on('shell:openExternal', (_event, url) => {
  if (typeof url !== 'string') return;
  if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')) {
    shell.openExternal(url);
  }
});

// Code-block copy uses the OS clipboard in main; the renderer never gets a
// Node clipboard module.
ipcMain.handle('clipboard:write-text', (_event, text) => {
  if (typeof text !== 'string') return false;
  clipboard.writeText(text);
  return true;
});

// --- IPC: the renderer owns the session list; keep its paths for the next
// launch. Only paths with a supported extension are stored, and restore
// resolves them again before opening anything. ---
ipcMain.on('session:save', (_event, paths) => {
  if (!Array.isArray(paths)) return;
  const session = [];
  const seen = new Set();
  for (const candidate of paths) {
    if (typeof candidate !== 'string' || candidate.length === 0) continue;
    if (!ALLOWED_EXTS.has(path.extname(candidate).toLowerCase())) continue;
    const absolute = path.resolve(candidate);
    if (seen.has(absolute)) continue;
    seen.add(absolute);
    session.push(absolute);
    if (session.length >= 100) break;
  }
  if (JSON.stringify(settings.lastSession) === JSON.stringify(session)) return;
  settings.lastSession = session;
  saveSettings();
});

// --- IPC: renderer closed the active file from the session list ---
ipcMain.on('file:closed', () => {
  activeFilePath = null;
  if (!folderRoot) {
    clearTimeout(linkTimer); linkSequence++;
    linkSnapshot = { problems: [], backlinks: {}, metadata: {}, skipped: [], checking: false };
    mainWindow?.webContents.send('links:changed', linkSnapshot);
  }
  editorRequest = null;
  editorRequestId += 1;
  syncEditorMenu();
  activeRelative = null;
  fileWatcher.stop();
  rememberActiveFile(null);
  if (mainWindow) {
    mainWindow.setTitle(folderName ? `${folderName} — Glance` : 'Glance');
  }
});

// --- IPC: renderer reports current filename so the OS title stays correct ---
ipcMain.on('window:setTitle', (_event, fileName) => {
  if (!mainWindow) return;
  if (typeof fileName === 'string' && fileName.length > 0) {
    mainWindow.setTitle(`${fileName} — Glance`);
  } else {
    mainWindow.setTitle('Glance');
  }
});
