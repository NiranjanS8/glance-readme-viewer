const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { isExecutable, describeEditor, detectEditor, editorArguments, launchEditor } = require('../editor');
const env = { LOCALAPPDATA: 'C:\\Local', ProgramFiles: 'C:\\Programs', 'ProgramFiles(x86)': 'C:\\Programs86', SystemRoot: 'C:\\Windows' };
const code = 'C:\\Local\\Programs\\Microsoft VS Code\\Code.exe';
const cursor = 'C:\\Local\\Programs\\cursor\\Cursor.exe';
const notepad = 'C:\\Windows\\System32\\notepad.exe';
function fakeFS(files) { return { existsSync: (file) => files.has(file), statSync: () => ({ isFile: () => true }) }; }

test('Windows detection priority and fallback use existing resolved executables', () => {
  const files = new Set([code, cursor, notepad]);
  assert.equal(detectEditor(env, fakeFS(files)).name, 'VS Code');
  files.delete(code);
  assert.equal(detectEditor(env, fakeFS(files)).name, 'Cursor');
  files.delete(cursor);
  assert.equal(detectEditor(env, fakeFS(files)).name, 'Notepad');
  files.clear();
  assert.equal(detectEditor(env, fakeFS(files)), null);
  for (const [suffix, name] of [
    ['Microsoft VS Code Insiders\\Code - Insiders.exe', 'VS Code Insiders'],
    ['VSCodium\\VSCodium.exe', 'VSCodium'], ['Sublime Text\\sublime_text.exe', 'Sublime Text'],
    ['Notepad++\\notepad++.exe', 'Notepad++']
  ]) assert.equal(detectEditor(env, fakeFS(new Set([`C:\\Programs86\\${suffix}`, notepad]))).name, name);
});
test('executable validation rejects missing files, directories, relative paths and non-exes', () => {
  const f = fakeFS(new Set([code, 'C:\\tool.cmd']));
  assert.equal(isExecutable(code, f), true);
  for (const candidate of ['Code.exe', 'C:\\tool.cmd', 'C:\\missing.exe', null]) assert.equal(isExecutable(candidate, f), false);
  assert.equal(isExecutable(code, { ...f, statSync: () => ({ isFile: () => false }) }), false);
});
test('all supported editors receive safe argument arrays and bounded line values', () => {
  const file = 'C:\\My docs & notes (draft)\\guide.md';
  for (const executable of ['Code.exe', 'Cursor.exe', 'Code - Insiders.exe', 'VSCodium.exe'])
    assert.deepEqual(editorArguments(describeEditor(executable), file, 42), ['--goto', `${file}:42`]);
  assert.deepEqual(editorArguments(describeEditor('sublime_text.exe'), file, 42), [`${file}:42`]);
  assert.deepEqual(editorArguments(describeEditor('notepad++.exe'), file, 42), ['-n42', file]);
  for (const executable of ['notepad.exe', 'custom.exe'])
    assert.deepEqual(editorArguments(describeEditor(executable), file, 42), [file]);
  for (const line of [undefined, '4 & calc', -1, 1.5, Infinity])
    assert.deepEqual(editorArguments(describeEditor(code), file, line), ['--goto', `${file}:1`]);
});
test('spawn uses no shell, detaches/unrefs and handles both synchronous and asynchronous failures', async () => {
  let unref = false;
  const ok = await launchEditor(describeEditor(code), 'C:\\a & (b).md', 9, (exe, args, options) => {
    assert.equal(exe, code);
    assert.deepEqual(args, ['--goto', 'C:\\a & (b).md:9']);
    assert.deepEqual(options, { shell: false, detached: true, stdio: 'ignore' });
    const child = new EventEmitter();
    child.unref = () => { unref = true; };
    process.nextTick(() => child.emit('spawn'));
    return child;
  });
  assert.equal(ok && unref, true);
  assert.equal(await launchEditor(describeEditor(code), 'x', 1, () => { throw Error('ENOENT'); }), false);
  assert.equal(await launchEditor(describeEditor(code), 'x', 1, () => {
    const child = new EventEmitter();
    process.nextTick(() => child.emit('error', Error('ENOENT')));
    return child;
  }), false);
});
test('actual heading renderer preserves IDs and markdown-it source lines', () => {
  const md = require('markdown-it')().use(require('markdown-it-anchor'));
  const source = fs.readFileSync(path.join(__dirname, '../renderer.js'), 'utf8');
  const start = source.indexOf('  const renderHeadingOpen =');
  const end = source.indexOf('  md.use(markdownitFootnote);', start);
  vm.runInNewContext(source.slice(start, end), { md });
  const html = md.render('# First\n\ntext\n\n## Second\n\nSetext\n------\n\n> ### Nested\n');
  assert.match(html, /<h1[^>]*id="first"[^>]*data-line="1"/);
  assert.match(html, /<h2[^>]*id="second"[^>]*data-line="5"/);
  assert.match(html, /<h2[^>]*id="setext"[^>]*data-line="7"/);
  assert.match(html, /<h3[^>]*id="nested"[^>]*data-line="10"/);
});

