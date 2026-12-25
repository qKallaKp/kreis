// Ядро Крайса: зашифрованное хранилище, узел libp2p, журнал правок,
// синхронизация, вход по коду с подтверждением, исключение участников, диагностика.

import { createLibp2p, type Libp2p } from 'libp2p'
import { tcp } from '@libp2p/tcp'
import { noise } from '@chainsafe/libp2p-noise'
import { yamux } from '@chainsafe/libp2p-yamux'
import { mdns } from '@libp2p/mdns'
import { identify } from '@libp2p/identify'
import { generateKeyPair, privateKeyFromProtobuf, privateKeyToProtobuf } from '@libp2p/crypto/keys'
import { peerIdFromString } from '@libp2p/peer-id'
import { multiaddr } from '@multiformats/multiaddr'
import { lpStream } from '@libp2p/utils'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, appendFileSync, readFileSync, writeFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { networkInterfaces, hostname } from 'node:os'
import { createSocket } from 'node:dgram'
import { type Op, type OpType, type VV, type BoardState, MODEL_VERSION, deriveState, vvOf, mergeVV, covers, deliveryOf, opOrder, prefixOf } from './model.js'
import { Vault, randomCode, normCode } from './vault.js'

const SYNC = '/kreis/sync/2.0.0'
const JOIN = '/kreis/join/2.0.0'
export const DEFAULT_PORT = 47120
const enc = new TextEncoder(), dec = new TextDecoder()
const UI_OPS: OpType[] = ['board.set', 'column.add', 'column.rename', 'column.move', 'column.delete', 'label.add', 'label.set', 'label.delete', 'member.rights', 'member.remove', 'invite.decline',
  'task.create', 'task.set', 'task.comment', 'conflict.ack', 'sprint.create', 'sprint.set', 'sprint.start', 'sprint.finish', 'export.request', 'export.decide']

export interface CoreOptions { dataDir: string; port?: number; mdns?: boolean; appVersion?: string; quietMs?: number; modelVersion?: number }
export type PeerVer = { app: string; model: number; ts: number }
interface BoardRec { ops: Map<string, Op>; vv: VV; known: Record<string, VV>; addrs: Record<string, string[]>; lastSync: Record<string, number>; seenAt: number; cache?: { n: number; st: BoardState | null }; broken?: boolean }
export interface JoinRequest { id: string; board: string; boardName: string; peer: string; name: string; host: string; code: string; rights: string; ts: number }

// Адаптеры виртуальных машин (VirtualBox, VMware, Hyper-V, Parallels) видны как обычные сетевые карты,
// но коллега через них не достучится — такие адреса уводим в конец и не предлагаем как «мой адрес».
const VIRTUAL_MAC = ['0a:00:27', '08:00:27', '00:50:56', '00:0c:29', '00:05:69', '00:15:5d', '00:1c:42', '00:03:ff']
const VIRTUAL_NAME = /virtualbox|vmware|vethernet|hyper-v|docker|wsl|vbox|tap|tun|loopback|bluetooth/i
let primaryIp: string | null = null
// адрес, через который компьютер выходит в сеть по умолчанию (пакеты не отправляются — только выбор маршрута)
function probePrimary() {
  try {
    const s = createSocket('udp4'); s.on('error', () => { try { s.close() } catch {} })
    s.connect(53, '192.0.2.1', () => { try { primaryIp = s.address().address } catch {} try { s.close() } catch {} })
  } catch {}
}
probePrimary(); setInterval(probePrimary, 60_000).unref?.()
export function lanIfaces() {
  const list = Object.entries(networkInterfaces()).flatMap(([n, a]) => (a || []).filter((x) => x.family === 'IPv4' && !x.internal).map((x) => ({
    iface: n, address: x.address, netmask: x.netmask, mac: x.mac,
    virtual: VIRTUAL_MAC.some((p) => x.mac.toLowerCase().startsWith(p)) || VIRTUAL_NAME.test(n) || x.address.startsWith('169.254.'),
    primary: x.address === primaryIp,
  })))
  return list.sort((a, b) => Number(b.primary) - Number(a.primary) || Number(a.virtual) - Number(b.virtual))
}

function canon(o: any): string {
  if (o === null || typeof o !== 'object') return JSON.stringify(o)
  if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']'
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}'
}
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'))
export const codeHash = (code: string) => createHash('sha256').update('kreis-invite:' + normCode(code)).digest('hex')
const translit: Record<string, string> = { а: 'A', б: 'B', в: 'V', г: 'G', д: 'D', е: 'E', ё: 'E', ж: 'Z', з: 'Z', и: 'I', й: 'Y', к: 'K', л: 'L', м: 'M', н: 'N', о: 'O', п: 'P', р: 'R', с: 'S', т: 'T', у: 'U', ф: 'F', х: 'H', ц: 'C', ч: 'C', ш: 'S', щ: 'S', ы: 'Y', э: 'E', ю: 'U', я: 'Y' }
function namePrefix(name: string) {
  const s = [...name.toLowerCase()].map((c) => translit[c] ?? (/[a-z]/.test(c) ? c.toUpperCase() : '')).join('')
  const cons = s[0] + s.slice(1).replace(/[AEIOUY]/g, '')
  return (cons + s + 'KRS').replace(/[^A-Z]/g, '').slice(0, 3)
}

