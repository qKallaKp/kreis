// Три узла на одном компьютере: вход по коду с подтверждением, доставка, ретрансляция, конфликт, исключение, шифрование.
import { Core } from '../src/core/core.js'
import { rmSync, readFileSync, readdirSync } from 'node:fs'
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ok = (c: any, m: string) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok  ', m) }
async function until(f: () => boolean, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await wait(100) } return false }
const dir = '/tmp/kreis-test'; rmSync(dir, { recursive: true, force: true })
const mk = (n: string, port: number) => new Core({ dataDir: `${dir}/${n}`, port, mdns: false, quietMs: 0 })
const A = mk('a', 47201), B = mk('b', 47202), C = mk('c', 47203)
const recA = await A.setup('Алексей', 'пароль-1'); await B.setup('Маша', 'пароль-2'); await C.setup('Коля', 'пароль-3')
ok(/^KRS(-[A-Z0-9]{4}){4}$/.test(recA), 'код восстановления ' + recA)
// впускаем автоматически
for (const X of [A, B, C]) X.on('joinRequest', (id: string) => setTimeout(() => X.decideJoin(id, true), 50))
const bid = await A.createBoard({ name: 'Проект «Ладога»', columns: ['К работе', 'В работе', 'Готово'], sprints: false, unit: 'sp' })
ok(A.state(bid)!.prefix === 'ЛД', 'префикс ЛД')
const t1 = await A.act(bid, 'task.create', { title: 'Согласовать смету' })
ok(A.state(bid)!.tasks[t1].num === 'ЛД-1', 'номер ЛД-1')
const raw = readFileSync(`${dir}/a/boards/${readdirSync(`${dir}/a/boards`).find((f) => f.endsWith('.log'))}`, 'utf8')
ok(!raw.includes('смету'), 'журнал на диске зашифрован')
const code = await A.createInvite(bid, 'normal')
ok(/^[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code), 'код приглашения ' + code)
const r = await B.join(code, `127.0.0.1:47201`)
ok(r.ok, 'Маша вошла по коду: ' + JSON.stringify(r))
ok(B.state(bid)?.tasks[t1]?.title === 'Согласовать смету', 'у Маши есть задача')
ok(await until(() => Object.keys(A.state(bid)!.members).length === 2), 'Алексей видит Машу')
const again = await C.join(code, `127.0.0.1:47201`)
ok(!again.ok && again.reason === 'badCode', 'второй раз тем же кодом нельзя: ' + again.reason)
// отказ
A.removeAllListeners('joinRequest'); A.on('joinRequest', (id: string) => setTimeout(() => A.decideJoin(id, false), 50))
const code2 = await A.createInvite(bid, 'normal')
const rj = await C.join(code2, `127.0.0.1:47201`)
ok(!rj.ok && rj.reason === 'declined', 'Алексей отклонил вход')
A.removeAllListeners('joinRequest'); A.on('joinRequest', (id: string) => setTimeout(() => A.decideJoin(id, true), 50))
await B.act(bid, 'task.set', { id: t1, field: 'column', value: 'c1' })
ok(await until(() => A.state(bid)!.tasks[t1].column === 'c1'), 'перенос Маши дошёл до Алексея')
await B.stop()
const t2 = await A.act(bid, 'task.create', { title: 'Проверить узел' })
await wait(300)
ok((A.snapshot().boards[0] as any).tasks.find((t: any) => t.id === t2).delivery.state === 'own', 'Маша офлайн → «Только у тебя»')
const code3 = await A.createInvite(bid, 'normal')
ok((await C.join(code3, `127.0.0.1:47201`)).ok, 'Коля вошёл')
const d2 = (A.snapshot().boards[0] as any).tasks.find((t: any) => t.id === t2).delivery
ok(d2.state === 'part', 'Коле дошло, Маше нет → «Не дошло до» ' + JSON.stringify(d2))
await A.stop()
const B2 = mk('b', 47202); ok(await B2.unlock('пароль-2'), 'Маша открыла базу паролем')
ok(!(await mk('b', 47299).vault.unlock('неверный')), 'неверный пароль не подходит')
await C.syncPeer(B2.peerId).catch(() => {})
ok(await until(() => !!B2.state(bid)?.tasks[t2]), 'правка Алексея дошла до Маши через Колю')
// конфликт
await C.stop(); await B2.act(bid, 'task.set', { id: t1, field: 'column', value: 'c2' })
const C2 = mk('c', 47203); await C2.unlock('пароль-3')
await C2.act(bid, 'task.set', { id: t1, field: 'column', value: 'c0' }); await wait(200)
await B2.syncPeer(C2.peerId)
const cB = B2.state(bid)!.tasks[t1]
ok(cB.conflicts.length === 1 && cB.conflicts[0].field === 'column', 'параллельные переносы → конфликт')
await B2.act(bid, 'conflict.ack', { id: t1, field: 'column' })
ok(B2.state(bid)!.tasks[t1].conflicts.length === 0, '«Оставить как есть» снимает конфликт')
// исключение: Маша не может (обычные права), Алексей исключает Колю
const A2 = mk('a', 47201); await A2.unlock('пароль-1'); await wait(300)
await A2.syncPeer(C2.peerId).catch(() => {})
await A2.act(bid, 'member.remove', { peer: C2.peerId })
ok(await until(() => C2.closedBoards.length === 1, 6000), 'у Коли доска закрылась после исключения')
ok(await until(() => !C2.boards.has(bid)), 'данные доски удалены у Коли')

