// Главный процесс: окно без системной рамки (своя шапка из макета), трей, ядро Крайса и IPC.
import { net, app, BrowserWindow, ipcMain, dialog, clipboard, shell, Tray, Menu, nativeImage, Notification, nativeTheme } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFileSync, readFileSync, existsSync, statSync } from 'node:fs'
import { classifyTarget } from './links.js'
import { execFile } from 'node:child_process'
import { Core } from '../core/core.js'
import { autoUpdater } from 'electron-updater'

const here = dirname(fileURLToPath(import.meta.url))
const profile = process.argv.find((a) => a.startsWith('--profile='))?.split('=')[1]
if (profile) app.setPath('userData', app.getPath('userData') + '-' + profile.replace(/[^\w-]/g, ''))
// для сквозных тестов: своя папка данных и язык; обновления в тестах не проверяем
if (process.env.KREIS_USERDATA) app.setPath('userData', process.env.KREIS_USERDATA)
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
      new Notification({ title: M('Крайс', 'Kreis'), body: M(`Всё дошло${names.length ? ' до ' + names.join(', ') : ''}. Компьютер можно выключать.`, `Everything delivered${names.length ? ' to ' + names.join(', ') : ''}. You can turn the computer off.`), icon: icon('icon.png') }).show()
    }
    lastPending = pending; updateTray(pending)
  }, 120)
}
const isMac = process.platform === 'darwin'
const FEED = 'https://github.com/qKallaKp/kreis/releases/download/latest'
const icon = (f: string) => nativeImage.createFromPath(join(here, 'assets', f))
function updateTray(pending: number) { if (tray) { tray.setToolTip(pending ? M(`Крайс · ${pending} правок ждут коллег`, `Kreis · ${pending} changes waiting for colleagues`) : M('Крайс · всё доставлено', 'Kreis · everything delivered')); tray.setImage(icon(pending ? 'tray.png' : 'tray-off.png')) } }

function showWindow() { inTray = false; if (!win) return; win.show(); win.focus() }
function makeTray(rebuild = false) {
  if (tray && !rebuild) return
  if (!tray) tray = new Tray(isMac ? icon('tray.png').resize({ width: 18, height: 18 }) : icon('tray.png'))
  tray.setContextMenu(Menu.buildFromTemplate([{ label: M('Открыть Крайс', 'Open Kreis'), click: showWindow }, { type: 'separator' }, { label: M('Выйти', 'Quit'), click: () => { quitting = true; app.quit() } }]))
  tray.on('click', showWindow)
}

// личные настройки этого компьютера (тема, язык) — не уходят коллегам
type Settings = { theme: 'system' | 'light' | 'dark'; lang: 'ru' | 'en'; autoCheck: boolean }
let settings: Settings = { theme: 'system', lang: 'ru', autoCheck: true }
const settingsFile = () => join(app.getPath('userData'), 'settings.json')
function loadSettings() {
  settings.lang = app.getLocale().toLowerCase().startsWith('ru') ? 'ru' : 'en'
  try { if (existsSync(settingsFile())) settings = { ...settings, ...JSON.parse(readFileSync(settingsFile(), 'utf8')) } } catch {}
  if (process.env.KREIS_LANG === 'ru' || process.env.KREIS_LANG === 'en') settings.lang = process.env.KREIS_LANG as any
  if (process.env.KREIS_E2E) settings.autoCheck = false
  nativeTheme.themeSource = settings.theme
}
// строки главного процесса (трей, уведомления, системные окна)
const M = (ru: string, en: string) => (settings.lang === 'en' ? en : ru)