export class Core extends EventEmitter {
  opts: CoreOptions
  vault: Vault
  node!: Libp2p
  peerId = ''
  private priv: any
  boards = new Map<string, BoardRec>()
  log: { ts: number; level: string; msg: string }[] = []
  discovered = new Map<string, { addrs: string[]; ts: number }>()
  joinRequests = new Map<string, JoinRequest & { resolve: (ok: boolean) => void }>()
  private joinTries = new Map<string, number[]>()
  // какая версия Крайса у собеседника — по последней сверке (старые версии её не присылают)
  peerVer = new Map<string, PeerVer>()
  get model() { return this.opts.modelVersion ?? MODEL_VERSION }
  private ver() { return { app: this.opts.appVersion || 'dev', model: this.model } }
  private noteVer(peer: string, v: any) {
    const pv: PeerVer = { app: typeof v?.app === 'string' ? v.app.slice(0, 20) : '', model: Number.isFinite(v?.model) ? v.model : 1, ts: Date.now() }
    const old = this.peerVer.get(peer); this.peerVer.set(peer, pv)
    if (!old || old.model !== pv.model) { if (pv.model !== this.model) this.note('warn', `у ${this.label(peer)} другая версия Крайса: ${pv.app || 'старая'} (правила ${pv.model}, у нас ${this.model})`); this.emit('change') }
  }
  closedBoards: { id: string; name: string; reason: string }[] = []
  private timers: any[] = []
  private lastNote = new Map<string, number>()
  listenPort = 0
  started = false

  constructor(opts: CoreOptions) { super(); this.opts = opts; mkdirSync(join(opts.dataDir, 'boards'), { recursive: true }); this.vault = new Vault(join(opts.dataDir, 'vault.json')) }

  note(level: 'info' | 'warn' | 'error', msg: string) {
    if (level !== 'info') { const t = this.lastNote.get(msg) || 0; if (Date.now() - t < (this.opts.quietMs ?? 60000)) return; this.lastNote.set(msg, Date.now()) }
    this.log.push({ ts: Date.now(), level, msg }); if (this.log.length > 600) this.log.shift(); this.emit('log')
  }

  // ---------- вход в хранилище ----------
  status() { return { vault: !this.vault.exists() ? 'none' : this.vault.key ? 'open' : 'locked', name: this.vault.info()?.name || '', started: this.started } }
  get name() { return this.vault.info()?.name || '' }
  async setup(name: string, password: string) {
    if (this.vault.exists()) throw new Error('На этом компьютере Крайс уже настроен')
    const recovery = this.vault.create(name.trim(), password)
    await this.afterUnlock(); return recovery
  }
  async unlock(password: string) { if (!this.vault.unlock(password)) return false; await this.afterUnlock(); return true }
  async unlockRecovery(code: string) { if (!this.vault.unlockRecovery(code)) return false; await this.afterUnlock(); return true }
  changePassword(pw: string) { this.vault.setPassword(pw) }
  newRecoveryCode() { return this.vault.newRecovery() }
  setName(name: string) { this.vault.setName(name.trim()); this.emit('change') }
  // после нового приглашения: локальные данные стираются, настройка заново
  async resetLocal() {
    await this.stop().catch(() => {})
    rmSync(join(this.opts.dataDir, 'boards'), { recursive: true, force: true }); mkdirSync(join(this.opts.dataDir, 'boards'), { recursive: true })
    rmSync(join(this.opts.dataDir, 'vault.json'), { force: true }); rmSync(join(this.opts.dataDir, 'peer.key'), { force: true })
    this.boards.clear(); this.vault.lock(); this.emit('change')
  }

  private async afterUnlock() {
    if (this.started) return
    const kf = join(this.opts.dataDir, 'peer.key')
    if (existsSync(kf)) this.priv = privateKeyFromProtobuf(unb64(this.vault.openText(readFileSync(kf, 'utf8'))))
    else { this.priv = await generateKeyPair('Ed25519'); writeFileSync(kf, this.vault.sealText(b64(privateKeyToProtobuf(this.priv)))) }
    for (const f of readdirSync(join(this.opts.dataDir, 'boards'))) if (f.endsWith('.log')) this.loadBoard(f.replace('.log', ''))
    await this.startNode(this.opts.port ?? DEFAULT_PORT)
    this.timers.push(setInterval(() => this.tick().catch((e) => this.note('warn', 'tick: ' + e.message)), 10000))
    setTimeout(() => this.tick().catch(() => {}), 500)
    this.started = true; this.emit('change')
  }

  private async startNode(port: number) {
    const mk = (p: number) => createLibp2p({
      privateKey: this.priv,
      addresses: { listen: [`/ip4/0.0.0.0/tcp/${p}`] },
      transports: [tcp()], connectionEncrypters: [noise()], streamMuxers: [yamux()],
      peerDiscovery: this.opts.mdns === false ? [] : [mdns({ interval: 10000, serviceTag: 'kreis.local' })],
      services: { identify: identify() },
    })
    try { this.node = await mk(port); this.listenPort = port }
    catch (e: any) { this.note('warn', `порт ${port} занят (${e.code || e.message}), беру свободный`); this.node = await mk(0) }
    this.peerId = this.node.peerId.toString()
    const ma = this.node.getMultiaddrs().map(String)
    const m = ma[0]?.match(/\/tcp\/(\d+)/); if (m) this.listenPort = +m[1]
    this.note('info', `запущен, id …${this.peerId.slice(-8)}, слушаю: ${ma.join(', ') || 'нет адресов'}`)
    this.node.addEventListener('peer:discovery', (e: any) => {
      const id = e.detail.id.toString(); const addrs = (e.detail.multiaddrs || []).map(String).filter((a: string) => !a.includes('/127.0.0.1/'))
      const isNew = !this.discovered.has(id)
      this.discovered.set(id, { addrs: addrs.length ? addrs : this.discovered.get(id)?.addrs || [], ts: Date.now() })
      if (isNew) this.note('info', `в сети найден ${this.label(id)} (${addrs.join(', ') || 'адрес уточняется'})`)
      if (this.isMemberAnywhere(id)) this.syncPeer(id).catch(() => {})
      this.emit('change')
    })
    this.node.addEventListener('peer:connect', (e: any) => { this.note('info', `соединение с ${this.label(e.detail.toString())}`); this.emit('change') })
    this.node.addEventListener('peer:disconnect', (e: any) => { this.note('info', `отключился ${this.label(e.detail.toString())}`); this.emit('change') })
    await this.node.handle(SYNC, (stream: any, conn: any) => this.onSync(stream, conn).catch((e) => this.note('warn', 'sync in: ' + e.message)))
    await this.node.handle(JOIN, (stream: any, conn: any) => this.onJoin(stream, conn).catch((e) => this.note('warn', 'join in: ' + e.message)))
  }

