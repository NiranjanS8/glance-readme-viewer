// Preload bridge: the ONLY Node/Electron access the renderer gets.
// Renderer never touches fs, dialog, or shell directly.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getLinkIndex: () => ipcRenderer.invoke('links:get'),
  getFrontmatterOpen: () => ipcRenderer.invoke('frontmatter:get'),
  setFrontmatterOpen: (open) => ipcRenderer.send('frontmatter:set', open),
  openIndexedLink: (file, line) => ipcRenderer.invoke('links:open', { file, line }),
  onLinkIndex: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('links:changed', listener);
    return () => ipcRenderer.removeListener('links:changed', listener);
  },
  onCheckLinks: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('links:show', listener);
    return () => ipcRenderer.removeListener('links:show', listener);
  },
  initialReading: ipcRenderer.sendSync('reading:initial'),
  changeReading: (command) => ipcRenderer.send('reading:change', command),
  onReadingChanged: (callback) => {
    const listener = (_event, settings) => callback(settings);
    ipcRenderer.on('reading:changed', listener);
    return () => ipcRenderer.removeListener('reading:changed', listener);
  },
  requestExport: (kind) => ipcRenderer.send('export:request', kind),
  sendExportSnapshot: (id, html) => ipcRenderer.send('export:snapshot', { id, html }),
  revealExport: () => ipcRenderer.send('export:reveal'),
  onExportSnapshotRequest: (callback) => {
    const listener = (_event, id) => callback(id);
    ipcRenderer.on('export:snapshot-request', listener);
    return () => ipcRenderer.removeListener('export:snapshot-request', listener);
  },
  onExportNotice: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('export:notice', listener);
    return () => ipcRenderer.removeListener('export:notice', listener);
  },
  onEditorLineRequest: (callback) => {
    const listener = (_event, requestId) => callback(requestId);
    ipcRenderer.on('editor:request-line', listener);
    return () => ipcRenderer.removeListener('editor:request-line', listener);
  },
  openInEditor: (requestId, line) => ipcRenderer.send('editor:open', { requestId, line }),
  onEditorNotice: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('editor:notice', listener);
    return () => ipcRenderer.removeListener('editor:notice', listener);
  },
  getRecentFiles: () => ipcRenderer.invoke('files:recent'),
  onQuickOpen: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('view:quick-open', listener);
    return () => ipcRenderer.removeListener('view:quick-open', listener);
  },
  // Opens the native file dialog via main; resolves to { document, files } or null.
  openFileDialog: () => ipcRenderer.invoke('dialog:openFile'),

  // Copies raw fenced-code text through main's OS clipboard.
  copyText: (text) => ipcRenderer.invoke('clipboard:write-text', text),

  // Reads the bundled help document. Only called when Help is selected.
  readHelp: () => ipcRenderer.invoke('help:read'),

  onOpenHelp: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('help:open', listener);
    return () => ipcRenderer.removeListener('help:open', listener);
  },

  // Reads a known path (used for drag-and-drop where renderer only has a path string).
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),

  // A dropped path can be a file or a folder; main decides and pushes the
  // result as 'file:opened' or 'folder:opened'.
  openDroppedPath: (filePath) => ipcRenderer.invoke('path:open', filePath),

  // Opens a file picked from the folder tree, by path relative to the folder.
  openFolderFile: (relativePath) => ipcRenderer.invoke('folder:file', relativePath),

  // Follows a relative link from the open document: opens another document,
  // hands a non-Markdown file to the OS, or explains why it did neither.
  followLink: (href) => ipcRenderer.invoke('link:follow', href),

  // Fired when a folder was opened (dialog, drop or last-folder restore),
  // carrying the tree and, when one exists, the root README.
  onFolderOpened: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('folder:opened', listener);
    return () => ipcRenderer.removeListener('folder:opened', listener);
  },

  // Fired after a debounced rescan when files were added/removed/renamed.
  onFolderChanged: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('folder:changed', listener);
    return () => ipcRenderer.removeListener('folder:changed', listener);
  },

  // Back/forward live in the renderer; main only enables the menu items.
  setHistoryState: (state) => ipcRenderer.send('history:state', state),

  onHistoryBack: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('history:back', listener);
    return () => ipcRenderer.removeListener('history:back', listener);
  },

  onHistoryForward: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('history:forward', listener);
    return () => ipcRenderer.removeListener('history:forward', listener);
  },

  // Sidebar search runs in main; batches arrive as files are read so a large
  // folder fills the sidebar progressively instead of blocking it.
  searchFolder: (searchId, query) =>
    ipcRenderer.send('search:start', { searchId, query, scope: 'folder' }),

  // Same pipeline, but limited to files this session has already opened.
  searchOpened: (searchId, query, paths) =>
    ipcRenderer.send('search:start', { searchId, query, scope: 'opened', paths }),

  cancelSearch: (searchId) => ipcRenderer.send('search:cancel', searchId),

  onSearchBatch: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('search:batch', listener);
    return () => ipcRenderer.removeListener('search:batch', listener);
  },

  onSearchDone: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('search:done', listener);
    return () => ipcRenderer.removeListener('search:done', listener);
  },

  // Real filesystem path behind a dropped File. The non-standard File.path
  // was removed in Electron 32, so dropped files carry no path otherwise.
  getPathForFile: (file) => webUtils.getPathForFile(file),

  // Fired when main opened a file via menu/shortcut.
  onFileOpened: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('file:opened', listener);
    return () => ipcRenderer.removeListener('file:opened', listener);
  },

  // Fired when the open file changed on disk, carrying its fresh contents.
  onFileChanged: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('file:changed', listener);
    return () => ipcRenderer.removeListener('file:changed', listener);
  },

  // Fired when the open file is deleted or renamed away.
  onFileMissing: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('file:missing', listener);
    return () => ipcRenderer.removeListener('file:missing', listener);
  },

  // Fired when View > Toggle Theme (or CmdOrCtrl+T) is used.
  onToggleTheme: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('view:toggle-theme', listener);
    return () => ipcRenderer.removeListener('view:toggle-theme', listener);
  },

  // Fired when View > Toggle Sidebar (or CmdOrCtrl+B) is used.
  onToggleSidebar: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('view:toggle-sidebar', listener);
    return () => ipcRenderer.removeListener('view:toggle-sidebar', listener);
  },

  // Fired when View > Switch to File (or CmdOrCtrl+1-9) is used; position is
  // 1-based into the sidebar list.
  onSelectFile: (callback) => {
    const listener = (_event, position) => callback(position);
    ipcRenderer.on('view:select-file', listener);
    return () => ipcRenderer.removeListener('view:select-file', listener);
  },

  // Table of contents preference, owned by main so the View menu checkbox and
  // the panel agree between launches.
  getTocEnabled: () => ipcRenderer.invoke('toc:get-enabled'),
  setTocEnabled: (enabled) => ipcRenderer.send('toc:set-enabled', enabled),

  // Fired when View > Table of Contents (or CmdOrCtrl+Shift+O) is used.
  onTocEnabledChanged: (callback) => {
    const listener = (_event, enabled) => callback(enabled);
    ipcRenderer.on('toc:enabled-changed', listener);
    return () => ipcRenderer.removeListener('toc:enabled-changed', listener);
  },

  // Open a URL in the user's default browser.
  openExternal: (url) => ipcRenderer.send('shell:openExternal', url),

  // Keep the native window title in sync with the open file.
  setTitle: (fileName) => ipcRenderer.send('window:setTitle', fileName),

  // Persist the opened-file list so the next launch can restore the session.
  saveSession: (paths) => ipcRenderer.send('session:save', paths),

  // The renderer removed the active file from the session list; stop watching
  // it and clear the persisted last-file marker.
  closeActiveFile: () => ipcRenderer.send('file:closed')
});
