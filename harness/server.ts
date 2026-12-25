// Стенд для проверки интерфейса без Electron: настоящее ядро + HTTP-мост для window.kreis
import http from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { Core } from '../src/core/core.js'
const ui = '/home/claude/kreis/dist/ui'
const cores: Record<string, Core> = {}
const clients: Record<string, http.ServerResponse[]> = {}
function core(id: string) {
  if (!cores[id]) {
    const c = new Core({ dataDir: `${process.env.HDATA || '/tmp/kreis-harness'}/${id}`, port: 47300 + Object.keys(cores).length, mdns: false, quietMs: 0, appVersion: '0.2.21' })
    let t: any = null
    c.on('change', () => { if (t) return; t = setTimeout(() => { t = null; push(id, 'state', c.snapshot()) }, 100) })
    c.on('log', () => push(id, 'log', null)); c.on('joinStep', (s) => push(id, 'joinStep', s))
    cores[id] = c
  }
  return cores[id]
}
function push(id: string, ch: string, data: any) { for (const r of clients[id] || []) r.write(`data: ${JSON.stringify({ ch, data })}\n\n`) }
const hset: any = { theme: "system", lang: process.env.LANG_UI || "ru" }
const api: Record<string, (c: Core, ...a: any[]) => any> = {
  status: (c) => c.status(), setup: (c, n, p) => c.setup(n, p), unlock: (c, p) => c.unlock(p), unlockRecovery: (c, x) => c.unlockRecovery(x), changePassword: (c, p) => c.changePassword(p), newRecoveryCode: (c) => c.newRecoveryCode(), resetLocal: (c) => c.resetLocal(), setName: (c, n) => c.setName(n),
  snapshot: (c) => c.snapshot(), journal: (c, b, s) => c.journal(b, s), markSeen: (c, b) => c.markSeen(b), act: (c, b, t, d) => c.act(b, t, d), actMany: (c, b, l) => c.actMany(b, l), createBoard: (c, p) => c.createBoard(p), createInvite: (c, b, r) => c.createInvite(b, r),
  stop: (c) => c.stop(), join: (c, code, m) => c.join(code, m), decideJoin: (c, id, ok) => c.decideJoin(id, ok), syncNow: async (c) => { for (const id of c.boards.keys()) await c.pushAll(id); return true }, diagnostics: (c) => c.diagnostics(), myAddress: (c) => c.myAddress(), connectManual: (c, b, a) => c.connectManual(b, a),
  refetchBoard: (c, b) => c.refetchBoard(b), dropBoard: (c, b) => c.dropBoard(b), dismissClosed: (c, id) => { c.closedBoards = c.closedBoards.filter((x) => x.id !== id); c.emit('change') }, copy: () => null, openLink: () => null, saveText: () => '/tmp/x.txt', savePdf: () => '/tmp/x.pdf', saveReport: () => '/tmp/r.json', fixFirewall: () => ({ ok: true }), netProfile: () => [{ name: (process.env.LANG_UI === 'en' ? 'Office' : 'Офис'), iface: 'Ethernet', category: 'Private' }], openNetworkSettings: () => null,
  theme: () => (process.env.THEME || 'light'), setTheme: () => 'light', settings: () => ({ ...hset }), setSetting: (_c, k, v) => { hset[k] = v; return { ...hset } }, updateState: () => ({ state: process.env.HUPD || 'none', current: '0.2.7', version: '0.2.9', percent: 42 }), checkUpdate: () => ({ state: 'none', current: '0.2.7' }), downloadUpdate: () => null, installUpdate: () => null, win: () => false,
}
const bridge = `(() => { const inst = new URLSearchParams(location.search).get('i') || 'a'; const call = (n) => (...a) => fetch('/api/' + inst + '/' + n, { method: 'POST', body: JSON.stringify(a) }).then(r => r.json()).then(r => { if (!r.ok) throw new Error(r.error); return r.value });
  const names = ${JSON.stringify(Object.keys(api))}; const api = Object.fromEntries(names.map(n => [n, call(n)])); const subs = {};
  const es = new EventSource('/events/' + inst); es.onmessage = (e) => { const m = JSON.parse(e.data); (subs[m.ch] || []).forEach(f => f(m.data)) };
  for (const ch of ['state','log','joinStep','closeRequest','maximized','theme']) api['on' + ch[0].toUpperCase() + ch.slice(1)] = (f) => { (subs[ch] ||= []).push(f); return () => { subs[ch] = subs[ch].filter(x => x !== f) } };
  api.platform = 'win32'; window.kreis = api })()`
http.createServer(async (req, res) => {
  const u = new URL(req.url!, 'http://x')
  if (u.pathname.startsWith('/api/')) {
    const [, , id, name] = u.pathname.split('/'); let body = ''; for await (const ch of req) body += ch
    try { const v = await api[name](core(id), ...JSON.parse(body || '[]')); res.end(JSON.stringify({ ok: true, value: v ?? null })) } catch (e: any) { res.end(JSON.stringify({ ok: false, error: e.message })) }
    return
  }
  if (u.pathname.startsWith('/events/')) { const id = u.pathname.split('/')[2]; core(id); res.writeHead(200, { 'content-type': 'text/event-stream' }); (clients[id] ||= []).push(res); return }
  if (u.pathname === '/bridge.js') { res.setHeader('content-type', 'text/javascript'); return res.end(bridge) }
  let f = join(ui, u.pathname === '/' ? 'index.html' : u.pathname)
  if (!existsSync(f)) { res.statusCode = 404; return res.end() }
  let data: any = readFileSync(f)
  if (f.endsWith('index.html')) data = data.toString().replace('<head>', '<head><script src="/bridge.js"></script>').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  res.setHeader('content-type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff' } as any)[extname(f)] || 'application/octet-stream')
  res.end(data)
}).listen(5199, () => console.log('harness on :5199'))
