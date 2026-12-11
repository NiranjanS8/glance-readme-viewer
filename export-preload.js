const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('exportBridge', {
  load: () => ipcRenderer.invoke('export:load'),
  images: (sources) => ipcRenderer.invoke('export:images', sources),
  complete: (result) => ipcRenderer.send('export:complete', result),
  failed: () => ipcRenderer.send('export:failed')
});
