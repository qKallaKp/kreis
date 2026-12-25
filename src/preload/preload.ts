import { contextBridge, ipcRenderer } from 'electron'
const call = (name: string) => (...a: any[]) => ipcRenderer.invoke('kreis:' + name, ...a).then((r: any) => { if (!r.ok) throw new Error(r.error); return r.value })
const names = ['snapshot', 'setName', 'createBoard', 'createCard', 'moveCard', 'comment', 'createInvite', 'parseInvite', 'join', 'syncNow', 'diagnostics', 'copy', 'saveReport', 'fixFirewall', 'netProfile', 'openNetworkSettings']
const api: any = Object.fromEntries(names.map((n) => [n, call(n)]))
api.onState = (f: (s: any) => void) => { const l = (_: any, s: any) => f(s); ipcRenderer.on('kreis:state', l); return () => ipcRenderer.off('kreis:state', l) }
api.onLog = (f: () => void) => { const l = () => f(); ipcRenderer.on('kreis:log', l); return () => ipcRenderer.off('kreis:log', l) }
contextBridge.exposeInMainWorld('kreis', api)