// BUG-4: включили спринты на доске, где уже есть задачи, — задачи не должны пропасть
{
  const sb = await A2.createBoard({ name: 'Спринты потом', columns: ['К работе', 'В работе', 'Готово'], sprints: false, unit: 'sp' })
  const cols = (A2.snapshot().boards.find((b: any) => b.id === sb) as any).columns.map((c: any) => c.id)
  const a = await A2.act(sb, 'task.create', { title: 'начатая', column: cols[1] })
  const d = await A2.act(sb, 'task.create', { title: 'сделанная', column: cols[2] })
  await A2.act(sb, 'board.set', { key: 'sprints', value: true, sprintId: 'sp1' })
  const n = await A2.act(sb, 'task.create', { title: 'в черновик', where: 'backlog', sprint: 'sp1' })
  await A2.act(sb, 'sprint.start', { id: 'sp1' })
  const bs = A2.snapshot().boards.find((b: any) => b.id === sb) as any
  const t = (id: string) => bs.tasks.find((x: any) => x.id === id)
  ok(t(a).where === 'board' && t(a).sprint === 'sp1' && t(a).column === cols[1], 'начатая задача вошла в спринт и осталась в своей колонке')
  ok(t(d).where === 'done', 'сделанная до спринта ушла с доски в сделанные')
  ok(t(n).where === 'board' && t(n).column === cols[0], 'задача из черновика на доске в первой колонке')
  ok(bs.sprints.find((s: any) => s.id === 'sp1').plannedTasks === 2, 'в плане спринта 2 задачи')
  // BUG-5: незаконченная задача вернулась в бэклог, но в итогах спринта остаётся
  await A2.act(sb, 'task.set', { id: a, field: 'column', value: cols[2] })
  await A2.act(sb, 'sprint.finish', { id: 'sp1', carry: 'backlog' })
  const s1 = (A2.snapshot().boards.find((b: any) => b.id === sb) as any).sprints.find((s: any) => s.id === 'sp1')
  ok(s1.taskIds?.length === 2 && s1.doneTasks === 1 && s1.carried === 1, 'итоги спринта: 1 из 2, одна перенесена')
}
await A2.stop(); await B2.stop(); await C2.stop()
console.log(process.exitCode ? 'ЕСТЬ ОШИБКИ' : 'ВСЁ ПРОШЛО')
process.exit()
