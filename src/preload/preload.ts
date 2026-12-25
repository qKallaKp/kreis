import { contextBridge, ipcRenderer } from 'electron'
const call = (name: string) => (...a: any[]) => ipcRenderer.invoke('kreis:' + name, ...a).then((r: any) => { if (!r.ok) throw new Error(r.error); return r.value })
const names = ['status', 'setup', 'unlock', 'unlockRecovery', 'changePassword', 'newRecoveryCode', 'resetLocal', 'setName', 'snapshot', 'journal', 'markSeen', 'act', 'actMany', 'createBoard', 'createInvite', 'join', 'decideJoin',
  'syncNow', 'diagnostics', 'myAddress', 'connectManual', 'refetchBoard', 'dropBoard', 'dismissClosed', 'copy', 'openLink', 'saveText', 'savePdf', 'saveReport', 'saveBackup', 'fixFirewall', 'netProfile', 'openNetworkSettings', 'theme', 'setTheme', 'settings', 'setSetting', 'updateState', 'checkUpdate', 'downloadUpdate', 'installUpdate', 'win']
const api: any = Object.fromEntries(names.map((n) => [n, call(n)]))
const on = (ch: string) => (f: (d: any) => void) => { const l = (_: any, d: any) => f(d); ipcRenderer.on('kreis:' + ch, l); return () => ipcRenderer.off('kreis:' + ch, l) }
for (const ch of ['state', 'log', 'joinStep', 'closeRequest', 'maximized', 'theme', 'update', 'undo']) api['on' + ch[0].toUpperCase() + ch.slice(1)] = on(ch)
contextBridge.exposeInMainWorld('kreis', { ...api, platform: process.platform })