  async stop() { this.timers.forEach(clearInterval); this.timers = []; for (const r of this.joinRequests.values()) r.resolve(false); if (this.started) await this.node?.stop(); this.started = false }

  // ---------- хранение (каждая строка зашифрована ключом базы) ----------
  private file(id: string) { return join(this.opts.dataDir, 'boards', id + '.log') }
  private metaFile(id: string) { return join(this.opts.dataDir, 'boards', id + '.meta') }
  private loadBoard(id: string) {
    const rec: BoardRec = { ops: new Map(), vv: {}, known: {}, addrs: {}, lastSync: {}, seenAt: 0 }
    let bad = 0
    for (const line of readFileSync(this.file(id), 'utf8').split('\n')) if (line.trim()) {
      try { const o = JSON.parse(this.vault.openText(line)); rec.ops.set(o.id, o) } catch { bad++ }
    }
    if (bad) { rec.broken = true; this.note('error', `файл доски ${id} повреждён: ${bad} строк не читаются`) }
    rec.vv = vvOf([...rec.ops.values()])
    if (existsSync(this.metaFile(id))) { try { const m = JSON.parse(this.vault.openText(readFileSync(this.metaFile(id), 'utf8'))); rec.known = m.known || {}; rec.addrs = m.addrs || {}; rec.lastSync = m.lastSync || {}; rec.seenAt = m.seenAt || 0 } catch { rec.broken = true } }
    if (!rec.ops.size) rec.broken = true
    this.boards.set(id, rec)
  }
  private saveMeta(id: string) {
    const r = this.boards.get(id); if (!r) return
    writeFileSync(this.metaFile(id) + '.tmp', this.vault.sealText(JSON.stringify({ known: r.known, addrs: r.addrs, lastSync: r.lastSync, seenAt: r.seenAt }))); renameSync(this.metaFile(id) + '.tmp', this.metaFile(id))
  }
  private newRec(id: string) { const rec: BoardRec = { ops: new Map(), vv: {}, known: {}, addrs: {}, lastSync: {}, seenAt: Date.now() }; this.boards.set(id, rec); writeFileSync(this.file(id), ''); return rec }
  dropBoard(id: string) { this.boards.delete(id); rmSync(this.file(id), { force: true }); rmSync(this.metaFile(id), { force: true }); this.emit('change') }
  // доска повреждена: забрать заново у коллег (оставляем адреса и участников из уцелевших строк)
  async refetchBoard(id: string) {
    const rec = this.boards.get(id); if (!rec) return false
    rec.broken = false; rec.known = {}
    await this.pushAll(id); return true
  }

  private async verify(op: Op): Promise<boolean> {
    try {
      const { sig, ...rest } = op; const pk = peerIdFromString(op.author).publicKey
      if (!pk || op.id !== `${op.author}:${op.seq}`) return false
      return await pk.verify(enc.encode(canon(rest)), unb64(sig))
    } catch { return false }
  }

  private async ingest(boardId: string, ops: Op[]): Promise<Op[]> {
    const rec = this.boards.get(boardId) || this.newRec(boardId)
    const fresh: Op[] = []
    for (const op of [...ops].sort(opOrder)) {
      if (op.board !== boardId || rec.ops.has(op.id)) continue
      if (!(await this.verify(op))) { this.note('warn', `отброшена правка с неверной подписью от …${op.author.slice(-8)}`); continue }
      if (rec.ops.has(op.id)) continue
      rec.ops.set(op.id, op); fresh.push(op)
      appendFileSync(this.file(boardId), this.vault.sealText(JSON.stringify(op)) + '\n')
    }
    if (fresh.length) { rec.vv = vvOf([...rec.ops.values()]); rec.known[this.peerId] = rec.vv; rec.cache = undefined; this.emit('change'); this.checkRemoved(boardId) }
    return fresh
  }

  private async makeOp(boardId: string, type: OpType, data: any, withSeen: boolean): Promise<Op> {
    const rec = this.boards.get(boardId)
    const seq = (rec?.vv[this.peerId] || 0) + 1
    let last = 0; if (rec) for (const o of rec.ops.values()) if (o.author === this.peerId && o.ts > last) last = o.ts
    const body: any = { id: `${this.peerId}:${seq}`, board: boardId, author: this.peerId, seq, ts: Math.max(Date.now(), last + 1), type, data }
    if (withSeen && rec) body.seen = { ...rec.vv }
    return { ...body, sig: b64(await this.priv.sign(enc.encode(canon(body)))) }
  }

