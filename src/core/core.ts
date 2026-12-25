// Ядро Крайса: узел libp2p, журнал правок, синхронизация, приглашения, диагностика.
// Работает без сервера: компьютеры находят друг друга в локальной сети (mDNS)
// или по адресам из ключа приглашения и обмениваются недостающими правками.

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
import { promises as fs, existsSync, mkdirSync, appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, createHash, randomUUID } from 'node:crypto'
import { networkInterfaces, hostname } from 'node:os'
import { type Op, type VV, type BoardState, deriveState, vvOf, mergeVV, covers, deliveryOf, opOrder } from './model.js'

const SYNC = '/kreis/sync/1.0.0'
const JOIN = '/kreis/join/1.0.0'
const DEFAULT_PORT = 47120
const enc = new TextEncoder(), dec = new TextDecoder()

export interface CoreOptions { dataDir: string; port?: number; mdns?: boolean; appVersion?: string; quietMs?: number }

interface BoardRec { ops: Map<string, Op>; vv: VV; known: Record<string, VV>; addrs: Record<string, string[]>; lastSync: Record<string, number> }

function canon(o: any): string {
  if (o === null || typeof o !== 'object') return JSON.stringify(o)
  if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']'
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}'
}
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'))
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export class Core extends EventEmitter {
  opts: CoreOptions
  node!: Libp2p
  peerId!: string
  name = ''
  private priv: any
  boards = new Map<string, BoardRec>()
  log: { ts: number; level: string; msg: string }[] = []
  discovered = new Map<string, { addrs: string[]; ts: number }>()
  private timers: any[] = []
  listenPort = 0

  constructor(opts: CoreOptions) { super(); this.opts = opts }

  // ---------- журнал событий для диагностики ----------
  private lastNote = new Map<string, number>()
  note(level: 'info' | 'warn' | 'error', msg: string) {
    // одинаковые предупреждения не чаще раза в минуту
    if (level !== 'info') { const t = this.lastNote.get(msg) || 0; if (Date.now() - t < (this.opts.quietMs ?? 60000)) return; this.lastNote.set(msg, Date.now()) }
    this.log.push({ ts: Date.now(), level, msg })
    if (this.log.length > 500) this.log.shift()
    this.emit('log')
  }

  // ---------- запуск ----------
  async start() {
    const d = this.opts.dataDir
    mkdirSync(join(d, 'boards'), { recursive: true })
    const idFile = join(d, 'identity.json')
    if (existsSync(idFile)) {
      const j = JSON.parse(readFileSync(idFile, 'utf8'))
      this.priv = privateKeyFromProtobuf(unb64(j.key)); this.name = j.name || ''
    } else {
      this.priv = await generateKeyPair('Ed25519')
      writeFileSync(idFile, JSON.stringify({ key: b64(privateKeyToProtobuf(this.priv)), name: '' }))
    }
    for (const f of await fs.readdir(join(d, 'boards'))) if (f.endsWith('.ndjson')) this.loadBoard(f.replace('.ndjson', ''))
    await this.startNode(this.opts.port ?? DEFAULT_PORT)
    this.timers.push(setInterval(() => this.tick().catch((e) => this.note('warn', 'tick: ' + e.message)), 10000))
    setTimeout(() => this.tick().catch(() => {}), 500)
  }

  private async startNode(port: number) {
    const mk = (p: number) => createLibp2p({
      privateKey: this.priv,
      addresses: { listen: [`/ip4/0.0.0.0/tcp/${p}`] },
      transports: [tcp()],
      connectionEncrypters: [noise()],
      streamMuxers: [yamux()],
      peerDiscovery: this.opts.mdns === false ? [] : [mdns({ interval: 10000, serviceTag: 'kreis.local' })],
      services: { identify: identify() },
    })
    try { this.node = await mk(port); this.listenPort = port }
    catch (e: any) {
      this.note('warn', `порт ${port} занят (${e.code || e.message}), беру свободный`)
      this.node = await mk(0)
    }
    this.peerId = this.node.peerId.toString()
    const ma = this.node.getMultiaddrs().map(String)
    const m = ma[0]?.match(/\/tcp\/(\d+)/); if (m) this.listenPort = +m[1]
    this.note('info', `запущен, id ${this.peerId.slice(-8)}, слушаю: ${ma.join(', ') || 'нет адресов'}`)
    this.node.addEventListener('peer:discovery', (e: any) => {
      const id = e.detail.id.toString(); const addrs = (e.detail.multiaddrs || []).map(String)
      const isNew = !this.discovered.has(id)
      this.discovered.set(id, { addrs, ts: Date.now() })
      if (isNew) this.note('info', `в сети найден ${this.label(id)} (${addrs.join(', ')})`)
      if (this.isMemberAnywhere(id)) this.syncPeer(id).catch(() => {})
      this.emit('change')
    })
    this.node.addEventListener('peer:connect', (e: any) => { this.note('info', `соединение с ${this.label(e.detail.toString())}`); this.emit('change') })
    this.node.addEventListener('peer:disconnect', (e: any) => { this.note('info', `отключился ${this.label(e.detail.toString())}`); this.emit('change') })
    await this.node.handle(SYNC, (stream: any, conn: any) => this.onSync(stream, conn).catch((e) => this.note('warn', 'sync in: ' + e.message)))
    await this.node.handle(JOIN, (stream: any, conn: any) => this.onJoin(stream, conn).catch((e) => this.note('warn', 'join in: ' + e.message)))
  }

  async stop() { this.timers.forEach(clearInterval); await this.node?.stop() }

  setName(name: string) {
    this.name = name
    const f = join(this.opts.dataDir, 'identity.json'); const j = JSON.parse(readFileSync(f, 'utf8')); j.name = name; writeFileSync(f, JSON.stringify(j))
    this.emit('change')
  }

  // ---------- хранение ----------
  private file(id: string) { return join(this.opts.dataDir, 'boards', id + '.ndjson') }
  private metaFile(id: string) { return join(this.opts.dataDir, 'boards', id + '.meta.json') }
  private loadBoard(id: string) {
    const rec: BoardRec = { ops: new Map(), vv: {}, known: {}, addrs: {}, lastSync: {} }
    for (const line of readFileSync(this.file(id), 'utf8').split('\n')) if (line.trim()) { const o = JSON.parse(line); rec.ops.set(o.id, o) }
    rec.vv = vvOf([...rec.ops.values()])
    if (existsSync(this.metaFile(id))) { const m = JSON.parse(readFileSync(this.metaFile(id), 'utf8')); rec.known = m.known || {}; rec.addrs = m.addrs || {} }
    this.boards.set(id, rec)
  }
  private saveMeta(id: string) { const r = this.boards.get(id)!; writeFileSync(this.metaFile(id), JSON.stringify({ known: r.known, addrs: r.addrs })) }

  private async verify(op: Op): Promise<boolean> {
    try {
      const { sig, ...rest } = op
      const pk = peerIdFromString(op.author).publicKey
      if (!pk || op.id !== `${op.author}:${op.seq}`) return false
      return await pk.verify(enc.encode(canon(rest)), unb64(sig))
    } catch { return false }
  }

  // принять правки: проверить подпись, сохранить, вернуть новые
  private async ingest(boardId: string, ops: Op[]): Promise<Op[]> {
    let rec = this.boards.get(boardId)
    if (!rec) { rec = { ops: new Map(), vv: {}, known: {}, addrs: {}, lastSync: {} }; this.boards.set(boardId, rec); writeFileSync(this.file(boardId), '') }
    const fresh: Op[] = []
    for (const op of ops.sort(opOrder)) {
      if (op.board !== boardId || rec.ops.has(op.id)) continue
      if (!(await this.verify(op))) { this.note('warn', `отброшена правка с неверной подписью от ${op.author.slice(-8)}`); continue }
      rec.ops.set(op.id, op); fresh.push(op)
      appendFileSync(this.file(boardId), JSON.stringify(op) + '\n')
    }
    if (fresh.length) { rec.vv = vvOf([...rec.ops.values()]); rec.known[this.peerId] = rec.vv; this.emit('change') }
    return fresh
  }

  private async makeOp(boardId: string, type: Op['type'], data: any, withSeen = false): Promise<Op> {
    const rec = this.boards.get(boardId)
    const seq = (rec?.vv[this.peerId] || 0) + 1
    const body: any = { id: `${this.peerId}:${seq}`, board: boardId, author: this.peerId, seq, ts: Date.now(), type, data }
    if (withSeen && rec) body.seen = { ...rec.vv }
    const sig = b64(await this.priv.sign(enc.encode(canon(body))))
    return { ...body, sig }
  }

  private async commit(boardId: string, type: Op['type'], data: any, withSeen = false) {
    const op = await this.makeOp(boardId, type, data, withSeen)
    await this.ingest(boardId, [op])
    this.pushAll(boardId).catch(() => {})
    return op
  }

  // ---------- состояние для интерфейса ----------
  state(boardId: string): BoardState | null { const r = this.boards.get(boardId); return r ? deriveState([...r.ops.values()]) : null }

  isMemberAnywhere(peer: string) { for (const id of this.boards.keys()) { const s = this.state(id); if (s?.members[peer]) return true } return false }

  label(peer: string) {
    for (const id of this.boards.keys()) { const m = this.state(id)?.members[peer]; if (m) return m.name }
    return 'компьютер …' + peer.slice(-6)
  }

  online(peer: string) { return this.node?.getConnections(peerIdFromString(peer)).length > 0 }

  snapshot() {
    const boards = [...this.boards.keys()].map((id) => {
      const rec = this.boards.get(id)!; const st = this.state(id); if (!st) return null
      const members = Object.values(st.members).map((m) => ({ ...m, me: m.peer === this.peerId, online: m.peer === this.peerId || this.online(m.peer), lastSync: rec.lastSync[m.peer] || null,
        missing: m.peer === this.peerId ? 0 : [...rec.ops.values()].filter((o) => !covers(rec.known[m.peer], o)).length }))
      const cards = Object.values(st.cards).map((c) => ({ ...c, delivery: deliveryOf(c, st, rec.ops, this.peerId, rec.known),
        history: c.ops.map((id) => rec.ops.get(id)).filter(Boolean).map((o: any) => ({ id: o.id, type: o.type, author: o.author, ts: o.ts, data: o.data })) }))
      const pendingMine = [...rec.ops.values()].filter((o) => o.author === this.peerId && Object.keys(st.members).some((p) => p !== this.peerId && !covers(rec.known[p], o))).length
      return { id, name: st.name, prefix: st.prefix, columns: st.columns, members, cards, pendingMine, myRights: st.members[this.peerId]?.rights || null }
    }).filter(Boolean)
    return { me: { peer: this.peerId, name: this.name }, boards }
  }

  diagnostics() {
    const ifaces = Object.entries(networkInterfaces()).flatMap(([n, a]) => (a || []).filter((x) => x.family === 'IPv4' && !x.internal).map((x) => ({ iface: n, address: x.address, netmask: x.netmask })))
    return {
      app: this.opts.appVersion || 'dev', host: hostname(), platform: process.platform, peerId: this.peerId, port: this.listenPort,
      listen: this.node?.getMultiaddrs().map(String) || [], interfaces: ifaces,
      discovered: [...this.discovered.entries()].map(([id, d]) => ({ id, name: this.label(id), addrs: d.addrs, seen: d.ts, connected: this.online(id) })),
      connections: this.node?.getConnections().map((c: any) => ({ peer: c.remotePeer.toString(), name: this.label(c.remotePeer.toString()), addr: c.remoteAddr.toString(), direction: c.direction })) || [],
      boards: [...this.boards.entries()].map(([id, r]) => ({ id, ops: r.ops.size, known: r.known, addrs: r.addrs })),
      log: this.log.slice(-200),
    }
  }

  // ---------- действия пользователя ----------
  async createBoard(name: string, ownerName: string) {
    if (ownerName && ownerName !== this.name) this.setName(ownerName)
    const id = randomUUID()
    writeFileSync(this.file(id), ''); this.boards.set(id, { ops: new Map(), vv: {}, known: {}, addrs: {}, lastSync: {} })
    await this.commit(id, 'board.create', { name, ownerName: this.name, columns: ['К работе', 'В работе', 'Готово'] })
    return id
  }
  async createCard(boardId: string, title: string, column?: string) { const st = this.state(boardId); return this.commit(boardId, 'card.create', { id: randomUUID(), title, column: column || st?.columns[0]?.id || 'c0' }) }
  async moveCard(boardId: string, cardId: string, column: string) { return this.commit(boardId, 'card.move', { id: cardId, column }, true) }
  async comment(boardId: string, cardId: string, text: string) { return this.commit(boardId, 'card.comment', { id: cardId, text }) }

  myAddrs(): string[] {
    const ifaces = Object.values(networkInterfaces()).flat().filter((x: any) => x && x.family === 'IPv4' && !x.internal) as any[]
    const own = ifaces.map((x) => `/ip4/${x.address}/tcp/${this.listenPort}/p2p/${this.peerId}`)
    return own
  }

  // ключ приглашения: доска, адреса онлайн-участников, одноразовый секрет, срок
  async createInvite(boardId: string, rights: 'full' | 'normal' = 'normal', hours = 24) {
    const st = this.state(boardId); if (!st) throw new Error('нет доски')
    const secret = randomBytes(16).toString('hex'); const exp = Date.now() + hours * 3600_000
    await this.commit(boardId, 'invite.create', { hash: sha(secret), exp, rights })
    const rec = this.boards.get(boardId)!
    const addrs = [...this.myAddrs()]
    for (const c of this.node.getConnections()) { const p = c.remotePeer.toString(); if (st.members[p]) addrs.push(c.remoteAddr.toString().replace(/\/p2p\/.*$/, '') + '/p2p/' + p) }
    for (const [p, list] of Object.entries(rec.addrs)) if (st.members[p] && p !== this.peerId) addrs.push(...list.slice(0, 2))
    const payload = { v: 1, b: boardId, n: st.name, i: this.peerId, a: [...new Set(addrs)].slice(0, 12), s: secret, e: exp }
    return 'KREIS1.' + Buffer.from(JSON.stringify(payload)).toString('base64url')
  }

  parseInvite(key: string) {
    const k = key.trim().replace(/\s+/g, '')
    if (!k.startsWith('KREIS1.')) throw new Error('Это не ключ приглашения Крайса')
    let p: any
    try { p = JSON.parse(Buffer.from(k.slice(7), 'base64url').toString('utf8')) } catch { throw new Error('Ключ повреждён — скопируйте его целиком') }
    if (!p.b || !p.s || !Array.isArray(p.a)) throw new Error('Ключ повреждён — скопируйте его целиком')
    if (p.e < Date.now()) throw new Error('Срок ключа истёк — попросите новый')
    return p as { v: number; b: string; n: string; i: string; a: string[]; s: string; e: number }
  }

  // вход по ключу: перебираем адреса из ключа и тех, кого нашли в сети
  async join(key: string, myName: string): Promise<{ ok: boolean; boardId?: string; error?: string; tried: { addr: string; result: string }[] }> {
    if (myName && myName !== this.name) this.setName(myName)
    const p = this.parseInvite(key)
    const tried: { addr: string; result: string }[] = []
    const targets = [...p.a]
    for (const [id, d] of this.discovered) for (const a of d.addrs) targets.push(a.includes('/p2p/') ? a : a + '/p2p/' + id)
    for (const addr of [...new Set(targets)]) {
      try {
        const stream = await this.node.dialProtocol(multiaddr(addr), JOIN, { signal: AbortSignal.timeout(6000) })
        const lp = lpStream(stream)
        await lp.write(enc.encode(JSON.stringify({ board: p.b, secret: p.s, name: this.name, addrs: this.myAddrs() })))
        const res = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(15000) })).subarray()))
        await stream.close().catch(() => {})
        if (!res.ok) { tried.push({ addr, result: 'отказ: ' + res.error }); if (res.final) return { ok: false, error: res.error, tried }; continue }
        await this.ingest(p.b, res.ops)
        const rec = this.boards.get(p.b)!; for (const [pp, v] of Object.entries(res.known || {})) rec.known[pp] = mergeVV(rec.known[pp] || {}, v as VV); rec.known[this.peerId] = rec.vv
        this.rememberAddr(p.b, res.from, addr); this.mergeAddrs(p.b, res.addrs); this.saveMeta(p.b)
        tried.push({ addr, result: 'ок' }); this.note('info', `вошёл на доску «${p.n}» через ${addr}`)
        this.tick().catch(() => {})
        return { ok: true, boardId: p.b, tried }
      } catch (e: any) { tried.push({ addr, result: this.explain(e) }) }
    }
    this.note('warn', 'вход по ключу не удался: ' + tried.map((t) => `${t.addr} → ${t.result}`).join('; '))
    return { ok: false, error: 'Не удалось связаться ни с одним компьютером команды', tried }
  }

  explain(e: any): string {
    const m = String(e?.message || e)
    if (/ECONNREFUSED/.test(m)) return 'порт закрыт или Крайс не запущен'
    if (/abort|timeout|ETIMEDOUT/i.test(m)) return 'нет ответа (брандмауэр или другая сеть)'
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

  // ---------- протокол входа ----------
  private async onJoin(stream: any, conn: any) {
    const lp = lpStream(stream)
    const req = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(10000) })).subarray()))
    const remote = conn.remotePeer.toString()
    const st = this.state(req.board)
    const reply = async (o: any) => { await lp.write(enc.encode(JSON.stringify(o))); await stream.close().catch(() => {}) }
    if (!st || !st.members[this.peerId]) return reply({ ok: false, error: 'на этом компьютере нет такой доски' })
    const hash = sha(req.secret)
    const inv = st.invites.find((i) => i.hash === hash)
    if (!st.members[remote]) {
      if (!inv) return reply({ ok: false, error: 'ключ не найден — возможно, приглашение ещё не дошло до этого компьютера' })
      if (st.usedInvites.has(hash)) return reply({ ok: false, error: 'ключ уже использован', final: true })
      if (inv.exp < Date.now()) return reply({ ok: false, error: 'срок ключа истёк', final: true })
      await this.commit(req.board, 'member.add', { peer: remote, name: String(req.name || 'Без имени').slice(0, 40), invite: hash })
      this.note('info', `${req.name} вошёл на доску «${st.name}» по ключу`)
    }
    const rec = this.boards.get(req.board)!
    this.mergeAddrs(req.board, { [remote]: req.addrs || [] })
    rec.lastSync[remote] = Date.now()
    rec.known[remote] = mergeVV(rec.known[remote] || {}, rec.vv) // всё, что отдаём, у новичка будет
    this.saveMeta(req.board)
    await reply({ ok: true, from: this.peerId, ops: [...rec.ops.values()], known: rec.known, addrs: this.addrBook(req.board) })
  }

  // ---------- протокол синхронизации ----------
  // сообщение: {board, vv, known, ops} → ответ {vv, known, ops}
  private async onSync(stream: any, conn: any) {
    const lp = lpStream(stream, { maxDataLength: 64 * 1024 * 1024 })
    const msg = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(15000) })).subarray()))
    const remote = conn.remotePeer.toString()
    const rec0 = this.boards.get(msg.board)
    const st = rec0 ? deriveState([...rec0.ops.values(), ...(msg.ops || []).filter((o: Op) => o.board === msg.board && !rec0.ops.has(o.id))]) : null
    if (!st || !st.members[remote] || !st.members[this.peerId]) { await lp.write(enc.encode(JSON.stringify({ ok: false, error: 'не участник' }))); await stream.close().catch(() => {}); return }
    const fresh = await this.ingest(msg.board, msg.ops || [])
    const rec = this.boards.get(msg.board)!
    this.absorbKnown(msg.board, remote, msg.vv, msg.known)
    const missing = [...rec.ops.values()].filter((o) => !covers(msg.vv, o))
    rec.known[remote] = mergeVV(rec.known[remote] || {}, vvOf(missing))
    await lp.write(enc.encode(JSON.stringify({ ok: true, vv: rec.vv, known: rec.known, ops: missing, addrs: this.addrBook(msg.board) })))
    await stream.close().catch(() => {})
    this.mergeAddrs(msg.board, msg.addrs)
    rec.lastSync[remote] = Date.now(); this.saveMeta(msg.board); this.emit('change')
    if (fresh.length) this.pushAll(msg.board, remote).catch(() => {}) // пересылаем дальше (через участника)
  }

  private absorbKnown(boardId: string, from: string, vv: VV, known: Record<string, VV>) {
    const rec = this.boards.get(boardId)!
    rec.known[from] = mergeVV(rec.known[from] || {}, vv || {})
    for (const [p, v] of Object.entries(known || {})) if (p !== this.peerId) rec.known[p] = mergeVV(rec.known[p] || {}, v)
    rec.known[this.peerId] = rec.vv
  }

  async syncPeer(peer: string, only?: string) {
    for (const boardId of this.boards.keys()) {
      if (only && only !== boardId) continue
      const st = this.state(boardId); if (!st?.members[peer] || peer === this.peerId) continue
      const rec = this.boards.get(boardId)!
      try {
        if (!this.online(peer) && !this.dialTargets(boardId, peer).length) continue
        const stream = await this.openSync(boardId, peer)
        const lp = lpStream(stream, { maxDataLength: 64 * 1024 * 1024 })
        const theirs = rec.known[peer] || {}
        const ops = [...rec.ops.values()].filter((o) => !covers(theirs, o))
        await lp.write(enc.encode(JSON.stringify({ board: boardId, vv: rec.vv, known: rec.known, ops, addrs: this.addrBook(boardId) })))
        const res = JSON.parse(dec.decode((await lp.read({ signal: AbortSignal.timeout(20000) })).subarray()))
        await stream.close().catch(() => {})
        if (!res.ok) { this.note('warn', `${this.label(peer)} отказал в синхронизации: ${res.error}`); continue }
        rec.known[peer] = mergeVV(theirs, vvOf(ops))
        const fresh = await this.ingest(boardId, res.ops || [])
        this.absorbKnown(boardId, peer, res.vv, res.known); this.mergeAddrs(boardId, res.addrs)
        rec.lastSync[peer] = Date.now(); this.saveMeta(boardId); this.emit('change')
        if (fresh.length) this.pushAll(boardId, peer).catch(() => {})
      } catch (e: any) { this.note('warn', `синхронизация с ${this.label(peer)} не прошла: ${this.explain(e)} [${e?.name}: ${String(e?.message).slice(0, 160)}${e?.errors ? ' / ' + e.errors.map((x: any) => x.message).join('; ').slice(0, 200) : ''}]`) }
    }
  }

  private dialTargets(boardId: string, peer: string) {
    const rec = this.boards.get(boardId)!
    const list = [...(this.discovered.get(peer)?.addrs || []), ...(rec.addrs[peer] || [])]
    return [...new Set(list.map((a) => (a.includes('/p2p/') ? a : a + '/p2p/' + peer)))].map((a) => multiaddr(a))
  }
  private async openSync(boardId: string, peer: string) {
    if (this.online(peer)) return this.node.dialProtocol(peerIdFromString(peer), SYNC, { signal: AbortSignal.timeout(6000) })
    const targets = this.dialTargets(boardId, peer); if (!targets.length) throw new Error('адрес неизвестен')
    // кладём все известные адреса в книгу libp2p и набираем по id: он перепробует их сам
    const pid = peerIdFromString(peer)
    await this.node.peerStore.merge(pid, { multiaddrs: targets.map((t) => t.decapsulateCode(421)) }).catch(() => {})
    // force: не присоединяться к старой зависшей попытке набора, если узел только что перезапустился
    try { return await this.node.dialProtocol(pid, SYNC, { signal: AbortSignal.timeout(8000), force: true } as any) }
    catch { await new Promise((r) => setTimeout(r, 800)); return this.node.dialProtocol(pid, SYNC, { signal: AbortSignal.timeout(8000), force: true } as any) }
  }

  async pushAll(boardId: string, except?: string) {
    const st = this.state(boardId); if (!st) return
    await Promise.all(Object.keys(st.members).filter((p) => p !== this.peerId && p !== except && (this.online(p) || this.discovered.has(p) || this.boards.get(boardId)!.addrs[p])).map((p) => this.syncPeer(p, boardId)))
  }

  // раз в 10 секунд: досинхронизироваться со всеми участниками, до кого можно достучаться
  private async tick() { for (const id of this.boards.keys()) await this.pushAll(id) }
}
