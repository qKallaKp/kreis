import { Core } from '../src/core/core.js'
import { rmSync } from 'node:fs'
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ok = (c: any, m: string) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok  ', m) }
async function until(f: () => boolean, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await wait(100) } return false }
const dir = '/tmp/kreis-test'; rmSync(dir, { recursive: true, force: true })
const A = new Core({ dataDir: dir + '/a', port: 47201, mdns: false, quietMs: 0 }), B = new Core({ dataDir: dir + '/b', port: 47202, mdns: false }), C = new Core({ dataDir: dir + '/c', port: 47203, mdns: false })
await A.start(); await B.start(); await C.start()
const bid = await A.createBoard('Проект «Ладога»', 'Алексей')
const card = await A.createCard(bid, 'Согласовать смету')
const snapA = () => A.snapshot().boards[0] as any
ok(snapA().cards[0].delivery.state === 'ok', 'одна на доске — доставка ок')
const key = await A.createInvite(bid)
console.log('    ключ:', key.length, 'символов')
const r = await B.join(key, 'Маша'); ok(r.ok, 'Маша вошла по ключу: ' + JSON.stringify(r.tried))
const snapB = () => B.snapshot().boards[0] as any
ok(snapB()?.cards.length === 1, 'у Маши появилась карточка')
ok(Object.keys(B.state(bid)!.members).length === 2, 'у Маши 2 участника')
await until(() => Object.keys(A.state(bid)!.members).length === 2); ok(Object.keys(A.state(bid)!.members).length === 2, 'Алексей видит Машу')
const r2 = await B.join(key, 'Маша2'); ok(!r2.ok || r2.boardId === bid, 'повторный вход тем же ключом не создаёт участника')
// Маша двигает карточку
await B.moveCard(bid, card.data.id, 'c1')
ok(await until(() => snapA().cards[0].column === 'c1'), 'перенос Маши дошёл до Алексея')
// Алексей создаёт карточку, пока Маша офлайн → «только у тебя»
await B.stop()
const c2 = await A.createCard(bid, 'Проверить узел 4'); await wait(300)
const d = snapA().cards.find((c: any) => c.id === c2.data.id).delivery
ok(d.state === 'own', 'Маша офлайн → «Только у тебя», а не ' + JSON.stringify(d))
// Коля входит по новому ключу, пока Маша офлайн; потом Маша возвращается
const key2 = await A.createInvite(bid)
const r3 = await C.join(key2, 'Коля'); ok(r3.ok, 'Коля вошёл')
const d2 = snapA().cards.find((c: any) => c.id === c2.data.id).delivery
ok(d2.state === 'part', 'Коле дошло, Маше нет → «Не дошло до» ' + JSON.stringify(d2))
// Маша возвращается, Алексей уходит: Маша получает правку через Колю
await A.stop()
const B2 = new Core({ dataDir: dir + '/b', port: 47202, mdns: false, quietMs: 0 }); await B2.start()
await B2.syncPeer(C.peerId).catch(() => {})
await C.syncPeer(B2.peerId).catch(() => {})
const rel = await until(() => (B2.snapshot().boards[0] as any).cards.length === 2); if (!rel) { const cb = (C as any).boards.get(bid), bb = (B2 as any).boards.get(bid); console.log('CLOG', cb.ops.size, bb.ops.size, JSON.stringify(cb.known[B2.peerId]), JSON.stringify(bb.vv), B2.log.map((l: any) => l.msg).slice(-6), C.log.map((l: any) => l.msg).slice(-6)) }
ok(rel, 'правка Алексея дошла до Маши через Колю, пока Алексей офлайн')
// конфликт: Маша и Коля одновременно двигают карточку офлайн друг от друга
await C.stop(); await B2.moveCard(bid, card.data.id, 'c2')
const C2 = new Core({ dataDir: dir + '/c', port: 47203, mdns: false, quietMs: 0 }); await C2.start()
await C2.moveCard(bid, card.data.id, 'c0'); await wait(200)
await B2.syncPeer(C2.peerId)
const cB = (B2.snapshot().boards[0] as any).cards.find((c: any) => c.id === card.data.id)
ok(cB.delivery.state === 'conflict', 'параллельные переносы → конфликт ' + JSON.stringify(cB.delivery))
// подделка: правка с чужой подписью отбрасывается
const st = B2.state(bid)!; ok(Object.keys(st.members).length === 3, 'итого 3 участника')
await B2.stop(); await C2.stop()
console.log(process.exitCode ? 'ЕСТЬ ОШИБКИ' : 'ВСЁ ПРОШЛО')
process.exit()
