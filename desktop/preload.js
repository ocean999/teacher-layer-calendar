const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApi', {
  isDesktop: true,
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (payload) => ipcRenderer.invoke('state:save', payload),
  syncWebDav: (payload) => ipcRenderer.invoke('webdav:sync', payload),
  testWebDav: (cfg) => ipcRenderer.invoke('webdav:test', cfg),
  importSchedule: (opts) => ipcRenderer.invoke('schedule:import', opts),
  exportExcelTemplate: () => ipcRenderer.invoke('excel:template'),
  checkUpdate: (cfg) => ipcRenderer.invoke('updater:check', cfg),
  applyUpdate: (downloadUrl) => ipcRenderer.invoke('updater:apply', downloadUrl),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  getWindowInfo: () => ipcRenderer.invoke('win:info'),
  setDesktopOptions: (opts) => ipcRenderer.invoke('win:options', opts),
  windowAction: (action) => ipcRenderer.invoke('win:action', action),
  isFullscreenBusy: () => ipcRenderer.invoke('win:is-fullscreen-busy'),
  getLanInfo: () => ipcRenderer.invoke('lan:info'),
  refreshLanCode: () => ipcRenderer.invoke('lan:refresh-code'),
  listSnapshots: () => ipcRenderer.invoke('snapshots:list'),
  createSnapshot: (note) => ipcRenderer.invoke('snapshots:create', note),
  restoreSnapshot: (id) => ipcRenderer.invoke('snapshots:restore', id),
  setPassThrough: (enabled) => ipcRenderer.invoke('win:passthrough', enabled),
  sendWebhook: (payload) => ipcRenderer.invoke('webhook:send', payload),
  onPassThroughChanged: (cb) => {
    const listener = (_, enabled) => cb(enabled);
    ipcRenderer.on('win:passthrough-changed', listener);
    return () => ipcRenderer.removeListener('win:passthrough-changed', listener);
  },
  onStateUpdated: (cb) => {
    const listener = (_, state) => cb(state);
    ipcRenderer.on('state:external-update', listener);
    return () => ipcRenderer.removeListener('state:external-update', listener);
  },
  onLockChanged: (cb) => {
    const listener = (_, locked) => cb(locked);
    ipcRenderer.on('win:lock-changed', listener);
    return () => ipcRenderer.removeListener('win:lock-changed', listener);
  },
  onHotkeyAction: (cb) => {
    const listener = (_, action) => cb(action);
    ipcRenderer.on('win:hotkey-action', listener);
    return () => ipcRenderer.removeListener('win:hotkey-action', listener);
  },
});