  async commit(boardId: string, type: OpType, data: any) {
    const op = await this.makeOp(boardId, type, data, type === 'task.set' || type === 'conflict.ack')
    await this.ingest(boardId, [op])
    this.pushAll(boardId).catch(() => {})
    return op
  }
  // правка из интерфейса — только разрешённые типы
  async act(boardId: string, type: OpType, data: any) {
    if (!UI_OPS.includes(type)) throw new Error('недопустимое действие')
    const st = this.state(boardId); if (!st?.members[this.peerId] || st.members[this.peerId].removed) throw new Error('нет доступа к доске')
    data = { ...(data || {}) }
    if (type === 'task.create' && !data.id) data.id = randomUUID()
    if (type === 'task.create') data.num = st.maxNum + 1
    if ((type === 'label.add' || type === 'sprint.create' || type === 'export.request') && !data.id) data.id = randomUUID()
    await this.commit(boardId, type, data)
    if (type === 'member.remove') this.kick(boardId, data.peer).catch(() => {})
    return data.id
  }
  async actMany(boardId: string, list: { type: OpType; data: any }[]) { const ids = []; for (const a of list) ids.push(await this.act(boardId, a.type, a.data)); return ids }

  // ---------- состояние для интерфейса ----------
  state(boardId: string): BoardState | null {
    const r = this.boards.get(boardId); if (!r) return null
    if (r.cache && r.cache.n === r.ops.size) return r.cache.st
    const st = deriveState([...r.ops.values()]); r.cache = { n: r.ops.size, st }; return st
  }
  isMemberAnywhere(peer: string) { for (const id of this.boards.keys()) { const m = this.state(id)?.members[peer]; if (m && !m.removed) return true } return false }
  label(peer: string) { for (const id of this.boards.keys()) { const m = this.state(id)?.members[peer]; if (m) return m.name } return 'компьютер …' + peer.slice(-6) }
  online(peer: string) { try { return this.node?.getConnections(peerIdFromString(peer)).length > 0 } catch { return false } }

  snapshot() {
    const boards = [...this.boards.keys()].map((id) => {
      const rec = this.boards.get(id)!; const st = this.state(id)
      if (!st) return rec.broken ? { id, broken: true, name: 'Доска', tasks: [], members: [], columns: [], labels: [], sprints: [] } : null
      const all = [...rec.ops.values()]
      const others = Object.values(st.members).filter((m) => !m.removed && m.peer !== this.peerId)
      const members = Object.values(st.members).map((m) => ({ ...m, me: m.peer === this.peerId, online: m.peer === this.peerId || this.online(m.peer), lastSync: rec.lastSync[m.peer] || null, ver: m.peer === this.peerId ? { ...this.ver(), ts: Date.now() } : this.peerVer.get(m.peer) || null,
        missing: m.peer === this.peerId ? 0 : all.filter((o) => !covers(rec.known[m.peer], o)).length }))
      const tasks = Object.values(st.tasks).map((t) => ({ ...t, delivery: deliveryOf(t, st, rec.ops, this.peerId, rec.known) }))
      const mine = all.filter((o) => o.author === this.peerId)
      const pending = mine.filter((o) => others.some((m) => !covers(rec.known[m.peer], o)))
      const nowhere = others.length ? mine.filter((o) => others.every((m) => !covers(rec.known[m.peer], o))) : []
      return {
        id, name: st.name, prefix: st.prefix, columns: st.columns, labels: Object.values(st.labels), members, tasks, sprints: st.sprintList,
        params: { sprints: st.sprints, unit: st.unit, rate: st.rate, sprintDays: st.sprintDays, successPct: st.successPct, unitChanges: st.unitChanges },
        exports: st.exports, myRights: st.members[this.peerId]?.rights || null, removed: !!st.members[this.peerId]?.removed, broken: !!rec.broken,
        pendingMine: pending.length, pendingOps: pending.map((o) => ({ id: o.id, type: o.type, data: o.data, ts: o.ts })), nowhere: nowhere.length, seenAt: rec.seenAt, opsCount: rec.ops.size,
      }
    }).filter(Boolean)
    return { me: { peer: this.peerId, name: this.name, host: hostname(), port: this.listenPort }, boards, joinRequests: [...this.joinRequests.values()].map(({ resolve, ...r }) => r), closed: this.closedBoards }
  }