// Mac: своё меню по-русски. «Отменить» шлём в окно: на доске это отмена действия Крайса, в поле ввода — отмена набора.
function macMenu() {
  if (!isMac) return
  const sep = { type: 'separator' as const }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [{ role: 'about', label: M('О Крайсе', 'About Kreis') }, sep, { role: 'hide', label: M('Скрыть Крайс', 'Hide Kreis') }, { role: 'hideOthers', label: M('Скрыть остальные', 'Hide Others') }, { role: 'unhide', label: M('Показать все', 'Show All') }, sep, { role: 'quit', label: M('Выйти из Крайса', 'Quit Kreis') }] },
    { label: M('Правка', 'Edit'), submenu: [{ label: M('Отменить', 'Undo'), accelerator: 'CmdOrCtrl+Z', click: () => send('kreis:undo', null) }, { role: 'redo', label: M('Повторить', 'Redo') }, sep, { role: 'cut', label: M('Вырезать', 'Cut') }, { role: 'copy', label: M('Скопировать', 'Copy') }, { role: 'paste', label: M('Вставить', 'Paste') }, { role: 'selectAll', label: M('Выбрать всё', 'Select All') }] },
    { label: M('Окно', 'Window'), submenu: [{ role: 'minimize', label: M('Свернуть', 'Minimize') }, { role: 'zoom', label: M('Изменить масштаб', 'Zoom') }, sep, { role: 'togglefullscreen', label: M('На весь экран', 'Enter Full Screen') }, sep, { role: 'front', label: M('Все окна — на передний план', 'Bring All to Front') }] },
  ]))
}

