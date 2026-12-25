// Главный процесс Electron: держит ядро Крайса и отдаёт его интерфейсу через IPC.
import { app, BrowserWindow, ipcMain, dialog, clipboard, shell } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { Core } from '../core/core.js'

const here = dirname(fileURLToPath(import.meta.url))

// второй экземпляр на одном компьютере для проверки: Kreis.exe --profile=2
const profile = process.argv.find((a) => a.startsWith('--profile='))?.split('=')[1]
if (profile) app.setPath('userData', app.getPath('userData') + '-' + profile.replace(/[^\w-]/g, ''))

let win: BrowserWindow | null = null
let core: Core

function send(ch: string, data?: any) { win?.webContents.send(ch, data) }

let pending: NodeJS.Timeout | null = null
function changed() { if (pending) return; pending = setTimeout(() => { pending = null; send('kreis:state', core.snapshot()) }, 120) }

async function boot() {
  core = new Core({ dataDir: join(app.getPath('userData'), 'kreis'), port: profile ? 0 : undefined, appVersion: app.getVersion() })
  core.on('change', changed)
  core.on('log', () => send('kreis:log'))
  await core.start()

  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 960, minHeight: 600,
    title: profile ? `Крайс (профиль ${profile})` : 'Крайс',
    backgroundColor: '#F6F3EE', autoHideMenuBar: true,
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
  })
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  if (process.env.KREIS_DEV_URL) win.loadURL(process.env.KREIS_DEV_URL)
  else win.loadFile(join(here, 'ui', 'index.html'))
}

const h = (name: string, fn: (...a: any[]) => any) => ipcMain.handle('kreis:' + name, async (_e, ...a) => {
  try { return { ok: true, value: await fn(...a) } } catch (e: any) { core?.note('error', `${name}: ${e.message}`); return { ok: false, error: e.message } }
})

h('snapshot', () => core.snapshot())
h('setName', (n: string) => core.setName(n))
h('createBoard', (name: string, owner: string) => core.createBoard(name, owner))
h('createCard', (b: string, t: string, c?: string) => core.createCard(b, t, c))
h('moveCard', (b: string, id: string, c: string) => core.moveCard(b, id, c))
h('comment', (b: string, id: string, t: string) => core.comment(b, id, t))
h('createInvite', (b: string, rights: 'full' | 'normal') => core.createInvite(b, rights))
h('parseInvite', (k: string) => core.parseInvite(k))
h('join', (k: string, name: string) => core.join(k, name))
h('syncNow', async () => { for (const id of core.boards.keys()) await core.pushAll(id); return true })
h('diagnostics', () => core.diagnostics())
h('copy', (t: string) => clipboard.writeText(t))
h('saveReport', async () => {
  const r = await dialog.showSaveDialog(win!, { title: 'Сохранить отчёт о связи', defaultPath: `kreis-report-${Date.now()}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] })
  if (r.canceled || !r.filePath) return null
  writeFileSync(r.filePath, JSON.stringify(core.diagnostics(), null, 2)); return r.filePath
})
// «Исправить связь»: добавляет правило брандмауэра с запросом прав администратора
h('fixFirewall', () => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve({ ok: false, error: 'Только для Windows' })
  const exe = process.execPath.replace(/'/g, "''")
  const cmd = `netsh advfirewall firewall delete rule name="Kreis"; netsh advfirewall firewall add rule name="Kreis" dir=in action=allow program="${exe}" enable=yes profile=private,domain`
  const ps = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command','${cmd.replace(/'/g, "''")}'`
  execFile('powershell.exe', ['-NoProfile', '-Command', ps], (err) => {
    core.note(err ? 'warn' : 'info', err ? 'правило брандмауэра не добавлено: ' + err.message : 'правило брандмауэра добавлено')
    resolve(err ? { ok: false, error: 'Нужны права администратора' } : { ok: true })
  })
}))
// профиль сети Windows: «Частная» или «Общедоступная»
h('netProfile', () => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve([])
  execFile('powershell.exe', ['-NoProfile', '-Command', 'Get-NetConnectionProfile | Select-Object Name,InterfaceAlias,NetworkCategory | ConvertTo-Json'], (err, out) => {
    if (err) return resolve([])
    try { const j = JSON.parse(out); resolve((Array.isArray(j) ? j : [j]).map((x: any) => ({ name: x.Name, iface: x.InterfaceAlias, category: ['Public', 'Private', 'DomainAuthenticated'][x.NetworkCategory] ?? String(x.NetworkCategory) }))) } catch { resolve([]) }
  })
}))
h('openNetworkSettings', () => shell.openExternal('ms-settings:network-status'))

app.whenReady().then(boot).catch((e) => { dialog.showErrorBox('Крайс не запустился', String(e?.stack || e)); app.quit() })
app.on('window-all-closed', async () => { await core?.stop().catch(() => {}); app.quit() })
