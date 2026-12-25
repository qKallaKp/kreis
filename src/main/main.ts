// Главный процесс: окно без системной рамки (своя шапка из макета), трей, ядро Крайса и IPC.
import { app, BrowserWindow, ipcMain, dialog, clipboard, shell, Tray, Menu, nativeImage, Notification, nativeTheme } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { Core } from '../core/core.js'

const here = dirname(fileURLToPath(import.meta.url))
const profile = process.argv.find((a) => a.startsWith('--profile='))?.split('=')[1]
if (profile) app.setPath('userData', app.getPath('userData') + '-' + profile.replace(/[^\w-]/g, ''))
if (!app.requestSingleInstanceLock()) app.quit()

let win: BrowserWindow | null = null
let tray: Tray | null = null
let core: Core
let quitting = false
let inTray = false
let lastPending = 0

const send = (ch: string, data?: any) => win?.webContents.send(ch, data)
let pend: NodeJS.Timeout | null = null
function changed() {
  if (pend) return
  pend = setTimeout(() => {
    pend = null; const snap = core.snapshot(); send('kreis:state', snap)
    const pending = snap.boards.reduce((s: number, b: any) => s + (b.pendingMine || 0), 0)
    if (inTray && lastPending > 0 && pending === 0) {
      const names = [...new Set(snap.boards.flatMap((b: any) => b.members.filter((m: any) => !m.me && m.online).map((m: any) => m.name)))]
      new Notification({ title: 'Крайс', body: `Всё дошло${names.length ? ' до ' + names.join(', ') : ''}. Компьютер можно выключать.`, icon: icon('icon.png') }).show()
    }
    lastPending = pending; updateTray(pending)
  }, 120)
}
const icon = (f: string) => nativeImage.createFromPath(join(here, 'assets', f))
function updateTray(pending: number) { if (tray) { tray.setToolTip(pending ? `Крайс · ${pending} правок ждут коллег` : 'Крайс · всё доставлено'); tray.setImage(icon(pending ? 'tray.png' : 'tray-off.png')) } }

function showWindow() { inTray = false; if (!win) return; win.show(); win.focus() }
function makeTray() {
  if (tray) return
  tray = new Tray(icon('tray.png'))
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Открыть Крайс', click: showWindow }, { type: 'separator' }, { label: 'Выйти', click: () => { quitting = true; app.quit() } }]))
  tray.on('click', showWindow)
}

async function boot() {
  core = new Core({ dataDir: join(app.getPath('userData'), 'kreis'), port: profile ? 0 : undefined, appVersion: app.getVersion() })
  core.on('change', changed)
  core.on('log', () => send('kreis:log'))
  core.on('joinStep', (s) => send('kreis:joinStep', s))
  core.on('joinRequest', () => {
    if (!win?.isVisible() || inTray) { const r = [...core.joinRequests.values()].at(-1); const n = new Notification({ title: 'Крайс', body: `${r?.name} хочет войти на доску «${r?.boardName}»`, icon: icon('icon.png') }); n.on('click', showWindow); n.show() }
    win?.flashFrame(true)
  })
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1024, minHeight: 640, frame: false, show: false,
    title: profile ? `Крайс (профиль ${profile})` : 'Крайс', icon: icon('icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f0f0f' : '#e4e4e2',
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
  })
  win.once('ready-to-show', () => win!.show())
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  win.on('close', (e) => { if (quitting) return; e.preventDefault(); send('kreis:closeRequest') })
  win.on('maximize', () => send('kreis:maximized', true)); win.on('unmaximize', () => send('kreis:maximized', false))
  nativeTheme.on('updated', () => send('kreis:theme', nativeTheme.shouldUseDarkColors ? 'dark' : 'light'))
  if (process.env.KREIS_DEV_URL) win.loadURL(process.env.KREIS_DEV_URL)
  else win.loadFile(join(here, 'ui', 'index.html'))
}

const h = (name: string, fn: (...a: any[]) => any) => ipcMain.handle('kreis:' + name, async (_e, ...a) => {
  try { return { ok: true, value: await fn(...a) } } catch (e: any) { core?.note('error', `${name}: ${e.message}`); return { ok: false, error: e.message } }
})