async function boot() {
  macMenu()
  loadSettings()
  scheduleChecks()
  core = new Core({ dataDir: join(app.getPath('userData'), 'kreis'), port: profile ? 0 : undefined, appVersion: app.getVersion(), modelVersion: process.env.KREIS_MODEL ? Number(process.env.KREIS_MODEL) : undefined })
  core.on('change', changed)
  core.on('log', () => send('kreis:log'))
  core.on('joinStep', (s) => send('kreis:joinStep', s))
  core.on('joinRequest', () => {
    if (!win?.isVisible() || inTray) { const r = [...core.joinRequests.values()].at(-1); const n = new Notification({ title: M('Крайс', 'Kreis'), body: M(`${r?.name} хочет войти на доску «${r?.boardName}»`, `${r?.name} wants to join “${r?.boardName}”`), icon: icon('icon.png') }); n.on('click', showWindow); n.show() }
    win?.flashFrame(true)
  })
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1024, minHeight: 640, show: false,
    // Windows: своя шапка с кнопками справа; Mac: системные «светофоры» слева, шапка та же
    ...(isMac ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 16, y: 13 } } : { frame: false }),
    title: profile ? M(`Крайс (профиль ${profile})`, `Kreis (profile ${profile})`) : M('Крайс', 'Kreis'), icon: icon('icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f0f0f' : '#e4e4e2',
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
  })
  win.once('ready-to-show', () => win!.show())
  // окно не открывает новые окна и никуда не переходит: иначе перетащенный HTML-файл получил бы доступ к Крайсу
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, url) => { if (url !== win!.webContents.getURL()) e.preventDefault() })
  win.webContents.on('will-attach-webview', (e) => e.preventDefault())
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
// ссылки из задач — через проверку (src/main/links.ts): программы и чужие схемы не запускаем
h('openLink', (url: string) => {
  const r = classifyTarget(url, (p) => { try { return statSync(p).isDirectory() ? 'dir' : 'file' } catch { return null } }, process.platform, app.getPath('home'))
  if (r.action === 'web') shell.openExternal(r.target!); else if (r.action === 'open') shell.openPath(r.target!); else if (r.action === 'reveal') shell.showItemInFolder(r.target!); else if (r.action === 'share') shell.openExternal(r.target!)
  return { ok: r.action !== 'refuse', how: r.action === 'refuse' ? undefined : r.action, error: r.error }
})
h('saveText', async (name: string, content: string, ext = 'txt') => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })
  if (r.canceled || !r.filePath) return null; writeFileSync(r.filePath, content, 'utf8'); return r.filePath
})
h('saveBackup', async (boardId: string, exportId: string) => {
  const r: any = core.exportBoard(boardId, exportId); if (!r.ok) return r
  const base = `${r.name} — ${M('копия', 'backup')} ${new Date().toISOString().slice(0, 10)}`.replace(/[\\/:*?"<>|«»]/g, '')
  // в сквозных тестах окно «Сохранить» не открыть — пишем в папку теста
  const d = process.env.KREIS_SAVE_DIR ? { canceled: false, filePath: join(process.env.KREIS_SAVE_DIR, base + '.kreis.json') } : await dialog.showSaveDialog(win!, { defaultPath: base + '.kreis.json', filters: [{ name: M('Копия доски Крайс', 'Kreis board backup'), extensions: ['json'] }] })
  if (d.canceled || !d.filePath) return { ok: false, canceled: true }
  const csvPath = d.filePath.replace(/(\.kreis)?\.json$/i, '') + '.csv'
  writeFileSync(d.filePath, r.json, 'utf8'); writeFileSync(csvPath, r.csv, 'utf8')
  return { ok: true, path: d.filePath, csv: csvPath, tasks: r.tasks, ops: r.ops }
})
h('savePdf', async (name: string, html: string) => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
  if (r.canceled || !r.filePath) return null
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, offscreen: true, javascript: false, contextIsolation: true } })
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 } })
  w.destroy(); writeFileSync(r.filePath, pdf); return r.filePath
})
h('saveReport', async () => {
  const r = await dialog.showSaveDialog(win!, { title: M('Сохранить отчёт о связи', 'Save connection report'), defaultPath: `kreis-report-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] })
  if (r.canceled || !r.filePath) return null; writeFileSync(r.filePath, JSON.stringify(core.diagnostics(), null, 2)); return r.filePath
})
h('fixFirewall', () => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve({ ok: false, error: M('Только для Windows', 'Windows only') })
  const exe = process.execPath.replace(/'/g, "''")
  const cmd = `netsh advfirewall firewall delete rule name="Kreis"; netsh advfirewall firewall add rule name="Kreis" dir=in action=allow program="${exe}" enable=yes profile=private,domain`
  const ps = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command','${cmd.replace(/'/g, "''")}'`
  execFile('powershell.exe', ['-NoProfile', '-Command', ps], (err) => { core.note(err ? 'warn' : 'info', err ? 'правило брандмауэра не добавлено: ' + err.message : 'правило брандмауэра добавлено'); resolve(err ? { ok: false, error: M('Нужны права администратора', 'Administrator rights are required') } : { ok: true }) })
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
h('settings', () => settings)

// ---------- обновления с GitHub: проверяем сами, но скачиваем и ставим только по согласию пользователя ----------
type UpdState = { state: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'; current: string; manual?: boolean; opened?: boolean; version?: string; notes?: string; percent?: number; error?: string; onQuit?: boolean; checkedAt?: number }
let upd: UpdState = { state: 'idle', current: app.getVersion(), manual: isMac }
const setUpd = (p: Partial<UpdState>) => { upd = { ...upd, ...p }; send('kreis:update', upd) }
autoUpdater.autoDownload = false            // ничего не качаем без «Скачать»
autoUpdater.autoInstallOnAppQuit = false    // и не ставим без «Установить»
autoUpdater.on('checking-for-update', () => setUpd({ state: 'checking', error: undefined }))
autoUpdater.on('update-not-available', () => setUpd({ state: 'none', checkedAt: Date.now() }))
autoUpdater.on('update-available', (i: any) => setUpd({ state: 'available', version: i.version, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').trim() : undefined, checkedAt: Date.now() }))
autoUpdater.on('download-progress', (p: any) => setUpd({ state: 'downloading', percent: Math.round(p.percent) }))
autoUpdater.on('update-downloaded', (i: any) => setUpd({ state: 'ready', version: i.version, percent: 100 }))
autoUpdater.on('error', (e: any) => { core?.note('warn', 'обновление: ' + (e?.message || e)); setUpd({ state: upd.state === 'downloading' ? 'error' : upd.version ? upd.state : 'error', error: String(e?.message || e).split('\n')[0] }) })
async function checkUpdate() {
  if (!app.isPackaged) { setUpd({ state: 'error', error: M('Обновления работают только в установленной версии', 'Updates only work in the installed app') }); return upd }
  if (upd.state === 'downloading' || upd.state === 'ready') return upd
  if (isMac) return checkMac()
  try { await autoUpdater.checkForUpdates() } catch (e: any) { setUpd({ state: 'error', error: String(e?.message || e).split('\n')[0] }) }
  return upd
}
// Mac: без подписи Apple система не даёт приложению заменить само себя — узнаём о версии и даём скачать .dmg
const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
async function checkMac() {
  setUpd({ state: 'checking', error: undefined })
  try {
    const r = await net.fetch(FEED + '/latest-mac.yml', { cache: 'no-store' }); if (!r.ok) throw new Error('GitHub: ' + r.status)
    const v = /^version:\s*(\S+)/m.exec(await r.text())?.[1]
    if (v && newer(v, app.getVersion())) setUpd({ state: 'available', version: v, checkedAt: Date.now(), opened: false })
    else setUpd({ state: 'none', checkedAt: Date.now() })
  } catch (e: any) { setUpd({ state: 'error', error: String(e?.message || e).split('\n')[0] }) }
  return upd
}
let checkTimer: any = null
function scheduleChecks() {
  clearInterval(checkTimer); checkTimer = null
  if (!settings.autoCheck || !app.isPackaged) return
  setTimeout(() => checkUpdate(), 15_000)
  checkTimer = setInterval(() => checkUpdate(), 6 * 3600_000)
}
h('updateState', () => upd)
h('checkUpdate', () => checkUpdate())
h('downloadUpdate', async () => {
  if (isMac) { if (upd.version) { shell.openExternal(`${FEED}/Kreis-Mac-${process.arch === 'arm64' ? 'arm64' : 'x64'}.dmg`); setUpd({ state: 'available', opened: true }) } return upd }
  if (upd.state !== 'available' && upd.state !== 'error') return upd; setUpd({ state: 'downloading', percent: 0, error: undefined }); try { await autoUpdater.downloadUpdate() } catch (e: any) { setUpd({ state: 'error', error: String(e?.message || e).split('\n')[0] }) } return upd })
h('installUpdate', (when: 'now' | 'quit') => {
  if (upd.state !== 'ready') return upd
  if (when === 'quit') { autoUpdater.autoInstallOnAppQuit = true; setUpd({ onQuit: true }); return upd }
  quitting = true; setImmediate(() => autoUpdater.quitAndInstall(false, true)); return upd
})
h('setSetting', (key: keyof Settings, value: any) => {
  if (key === 'theme' && ['system', 'light', 'dark'].includes(value)) { settings.theme = value; nativeTheme.themeSource = value }
  if (key === 'lang' && ['ru', 'en'].includes(value)) { settings.lang = value; if (tray) makeTray(true) }
  if (key === 'autoCheck') { settings.autoCheck = !!value; scheduleChecks() }
  try { writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)) } catch {}
  return settings
})
h('setTheme', (t: 'system' | 'light' | 'dark') => { nativeTheme.themeSource = t; return nativeTheme.shouldUseDarkColors ? 'dark' : 'light' })
h('win', (cmd: string) => {
  if (!win) return
  if (cmd === 'min') win.minimize()
  else if (cmd === 'max') win.isMaximized() ? win.unmaximize() : win.maximize()
  else if (cmd === 'close') win.close()
  else if (cmd === 'tray') { makeTray(); inTray = true; win.hide(); new Notification({ title: M('Крайс работает в трее', 'Kreis is running in the tray'), body: M('Правки уйдут коллегам, как только они появятся в сети.', 'Changes will reach your colleagues as soon as they are online.'), icon: icon('icon.png') }).show() }
  else if (cmd === 'quit') { quitting = true; app.quit() }
  return win.isMaximized()
})

app.on('second-instance', showWindow)
app.on('activate', () => { if (win) showWindow() })  // Mac: клик по значку в доке
app.whenReady().then(boot).catch((e) => { dialog.showErrorBox(M('Крайс не запустился', 'Kreis failed to start'), String(e?.stack || e)); app.quit() })
app.on('before-quit', () => { quitting = true })
app.on('will-quit', async (e) => { if (core?.started) { e.preventDefault(); await core.stop().catch(() => {}); core.started = false; app.exit(0) } })
app.on('window-all-closed', () => { if (quitting) app.quit() })