  // Резервная копия: вся подписанная история доски (из неё доску можно собрать заново) + таблица задач для Excel.
  // Как и отчёт: с полными правами сразу (запрос сам себя одобряет и пишется в журнал), с обычными — после одобрения.
  exportBoard(boardId: string, exportId: string) {
    const rec = this.boards.get(boardId); const st = this.state(boardId); if (!rec || !st) return { ok: false, error: 'нет такой доски' }
    const e = st.exports.find((x) => x.id === exportId)
    if (!e || e.by !== this.peerId || e.state !== 'ok' || !e.scope?.backup) return { ok: false, error: 'выгрузка не одобрена' }
    const ops = [...rec.ops.values()].sort(opOrder).map(({ seen, ...o }: any) => o)
    const backup = { format: 'kreis-board-backup', formatVersion: 1, model: this.model, app: this.opts.appVersion || 'dev', exportedAt: new Date().toISOString(),
      exportedBy: st.members[this.peerId]?.name || this.name, board: { id: st.id, name: st.name, prefix: st.prefix }, members: Object.fromEntries(Object.values(st.members).map((m) => [m.peer, { name: m.name, pub: (m as any).pub }])), ops }
    const col = (id: string) => st.columns.find((c) => c.id === id)?.name || ''
    const who = (p: string | null) => (p && st.members[p]?.name) || ''
    const sprint = (id: string | null) => { const x = id && st.sprintList.find((s) => s.id === id); return x ? String(x.num) : '' }
    const day = (t: number | null) => (t ? new Date(t).toISOString().slice(0, 10) : '')
    const est = (e: any) => (e ? `${e.value ?? ''} ${e.unit ?? ''}`.trim() : '')
    const q = (v: any) => { const x = String(v ?? ''); return /[";\n\r]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x }
    const where = (t: any) => t.where === 'board' ? col(t.column) : t.where === 'backlog' ? 'Бэклог' : t.where === 'done' ? 'Готово' : t.where === 'archive' ? 'Архив' : t.where
    const head = ['Номер', 'Название', 'Где', 'Исполнитель', 'Оценка', 'Спринт', 'Метки', 'Срок', 'Создана', 'Готова', 'Автор', 'Описание']
    const rows = Object.values(st.tasks).sort((a, b) => a.ts - b.ts).map((t) => [t.num, t.title, where(t), who(t.assignee), est(t.estimate), sprint(t.sprint),
      t.labels.map((l) => st.labels[l]?.name || l).join(', '), t.due || '', day(t.ts), day(t.doneTs), who(t.author), t.description])
    const csv = '\ufeff' + [head, ...rows].map((r) => r.map(q).join(';')).join('\r\n')
    return { ok: true, name: st.name, json: JSON.stringify(backup, null, 1), csv, tasks: rows.length, ops: ops.length }
  }

  journal(boardId: string, since = 0) {
    const r = this.boards.get(boardId); if (!r) return []
    return [...r.ops.values()].filter((o) => o.ts >= since).sort(opOrder).map(({ sig, seen, ...o }) => o)
  }
  markSeen(boardId: string) { const r = this.boards.get(boardId); if (r) { r.seenAt = Date.now(); this.saveMeta(boardId) } }

  diagnostics() {
    const ifaces = lanIfaces()
    return {
      app: this.opts.appVersion || 'dev', host: hostname(), platform: process.platform, peerId: this.peerId, port: this.listenPort,
      listen: this.node?.getMultiaddrs().map(String) || [], interfaces: ifaces,
      discovered: [...this.discovered.entries()].map(([id, d]) => ({ id, name: this.label(id), addrs: d.addrs, seen: d.ts, connected: this.online(id) })),
      connections: this.node?.getConnections().map((c: any) => ({ peer: c.remotePeer.toString(), name: this.label(c.remotePeer.toString()), addr: c.remoteAddr.toString(), direction: c.direction })) || [],
      boards: [...this.boards.entries()].map(([id, r]) => ({ id, name: this.state(id)?.name, ops: r.ops.size, known: r.known, addrs: r.addrs, broken: !!r.broken, file: this.file(id) })),
      dataDir: this.opts.dataDir, log: this.log.slice(-300),
    }
  }

  // ---------- создание доски ----------
  async createBoard(p: { name: string; columns: string[]; sprints: boolean; unit: 'sp' | 'h'; sprintStart?: string; sprintEnd?: string }) {
    const id = randomUUID(); this.newRec(id)
    await this.commit(id, 'board.create', {
      name: p.name.trim(), prefix: prefixOf(p.name), ownerName: this.name, sprints: !!p.sprints, unit: p.unit, rate: 3, sprintDays: 14, successPct: 90,
      columns: p.columns.filter((c) => c.trim()).map((title, i) => ({ id: 'c' + i, title: title.trim() })), sprintStart: p.sprintStart, sprintEnd: p.sprintEnd,
    })
    return id
  }

  myAddrs(): string[] {
    return lanIfaces().map((x) => `/ip4/${x.address}/tcp/${this.listenPort}/p2p/${this.peerId}`)
  }
  myAddress() { const all = lanIfaces(), real = all.filter((x) => !x.virtual); return { addresses: (real.length ? real : all).map((x) => x.address), port: this.listenPort } }

  // ---------- приглашение: короткий код + подтверждение ----------
  async createInvite(boardId: string, rights: 'full' | 'normal') {
    const code = randomCode(2, namePrefix(this.name))
    await this.commit(boardId, 'invite.create', { hash: codeHash(code), exp: Date.now() + 24 * 3600_000, rights })
    return code
  }

  // вход: перебираем найденные в сети компьютеры (и адрес, если ввели вручную)
  async join(code: string, manual?: string, onStep?: (s: any) => void): Promise<any> {
    const step = (s: any) => { onStep?.(s); this.emit('joinStep', s) }
    const hash = codeHash(code)
    const targets: { addr: any; label: string }[] = []
    if (manual) {
      const m = manual.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d+))?$/); if (!m) return { ok: false, reason: 'badAddress' }
      targets.push({ addr: multiaddr(`/ip4/${m[1]}/tcp/${m[2] || DEFAULT_PORT}`), label: `${m[1]}:${m[2] || DEFAULT_PORT}` })
    }
    step({ stage: 'search' })
    if (!manual) { const t0 = Date.now(); while (Date.now() - t0 < 8000 && this.discovered.size === 0) await new Promise((r) => setTimeout(r, 300)) }
    for (const [id, d] of this.discovered) for (const a of d.addrs) targets.push({ addr: multiaddr(a.includes('/p2p/') ? a : a + '/p2p/' + id), label: this.label(id) })
    if (!targets.length) { step({ stage: 'failed', reason: 'notFound', tried: [] }); return { ok: false, reason: 'notFound', tried: [] } }
    const tried: any[] = []
    for (const t of targets) {
      try {
        step({ stage: 'found', who: t.label })
        const stream = await this.node.dialProtocol(t.addr, JOIN, { signal: AbortSignal.timeout(5000) })
        step({ stage: 'connected', who: t.label })
        const lp = lpStream(stream, { maxDataLength: 64 * 1024 * 1024 })
        // шаг 1: только отпечаток кода — сам код получит лишь тот, у кого такое приглашение действительно есть
        await lp.write(enc.encode(JSON.stringify({ hash, name: this.name, host: hostname(), addrs: this.myAddrs(), ver: this.ver() })))
        let res = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(15000) })).subarray()))
        if (res.needCode) { await lp.write(enc.encode(JSON.stringify({ code: normCode(code) }))); res = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(15000) })).subarray())) }
        if (res.pending) { step({ stage: 'waiting', who: res.who, board: res.boardName }); res = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(15 * 60_000) })).subarray())) }
        await stream.close().catch(() => {})
        if (!res.ok) {
          tried.push({ addr: t.label, result: res.reason })
          if (res.reason === 'declined') { step({ stage: 'declined', who: res.who }); return { ok: false, reason: 'declined', who: res.who } }
          if (res.reason === 'expired' || res.reason === 'used') { step({ stage: 'failed', reason: 'badCode' }); return { ok: false, reason: 'badCode' } }
          if (res.reason === 'oldVersion') { step({ stage: 'failed', reason: 'oldVersion', need: res.need }); return { ok: false, reason: 'oldVersion', need: res.need } }
          if (res.reason === 'slow' || res.reason === 'busy') { step({ stage: 'failed', reason: 'slow' }); return { ok: false, reason: 'slow' } }
          continue
        }
        await this.ingest(res.board, res.ops)
        const rec = this.boards.get(res.board)!
        for (const [p, v] of Object.entries(res.known || {})) rec.known[p] = mergeVV(rec.known[p] || {}, v as VV)
        rec.known[this.peerId] = rec.vv; rec.seenAt = Date.now()
        this.mergeAddrs(res.board, res.addrs); this.saveMeta(res.board)
        if (typeof res.peer === 'string') this.noteVer(res.peer, res.ver)
        this.note('info', `вошёл на доску «${res.boardName}» через ${t.label}`)
        step({ stage: 'done', board: res.board })
        this.tick().catch(() => {})
        return { ok: true, board: res.board }
      } catch (e: any) { tried.push({ addr: t.label, result: this.explain(e) }); this.note('warn', `вход через ${t.label}: ${this.explain(e)}`) }
    }
    const reason = tried.length && tried.every((x) => x.result === 'nocode') ? 'badCode' : 'blocked'
    step({ stage: 'failed', reason, tried })
    return { ok: false, reason, tried }
  }

  decideJoin(reqId: string, ok: boolean) { const r = this.joinRequests.get(reqId); if (r) r.resolve(ok) }

  explain(e: any): string {
    const m = String(e?.message || e)
    if (/ECONNREFUSED/.test(m)) return 'порт закрыт или Крайс не запущен'
    if (/abort|timeout|ETIMEDOUT/i.test(m)) return 'нет ответа за 5 секунд'
    if (/EHOSTUNREACH|ENETUNREACH/.test(m)) return 'адрес недоступен из этой сети'
    return m.slice(0, 120)
  }

  private addrBook(boardId: string) { const r = this.boards.get(boardId)!; return { ...r.addrs, [this.peerId]: this.myAddrs() } }
  private mergeAddrs(boardId: string, book: Record<string, string[]> = {}) {
    for (const [p, list] of Object.entries(book || {})) if (p !== this.peerId && Array.isArray(list)) for (const a of list.slice(0, 6).reverse()) this.rememberAddr(boardId, p, String(a))
  }
  private rememberAddr(boardId: string, peer: string, addr: string) {
    if (!peer) return; const rec = this.boards.get(boardId); if (!rec) return
    const list = rec.addrs[peer] || []; if (!list.includes(addr)) list.unshift(addr); rec.addrs[peer] = list.slice(0, 6)
  }

  private async onJoin(stream: any, conn: any) {
    const lp = lpStream(stream, { maxDataLength: 64 * 1024 * 1024 })
    const req = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(10000) })).subarray()))
    const remote = conn.remotePeer.toString()
    const send = (o: any) => lp.write(enc.encode(JSON.stringify(o)))
    const end = async (o: any) => { await send(o); await stream.close().catch(() => {}) }
    // не больше 5 попыток в минуту и одного ожидающего запроса с компьютера, не больше 3 запросов всего
    const now = Date.now(), tries = (this.joinTries.get(remote) || []).filter((x) => now - x < 60_000); tries.push(now); this.joinTries.set(remote, tries)
    if (tries.length > 5) return end({ ok: false, reason: 'slow' })
    const waiting = [...this.joinRequests.values()]
    if (waiting.some((r) => r.peer === remote) || waiting.length >= 3) return end({ ok: false, reason: 'busy' })
    // старая версия прочитала бы доску по старым правилам и молча разошлась с остальными — сначала обновиться
    const jm = Number.isFinite(req.ver?.model) ? req.ver.model : 1
    if (jm < this.model) return end({ ok: false, reason: 'oldVersion', need: this.opts.appVersion || '' })
    let boardId = '', inv: any = null
    for (const id of this.boards.keys()) { const st = this.state(id); const i = st?.invites.find((x) => x.hash === req.hash); if (i && st?.members[this.peerId] && !st.members[this.peerId].removed) { boardId = id; inv = i; break } }
    if (!inv) return end({ ok: false, reason: 'nocode' })
    const st = this.state(boardId)!
    const already = st.members[remote] && !st.members[remote].removed
    if (!already) {
      if (inv.used || inv.declined) return end({ ok: false, reason: 'used' })
      if (inv.exp < Date.now()) return end({ ok: false, reason: 'expired' })
      if (st.members[this.peerId].rights !== 'full' && inv.by !== this.peerId) return end({ ok: false, reason: 'nocode' })
      // шаг 2: просим сам код и сверяем с отпечатком
      await send({ needCode: true })
      const r2 = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(10000) })).subarray()))
      if (typeof r2.code !== 'string' || codeHash(r2.code) !== inv.hash) return end({ ok: false, reason: 'nocode' })
      req.code = r2.code
      const id = randomUUID()
      await send({ pending: true, who: this.name, boardName: st.name })
      const ok = await new Promise<boolean>((resolve) => {
        const t = setTimeout(() => resolve(false), 15 * 60_000)
        this.joinRequests.set(id, { id, board: boardId, boardName: st.name, peer: remote, name: String(req.name || 'Без имени').slice(0, 40), host: String(req.host || ''), code: String(req.code || '').slice(0, 7), rights: inv.rights, ts: Date.now(), resolve: (v) => { clearTimeout(t); resolve(v) } })
        this.emit('joinRequest', id); this.emit('change')
      })
      this.joinRequests.delete(id); this.emit('change')
      if (!ok) { await this.commit(boardId, 'invite.decline', { hash: inv.hash }); return end({ ok: false, reason: 'declined', who: this.name }) }
      await this.commit(boardId, 'member.add', { peer: remote, name: String(req.name || 'Без имени').slice(0, 40), invite: inv.hash })
      this.note('info', `${req.name} вошёл на доску «${st.name}»`)
    }
    const rec = this.boards.get(boardId)!
    this.mergeAddrs(boardId, { [remote]: req.addrs || [] })
    rec.lastSync[remote] = Date.now(); rec.known[remote] = mergeVV(rec.known[remote] || {}, rec.vv); this.saveMeta(boardId)
    this.peerVer.set(remote, { app: typeof req.ver?.app === 'string' ? req.ver.app.slice(0, 20) : '', model: jm, ts: Date.now() })
    await end({ ok: true, board: boardId, boardName: st.name, ops: [...rec.ops.values()], known: rec.known, addrs: this.addrBook(boardId), peer: this.peerId, ver: this.ver() })
  }

  // ---------- синхронизация ----------
  private async onSync(stream: any, conn: any) {
    const lp = lpStream(stream, { maxDataLength: 64 * 1024 * 1024 })
    const msg = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(15000) })).subarray()))
    const remote = conn.remotePeer.toString()
    const rec0 = this.boards.get(msg.board)
    const end = async (o: any) => { await lp.write(enc.encode(JSON.stringify({ ...o, ver: this.ver() }))); await stream.close().catch(() => {}) }
    if (!rec0) return end({ ok: false, error: 'нет такой доски' })
    // права собеседника решаем только по правкам с верной подписью: иначе чужой подделал бы «меня добавили» и получил доску
    const incoming: Op[] = []
    for (const o of (Array.isArray(msg.ops) ? msg.ops : []) as Op[]) if (o && o.board === msg.board && !rec0.ops.has(o.id) && (await this.verify(o))) incoming.push(o)
    const st = deriveState([...rec0.ops.values(), ...incoming])
    if (!st || !st.members[this.peerId]) {
      if (rec0.broken && !st) { await this.ingest(msg.board, incoming); return end({ ok: true, vv: rec0.vv, known: {}, ops: [], addrs: {} }) }
      return end({ ok: false, error: 'нет такой доски' })
    }
    if (!st.members[remote]) return end({ ok: false, error: 'не участник' })
    if (st.members[remote].removed) { await this.ingest(msg.board, incoming.filter((o: Op) => o.type === 'member.remove')); const rm = [...rec0.ops.values()].filter((o) => o.type === 'board.create' || o.type === 'member.add' || o.type === 'member.remove'); return end({ ok: false, removed: true, ops: rm }) }
    this.noteVer(remote, msg.ver)
    const fresh = await this.ingest(msg.board, incoming)
    const rec = this.boards.get(msg.board)!
    this.absorbKnown(msg.board, remote, msg.vv, msg.known)
    const missing = [...rec.ops.values()].filter((o) => !covers(msg.vv, o))
    rec.known[remote] = mergeVV(rec.known[remote] || {}, vvOf(missing))
    await end({ ok: true, vv: rec.vv, known: rec.known, ops: missing, addrs: this.addrBook(msg.board) })
    this.mergeAddrs(msg.board, msg.addrs)
    rec.lastSync[remote] = Date.now(); this.saveMeta(msg.board); this.emit('change')
    if (fresh.length) this.pushAll(msg.board, remote).catch(() => {})
  }

  private absorbKnown(boardId: string, from: string, vv: VV, known: Record<string, VV>) {
    const rec = this.boards.get(boardId)!
    rec.known[from] = mergeVV(rec.known[from] || {}, vv || {})
    for (const [p, v] of Object.entries(known || {})) if (p !== this.peerId) rec.known[p] = mergeVV(rec.known[p] || {}, v)
    rec.known[this.peerId] = rec.vv
  }

  private dialTargets(boardId: string, peer: string) {
    const rec = this.boards.get(boardId)!
    const list = [...(this.discovered.get(peer)?.addrs || []), ...(rec.addrs[peer] || [])]
    return [...new Set(list.map((a) => (a.includes('/p2p/') ? a : a + '/p2p/' + peer)))].map((a) => multiaddr(a))
  }
  private async openSync(boardId: string, peer: string) {
    if (this.online(peer)) return this.node.dialProtocol(peerIdFromString(peer), SYNC, { signal: AbortSignal.timeout(6000) })
    const targets = this.dialTargets(boardId, peer); if (!targets.length) throw new Error('адрес неизвестен')
    const pid = peerIdFromString(peer)
    await this.node.peerStore.merge(pid, { multiaddrs: targets.map((t) => t.decapsulateCode(421)) }).catch(() => {})
    try { return await this.node.dialProtocol(pid, SYNC, { signal: AbortSignal.timeout(8000), force: true } as any) }
    catch { await new Promise((r) => setTimeout(r, 800)); return this.node.dialProtocol(pid, SYNC, { signal: AbortSignal.timeout(8000), force: true } as any) }
  }

  async syncPeer(peer: string, only?: string) {
    for (const boardId of this.boards.keys()) {
      if (only && only !== boardId) continue
      const st = this.state(boardId); const m = st?.members[peer]
      if (!m || m.removed || peer === this.peerId || st!.members[this.peerId]?.removed) continue
      const rec = this.boards.get(boardId)!
      try {
        if (!this.online(peer) && !this.dialTargets(boardId, peer).length) continue
        const stream = await this.openSync(boardId, peer)
        const lp = lpStream(stream, { maxDataLength: 64 * 1024 * 1024 })
        const theirs = rec.known[peer] || {}
        const ops = [...rec.ops.values()].filter((o) => !covers(theirs, o))
        await lp.write(enc.encode(JSON.stringify({ board: boardId, vv: rec.vv, known: rec.known, ops, addrs: this.addrBook(boardId), ver: this.ver() })))
        const res = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(20000) })).subarray()))
        await stream.close().catch(() => {})
        if (res.ok) this.noteVer(peer, res.ver)
        if (!res.ok) {
          if (res.removed) { await this.ingest(boardId, res.ops || []); continue }
          this.note('warn', `${this.label(peer)} отказал в синхронизации: ${res.error}`); continue
        }
        rec.known[peer] = mergeVV(theirs, vvOf(ops))
        const fresh = await this.ingest(boardId, res.ops || [])
        this.absorbKnown(boardId, peer, res.vv, res.known); this.mergeAddrs(boardId, res.addrs)
        rec.lastSync[peer] = Date.now(); this.saveMeta(boardId); this.emit('change')
        if (fresh.length) this.pushAll(boardId, peer).catch(() => {})
      } catch (e: any) { this.note('warn', `синхронизация с ${this.label(peer)} не прошла: ${this.explain(e)}`) }
    }
  }

  // меня исключили: доска закрывается, данные с этого компьютера удаляются
  private checkRemoved(boardId: string) {
    const st = this.state(boardId); if (!st || !this.peerId) return
    if (st.members[this.peerId]?.removed && !this.closedBoards.some((c) => c.id === boardId)) {
      const by = Object.values(st.members).find((m) => m.rights === 'full' && !m.removed)?.name || ''
      this.closedBoards.push({ id: boardId, name: st.name, reason: by }); this.note('info', `вас исключили из доски «${st.name}»`)
      setTimeout(() => this.dropBoard(boardId), 50)
    }
  }
  private async kick(boardId: string, peer: string) {
    if (!this.online(peer) && !this.dialTargets(boardId, peer).length) return
    const rec = this.boards.get(boardId)!; const stream = await this.openSync(boardId, peer); const lp = lpStream(stream, { maxDataLength: 64 * 1024 * 1024 })
    await lp.write(enc.encode(JSON.stringify({ board: boardId, vv: rec.vv, known: {}, ops: [...rec.ops.values()].filter((o) => o.type === 'member.remove' && o.data.peer === peer), addrs: {} })))
    await lp.read({ signal: AbortSignal.timeout(5000) }).catch(() => {}); await stream.close().catch(() => {})
  }

  async pushAll(boardId: string, except?: string) {
    const st = this.state(boardId); const rec = this.boards.get(boardId); if (!st || !rec || st.members[this.peerId]?.removed) return
    await Promise.all(Object.values(st.members).filter((m) => !m.removed && m.peer !== this.peerId && m.peer !== except && (this.online(m.peer) || this.discovered.has(m.peer) || rec.addrs[m.peer])).map((m) => this.syncPeer(m.peer, boardId)))
  }
  async connectManual(boardId: string, address: string) {
    const m = address.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d+))?$/); if (!m) throw new Error('Адрес выглядит так: 192.168.1.24:47120')
    const conn = await this.node.dial(multiaddr(`/ip4/${m[1]}/tcp/${m[2] || DEFAULT_PORT}`), { signal: AbortSignal.timeout(6000) })
    const peer = conn.remotePeer.toString(); this.rememberAddr(boardId, peer, `/ip4/${m[1]}/tcp/${m[2] || DEFAULT_PORT}/p2p/${peer}`)
    await this.syncPeer(peer, boardId); return this.label(peer)
  }
  private async tick() { for (const id of this.boards.keys()) await this.pushAll(id) }
}