h('status', () => core.status())
h('setup', (name: string, pw: string) => core.setup(name, pw))
h('unlock', (pw: string) => core.unlock(pw))
h('unlockRecovery', (code: string) => core.unlockRecovery(code))
h('changePassword', (pw: string) => core.changePassword(pw))
h('newRecoveryCode', () => core.newRecoveryCode())
h('resetLocal', () => core.resetLocal())
h('setName', (n: string) => core.setName(n))
h('snapshot', () => core.snapshot())
h('journal', (b: string, since?: number) => core.journal(b, since))
h('markSeen', (b: string) => core.markSeen(b))
h('act', (b: string, type: any, data: any) => core.act(b, type, data))
h('actMany', (b: string, list: any[]) => core.actMany(b, list))
h('createBoard', (p: any) => core.createBoard(p))
h('createInvite', (b: string, rights: 'full' | 'normal') => core.createInvite(b, rights))
h('join', (code: string, manual?: string) => core.join(code, manual))
h('decideJoin', (id: string, ok: boolean) => core.decideJoin(id, ok))
h('syncNow', async () => { for (const id of core.boards.keys()) await core.pushAll(id); return true })
h('diagnostics', () => core.diagnostics())
h('myAddress', () => core.myAddress())
h('connectManual', (b: string, addr: string) => core.connectManual(b, addr))
h('refetchBoard', (b: string) => core.refetchBoard(b))
h('dropBoard', (b: string) => core.dropBoard(b))
h('dismissClosed', (id: string) => { core.closedBoards = core.closedBoards.filter((c) => c.id !== id); changed() })
h('copy', (t: string) => clipboard.writeText(t))
h('openLink', (url: string) => { const u = String(url).trim(); if (/^(\\\\|[a-zA-Z]:\\)/.test(u)) return shell.openPath(u); return shell.openExternal(/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u) })
h('saveText', async (name: string, content: string, ext = 'txt') => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })
  if (r.canceled || !r.filePath) return null; writeFileSync(r.filePath, content, 'utf8'); return r.filePath
})
h('savePdf', async (name: string, html: string) => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
  if (r.canceled || !r.filePath) return null
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, offscreen: true } })
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 } })
  w.destroy(); writeFileSync(r.filePath, pdf); return r.filePath
})
h('saveReport', async () => {
  const r = await dialog.showSaveDialog(win!, { title: 'Сохранить отчёт о связи', defaultPath: `kreis-report-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] })
  if (r.canceled || !r.filePath) return null; writeFileSync(r.filePath, JSON.stringify(core.diagnostics(), null, 2)); return r.filePath
})
h('fixFirewall', () => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve({ ok: false, error: 'Только для Windows' })
  const exe = process.execPath.replace(/'/g, "''")
  const cmd = `netsh advfirewall firewall delete rule name="Kreis"; netsh advfirewall firewall add rule name="Kreis" dir=in action=allow program="${exe}" enable=yes profile=private,domain`
  const ps = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command','${cmd.replace(/'/g, "''")}'`
  execFile('powershell.exe', ['-NoProfile', '-Command', ps], (err) => { core.note(err ? 'warn' : 'info', err ? 'правило брандмауэра не добавлено: ' + err.message : 'правило брандмауэра добавлено'); resolve(err ? { ok: false, error: 'Нужны права администратора' } : { ok: true }) })
}))
h('netProfile', () => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve([])
  execFile('powershell.exe', ['-NoProfile', '-Command', 'Get-NetConnectionProfile | Select-Object Name,InterfaceAlias,NetworkCategory | ConvertTo-Json'], (err, out) => {
    if (err) return resolve([])
    try { const j = JSON.parse(out); resolve((Array.isArray(j) ? j : [j]).map((x: any) => ({ name: x.Name, iface: x.InterfaceAlias, category: ['Public', 'Private', 'DomainAuthenticated'][x.NetworkCategory] ?? String(x.NetworkCategory) }))) } catch { resolve([]) }
  })
}))
h('openNetworkSettings', () => shell.openExternal('ms-settings:network-status'))
h('theme', () => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'))
h('setTheme', (t: 'system' | 'light' | 'dark') => { nativeTheme.themeSource = t; return nativeTheme.shouldUseDarkColors ? 'dark' : 'light' })
h('win', (cmd: string) => {
  if (!win) return
  if (cmd === 'min') win.minimize()
  else if (cmd === 'max') win.isMaximized() ? win.unmaximize() : win.maximize()
  else if (cmd === 'close') win.close()
  else if (cmd === 'tray') { makeTray(); inTray = true; win.hide(); new Notification({ title: 'Крайс работает в трее', body: 'Правки уйдут коллегам, как только они появятся в сети.', icon: icon('icon.png') }).show() }
  else if (cmd === 'quit') { quitting = true; app.quit() }
  return win.isMaximized()
})

app.on('second-instance', showWindow)
app.whenReady().then(boot).catch((e) => { dialog.showErrorBox('Крайс не запустился', String(e?.stack || e)); app.quit() })
app.on('before-quit', () => { quitting = true })
app.on('will-quit', async (e) => { if (core?.started) { e.preventDefault(); await core.stop().catch(() => {}); core.started = false; app.exit(0) } })
app.on('window-all-closed', () => { if (quitting) app.quit() })
