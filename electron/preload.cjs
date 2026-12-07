const { contextBridge, ipcRenderer } = require("electron");

function listen(channel, cb) {
  const handler = (_ev, data) => cb(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld("poeOverlay", {
  isElectron: true,
  onClipboardItem: (cb) => listen("clipboard-item", cb),
  onLevelUp: (cb) => listen("level-up", cb),
  onZoneChange: (cb) => listen("zone-change", cb),
  onClickThrough: (cb) => listen("click-through", cb),
  readClipboard: () => ipcRenderer.invoke("read-clipboard"),
  getLogStatus: () => ipcRenderer.invoke("get-log-status"),
  pickLogFile: () => ipcRenderer.invoke("pick-log-file"),
  toggleClickThrough: () => ipcRenderer.send("toggle-click-through"),
  hideOverlay: () => ipcRenderer.send("hide-overlay"),
  openExternal: (url) => ipcRenderer.send("open-external", url),
});