function mainHarness() {
  const handlers = new Map();
  const messages = [];
  const launched = [];
  const files = new Set([code, cursor, notepad, 'C:\\docs\\file.md']);
  let menu;
  let selection = null;
  let detections = 0;
  const fake = fakeFS(files);
  const webContents = { send: (...args) => messages.push(args) };
  const window = { webContents, setTitle() {} };
  const electron = {
    app: { requestSingleInstanceLock: () => false, quit() {}, on() {}, getPath: () => 'C:\\settings' },
    protocol: { registerSchemesAsPrivileged() {} },
    ipcMain: { on: (name, handler) => handlers.set(name, handler), handle: (name, handler) => handlers.set(name, handler) },
    Menu: { getApplicationMenu: () => menu, setApplicationMenu: (value) => { menu = value; },
      buildFromTemplate: (template) => {
        const flatten = (items) => items.flatMap((item) => [item, ...flatten(item.submenu || [])]);
        const entries = flatten(template);
        return { entries, getMenuItemById: (id) => entries.find((item) => item.id === id) };
      } },
    dialog: { showOpenDialog: async () => ({ canceled: !selection, filePaths: selection ? [selection] : [] }) },
    shell: { showItemInFolder: (file) => messages.push(['reveal', file]) },
    clipboard: { writeText: (file) => messages.push(['copy', file]) }
  };
  const context = vm.createContext({ process: { platform: 'win32', argv: [] }, console, URL,
    __dirname: path.join(__dirname, '..'), setTimeout, clearTimeout,
    require: (name) => {
      if (name === 'electron') return electron;
      if (name === 'fs/promises') return { mkdir: async () => {}, writeFile: async () => {},
        stat: async (file) => ({ isFile: () => files.has(file) }) };
      if (name === './reading-settings') return require('../reading-settings');
      if (name === './export') return { createExporter: () => ({ busy: () => false, dispose() {}, start() {} }) };
      if (name === './watcher') return { createFileWatcher: () => ({ watch() {}, stop() {} }) };
      if (name === './folder') return { ...require('../folder'), createTreeWatcher: () => ({ watch() {}, stop() {} }),
        guardPath: async (root, file) => ({ ok: root === 'C:\\docs' && files.has(file), path: file }) };
      if (name === './editor') return { describeEditor, isExecutable: (file) => isExecutable(file, fake),
        detectEditor: () => { detections++; return detectEditor(env, fake); },
        launchEditor: async (...args) => { launched.push(args); return true; } };
      return require(name);
    } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8') + `
    globalThis.actions = { buildMenu, selectedEditor, chooseEditor, requestOpenInEditor,
      showCurrentInExplorer, copyCurrentFilePath, setActiveFile,
      attach(window) { mainWindow = window; allowedRoot = 'C:\\\\docs'; },
      preference() { return settings.editorPath; } };`, context);
  context.actions.attach(window);
  context.actions.buildMenu();
  return { actions: context.actions, handlers, messages, launched, files, webContents,
    menu: () => menu, detections: () => detections, choose: (value) => { selection = value; } };
}
test('main menu state, detection caching, editor selection and missing editor recovery', async () => {
  const h = mainHarness();
  assert.equal(h.menu().getMenuItemById('openInEditor').enabled, false);
  h.actions.setActiveFile('C:\\docs\\file.md');
  assert.equal(h.menu().getMenuItemById('openInEditor').enabled, true);
  assert.equal(h.actions.selectedEditor().name, 'VS Code');
  h.actions.selectedEditor();
  assert.equal(h.detections(), 1);
  h.files.delete(code);
  assert.equal(h.actions.selectedEditor().name, 'Cursor');
  assert.equal(h.detections(), 2);
  h.choose(notepad); await h.actions.chooseEditor();
  assert.equal(h.actions.preference(), notepad);
  assert.equal(h.menu().getMenuItemById('openInEditor').label, 'Open in Editor (Notepad)');
  h.choose('C:\\bad.cmd'); await h.actions.chooseEditor();
  assert.equal(h.actions.preference(), notepad);
  assert.equal(h.messages.at(-1)[1], 'Choose an existing .exe file');
  h.files.delete(notepad);
  assert.equal(h.actions.selectedEditor().name, 'Cursor');
  assert.equal(h.actions.preference(), null);
  await h.actions.showCurrentInExplorer(); await h.actions.copyCurrentFilePath();
  assert.deepEqual(h.messages.slice(-2), [['reveal', 'C:\\docs\\file.md'], ['copy', 'C:\\docs\\file.md']]);
  h.handlers.get('file:closed')();
  assert.equal(h.menu().getMenuItemById('openInEditor').enabled, false);
});
test('main uses its guarded document path and rejects unsolicited, repeated or stale requests', async () => {
  const h = mainHarness();
  const invoke = (payload) => h.handlers.get('editor:open')({ sender: h.webContents }, payload);
  await invoke({ requestId: 1, filePath: 'C:\\evil.md', line: 99 });
  assert.equal(h.launched.length, 0);
  h.actions.setActiveFile('C:\\docs\\file.md');
  h.actions.requestOpenInEditor();
  let id = h.messages.at(-1)[1];
  await invoke({ requestId: id, filePath: 'C:\\evil.md', line: 42 });
  assert.equal(h.launched[0][1], 'C:\\docs\\file.md');
  assert.equal(h.launched[0][2], 42);
  await invoke({ requestId: id, line: 4 });
  assert.equal(h.launched.length, 1);
  h.actions.requestOpenInEditor(); id = h.messages.at(-1)[1];
  h.actions.setActiveFile('C:\\docs\\another.md');
  await invoke({ requestId: id, line: 8 });
  assert.equal(h.launched.length, 1);
  h.actions.requestOpenInEditor(); id = h.messages.at(-1)[1];
  await invoke({ requestId: id, line: 1 });
  assert.equal(h.launched.length, 1);
  assert.equal(h.messages.at(-1)[1], 'Could not open the editor');
});


test('reading controls replace whole-window zoom and validate IPC commands', () => {
  const h = mainHarness();
  const event = { sender: h.webContents, senderFrame: h.webContents.mainFrame };
  h.handlers.get('reading:initial')(event);
  assert.equal(event.returnValue.size, 100);
  h.handlers.get('reading:change')(event, 'larger');
  assert.equal(h.messages.at(-1)[0], 'reading:changed');
  assert.equal(h.messages.at(-1)[1].size, 110);
  assert.equal(h.menu().getMenuItemById('readingSize').label, 'Text Size: 110%');
  const before = h.messages.length;
  h.handlers.get('reading:change')(event, { size: 999 });
  h.handlers.get('reading:change')({ sender: {} }, 'larger');
  assert.equal(h.messages.length, before);
  h.handlers.get('reading:change')(event, 'toggle-focus');
  assert.equal(h.menu().getMenuItemById('focusMode').checked, true);
  h.handlers.get('reading:change')(event, 'reset');
  assert.equal(h.messages.at(-1)[1].size, 100);
  assert.equal(h.messages.at(-1)[1].focus, false);
});

test('docs IPC rejects foreign senders, subframes, arbitrary paths and invalid preferences', async () => {
  const h = mainHarness();
  h.webContents.mainFrame = {};
  const event = { sender: h.webContents, senderFrame: h.webContents.mainFrame };
  assert.equal(h.handlers.get('links:get')({ sender: {} }), null);
  assert.equal(h.handlers.get('links:get')({ sender: h.webContents, senderFrame: {} }), null);
  assert.equal(h.handlers.get('frontmatter:get')(event), false);
  h.handlers.get('frontmatter:set')({ sender: {} }, true);
  h.handlers.get('frontmatter:set')(event, 'true');
  assert.equal(h.handlers.get('frontmatter:get')(event), false);
  h.handlers.get('frontmatter:set')(event, true);
  assert.equal(h.handlers.get('frontmatter:get')(event), true);
  assert.equal(await h.handlers.get('links:open')(event, { file: '../outside.md', line: 1 }), null);
  assert.equal(h.menu().getMenuItemById('checkLinks').accelerator, 'CmdOrCtrl+Alt+L');
  assert.equal(h.menu().getMenuItemById('checkLinks').enabled, false);
  h.actions.setActiveFile('C:\\docs\\file.md');
  assert.equal(h.menu().getMenuItemById('checkLinks').enabled, true);
});
