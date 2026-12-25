// Модель данных Крайса: журнал подписанных правок → состояние доски.
// Каждая правка (op) подписана автором; состояние выводится повтором журнала
// в детерминированном порядке, поэтому у всех участников оно одинаковое.

export type VV = Record<string, number>

export type OpType =
  | 'board.create' | 'board.set'
  | 'column.add' | 'column.rename' | 'column.move' | 'column.delete'
  | 'label.add' | 'label.set' | 'label.delete'
  | 'member.add' | 'member.rights' | 'member.remove'
  | 'invite.create' | 'invite.decline'
  | 'task.create' | 'task.set' | 'task.comment' | 'conflict.ack'
  | 'sprint.create' | 'sprint.set' | 'sprint.start' | 'sprint.finish'
  | 'export.request' | 'export.decide'

export interface Op { id: string; board: string; author: string; seq: number; ts: number; type: OpType; data: any; seen?: VV; sig: string }

// Версия правил чтения истории доски. Повышаем, когда меняется смысл правок (как в BUG-4/5):
// разные версии у участников показывают одну и ту же доску по-разному.
export const MODEL_VERSION = 3

export type Unit = 'sp' | 'h'
export type Rights = 'full' | 'normal'
export type Where = 'board' | 'backlog' | 'archive' | 'done'
export const COLORS = ['Blue', 'Pink', 'Green', 'Amber'] as const
export const TAG_COLORS = ['Blue', 'Amber', 'Violet', 'Green', 'Teal', 'Pink', 'Orange', 'Brown'] as const
export const BLOCKED = 'blocked'
export const PRIORITIES = ['Низкий', 'Обычный', 'Высокий', 'Критичный']

export interface Member { peer: string; name: string; color: string; rights: Rights; addedBy: string; ts: number; removed?: boolean }
export interface Column { id: string; title: string }
export interface Label { id: string; name: string; color: string; builtin?: boolean }
export interface Estimate { v: number; u: Unit }
export interface Link { url: string; name: string }
export interface Comment { op: string; author: string; text: string; ts: number; mentions: string[] }
export interface Blocked { reason: string; by: string; ts: number }
export interface Conflict { field: string; a: string; b: string; ts: number } // a — проигравшая правка, b — победившая
export interface Task {
  id: string; num: string; title: string; description: string; author: string; ts: number
  where: Where; column: string; sprint: string | null; rank: number
  assignee: string | null; priority: number; due: string | null; estimate: Estimate | null
  labels: string[]; blocked: Blocked | null; links: Link[]; comments: Comment[]
  ops: string[]; conflicts: Conflict[]; movedTs: number; columnSince: number
  startedTs: number | null; doneTs: number | null; archivedTs: number | null
  field: Record<string, string> // поле → id последней правки
}
export interface Sprint { id: string; num: number; start: string; end: string; state: 'draft' | 'active' | 'done'; startedTs?: number; finishedTs?: number; planned?: number; plannedTasks?: number; done?: number; doneTasks?: number; carried?: number; taskIds?: string[] }
export interface Invite { hash: string; exp: number; rights: Rights; by: string; used?: string; declined?: boolean }
export interface ExportReq { id: string; by: string; ts: number; scope: any; state: 'pending' | 'ok' | 'no'; decidedBy?: string; decidedTs?: number }
export interface BoardState {
  id: string; name: string; prefix: string; createdBy: string; ts: number
  sprints: boolean; unit: Unit; rate: number; sprintDays: number; successPct: number
  unitChanges: { ts: number; from: Unit; to: Unit }[]
  members: Record<string, Member>; columns: Column[]; labels: Record<string, Label>
  tasks: Record<string, Task>; sprintList: Sprint[]; invites: Invite[]; exports: ExportReq[]
  maxNum: number
}

// ---------- версии (кто какие правки видел) ----------
export function vvOf(ops: Op[]): VV { const vv: VV = {}; for (const o of ops) vv[o.author] = Math.max(vv[o.author] || 0, o.seq); return vv }
export function mergeVV(a: VV = {}, b: VV = {}): VV { const r = { ...a }; for (const [k, v] of Object.entries(b)) r[k] = Math.max(r[k] || 0, v); return r }
export function covers(vv: VV | undefined, op: Op) { return !!vv && (vv[op.author] || 0) >= op.seq }
export function opOrder(a: Op, b: Op) { return a.ts - b.ts || (a.author < b.author ? -1 : a.author > b.author ? 1 : a.seq - b.seq) }

// ---------- префикс номеров ----------
const CONS = 'бвгджзйклмнпрстфхцчшщ'
export function prefixOf(name: string): string {
  const quoted = name.match(/[«"„“]([^»"”“]+)[»"”“]/)?.[1]
  const words = (quoted || name).replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(Boolean)
  if (!words.length) return 'КР'
  if (words.length === 1 || quoted) {
    const w = words[0].toLowerCase(); const c = [...w.slice(1)].find((ch) => CONS.includes(ch)) || w[1] || 'x'
    return (w[0] + c).toUpperCase()
  }
  return (words[0][0] + words[1][0]).toUpperCase()
}

export function convertEstimate(e: Estimate | null, unit: Unit, rate: number): number | null {
  if (!e) return null
  if (e.u === unit) return e.v
  return e.u === 'sp' ? e.v * rate : Math.round((e.v / rate) * 10) / 10
}

// ---------- повтор журнала ----------
export function deriveState(input: Op[]): BoardState | null {
  const ops = [...input].sort(opOrder)
  const byId = new Map(ops.map((o) => [o.id, o]))
  let st: BoardState | null = null
  const seenBy = (op: Op, other: string) => { const o = byId.get(other); return !o || o.author === op.author || covers(op.seen, o) }
  const nextColor = () => COLORS[Object.keys(st!.members).length % COLORS.length]

  for (const op of ops) {
    const d = op.data || {}
    if (op.type === 'board.create') {
      if (st) continue
      st = {
        id: op.board, name: d.name, prefix: d.prefix || prefixOf(d.name), createdBy: op.author, ts: op.ts,
        sprints: !!d.sprints, unit: d.unit || 'sp', rate: d.rate || 3, sprintDays: d.sprintDays || 14, successPct: d.successPct ?? 90, unitChanges: [],
        members: {}, columns: (d.columns || []).map((c: any) => ({ id: c.id, title: c.title })),
        labels: { [BLOCKED]: { id: BLOCKED, name: 'Заблокировано', color: 'Blocked', builtin: true } },
        tasks: {}, sprintList: [], invites: [], exports: [], maxNum: 0,
      }
      st.members[op.author] = { peer: op.author, name: d.ownerName || 'Без имени', color: COLORS[0], rights: 'full', addedBy: op.author, ts: op.ts }
      if (d.sprints) st.sprintList.push({ id: 's1', num: 1, start: d.sprintStart, end: d.sprintEnd, state: 'draft' })
      continue
    }
    if (!st) continue
    const me = st.members[op.author]
    if (!me || me.removed) {
      // единственное исключение: вход по приглашению (новичок подписывает свою правку сам не может — её пишет впускающий)
      continue
    }
    const full = me.rights === 'full'
    const task = d.id ? st.tasks[d.id] : undefined
    switch (op.type) {
      case 'board.set': {
        if (!full) break
        const k = d.key
        if (k === 'unit' && d.value !== st.unit) { st.unitChanges.push({ ts: op.ts, from: st.unit, to: d.value }); st.unit = d.value }
        else if (['name', 'sprints', 'rate', 'sprintDays', 'successPct'].includes(k)) (st as any)[k] = d.value
        if (k === 'sprints' && d.value && !st.sprintList.some((s) => s.state !== 'done')) {
          const num = (st.sprintList.at(-1)?.num || 0) + 1
          st.sprintList.push({ id: d.sprintId || 's' + num, num, start: d.sprintStart, end: d.sprintEnd, state: 'draft' })
        }
        break
      }
      case 'column.add': if (full && !st.columns.some((c) => c.id === d.id)) st.columns.splice(Math.min(d.index ?? st.columns.length - 1, st.columns.length - 1), 0, { id: d.id, title: d.title }); break
      case 'column.rename': if (full) { const c = st.columns.find((x) => x.id === d.id); if (c) c.title = d.title } break
      case 'column.move': {
        if (!full) break
        const i = st.columns.findIndex((x) => x.id === d.id); if (i < 0 || i === st.columns.length - 1) break
        const [c] = st.columns.splice(i, 1); st.columns.splice(Math.min(d.index, st.columns.length - 1), 0, c); break
      }
      case 'column.delete': {
        if (!full || st.columns.length <= 2) break
        const i = st.columns.findIndex((x) => x.id === d.id); if (i < 0 || i === st.columns.length - 1) break
        st.columns.splice(i, 1)
        const to = st.columns.find((x) => x.id === d.moveTo)?.id || st.columns[0].id
        for (const t of Object.values(st.tasks)) if (t.column === d.id) { t.column = to; t.columnSince = op.ts }
        break
      }
      case 'label.add': if (!st.labels[d.id]) st.labels[d.id] = { id: d.id, name: String(d.name).slice(0, 40), color: d.color }; break
      case 'label.set': { const l = st.labels[d.id]; if (l && !l.builtin && full) { if (d.name) l.name = d.name; if (d.color) l.color = d.color } break }
      case 'label.delete': {
        if (!full || d.id === BLOCKED || !st.labels[d.id]) break
        delete st.labels[d.id]; for (const t of Object.values(st.tasks)) t.labels = t.labels.filter((x) => x !== d.id); break
      }
      case 'member.add': {
        const inv = d.invite ? st.invites.find((i) => i.hash === d.invite) : null
        if (!full && !inv) break
        if (inv && (inv.used || inv.declined || inv.exp < op.ts)) break
        // по приглашению впускает только тот, кто его создал, или участник с полными правами:
        // иначе любой участник, видя отпечаток приглашения в истории, вписал бы себе второй компьютер без «Впустить»
        if (inv && !full && inv.by !== op.author) break
        if (inv) inv.used = d.peer
        const prev = st.members[d.peer]
        st.members[d.peer] = { peer: d.peer, name: String(d.name || 'Без имени').slice(0, 40), color: prev?.color || nextColor(), rights: inv?.rights || d.rights || 'normal', addedBy: op.author, ts: op.ts }
        break
      }
      case 'member.rights': {
        if (!full || !st.members[d.peer]) break
        const fulls = Object.values(st.members).filter((m) => !m.removed && m.rights === 'full')
        if (d.rights === 'normal' && fulls.length <= 1 && st.members[d.peer].rights === 'full') break
        st.members[d.peer].rights = d.rights; break
      }
      case 'member.remove': {
        const m = st.members[d.peer]; if (!m || m.removed) break
        if (!full && d.peer !== op.author) break
        const fulls = Object.values(st.members).filter((x) => !x.removed && x.rights === 'full')
        if (m.rights === 'full' && fulls.length <= 1) break
        m.removed = true
        for (const t of Object.values(st.tasks)) if (t.assignee === d.peer) t.assignee = null
        break
      }
      case 'invite.create': if (full) st.invites.push({ hash: d.hash, exp: d.exp, rights: d.rights === 'full' ? 'full' : 'normal', by: op.author }); break
      case 'invite.decline': { const inv = st.invites.find((i) => i.hash === d.hash); if (inv && full) inv.declined = true; break }
      case 'task.create': {
        if (st.tasks[d.id]) break
        let n = Number(d.num) || st.maxNum + 1
        const taken = new Set(Object.values(st.tasks).map((t) => t.num))
        let num = `${st.prefix}-${n}`; let k = 2; while (taken.has(num)) num = `${st.prefix}-${n}.${k++}`
        st.maxNum = Math.max(st.maxNum, n)
        const where: Where = d.where === 'backlog' ? 'backlog' : 'board'
        const activeSprint = st.sprintList.find((s) => s.state === 'active')
        st.tasks[d.id] = {
          id: d.id, num, title: String(d.title || '').slice(0, 300), description: d.description || '', author: op.author, ts: op.ts,
          where, column: d.column && st.columns.some((c) => c.id === d.column) ? d.column : st.columns[0]?.id, sprint: d.sprint ?? (where === 'board' && st.sprints ? activeSprint?.id || null : null),
          rank: d.rank ?? op.ts / 1000, assignee: d.assignee ?? null, priority: d.priority ?? 1, due: d.due ?? null, estimate: d.estimate ?? null,
          labels: d.labels || [], blocked: null, links: [], comments: [], ops: [op.id], conflicts: [], movedTs: op.ts, columnSince: op.ts,
          startedTs: null, doneTs: null, archivedTs: null, field: {},
        }
        break
      }
      case 'task.set': {
        if (!task) break
        const f = d.field as string
        const prevId = task.field[f]
        // одно и то же поле поменяли двое, не видя правок друг друга
        if (prevId && !seenBy(op, prevId)) {
          const prev = byId.get(prevId)!
          if (JSON.stringify(prev.data.value) !== JSON.stringify(d.value)) { task.conflicts = task.conflicts.filter((c) => c.field !== f); task.conflicts.push({ field: f, a: prevId, b: op.id, ts: op.ts }) }
        } else if (task.conflicts.some((c) => c.field === f)) task.conflicts = task.conflicts.filter((c) => c.field !== f) // новая осознанная правка снимает конфликт
        task.field[f] = op.id; task.ops.push(op.id)
        applyField(st, task, f, d.value, op)
        break
      }
      case 'conflict.ack': if (task) { task.conflicts = task.conflicts.filter((c) => c.field !== d.field); task.ops.push(op.id) } break
      case 'task.comment': if (task) { task.comments.push({ op: op.id, author: op.author, text: String(d.text).slice(0, 5000), ts: op.ts, mentions: d.mentions || [] }); task.ops.push(op.id) } break
      case 'sprint.create': {
        if (st.sprintList.some((s) => s.id === d.id)) break
        st.sprintList.push({ id: d.id, num: d.num || (st.sprintList.at(-1)?.num || 0) + 1, start: d.start, end: d.end, state: 'draft' }); break
      }
      case 'sprint.set': { const s = st.sprintList.find((x) => x.id === d.id); if (s && s.state !== 'done') { if (d.start) s.start = d.start; if (d.end) s.end = d.end } break }
      case 'sprint.start': {
        const s = st.sprintList.find((x) => x.id === d.id); if (!s || s.state !== 'draft' || st.sprintList.some((x) => x.state === 'active')) break
        s.state = 'active'; s.startedTs = op.ts; if (d.start) s.start = d.start; if (d.end) s.end = d.end
        let planned = 0, n = 0
        const final = st.columns.at(-1)!.id
        // Задачи, которые уже стоят на доске без спринта (доска жила без спринтов или между спринтами),
        // не должны пропасть: незаконченные входят в начатый спринт и остаются в своих колонках,
        // законченные (в последней колонке) считаются сделанными до спринта и уходят с доски, как при завершении.
        for (const t of Object.values(st.tasks)) if (t.where === 'board' && !t.sprint) {
          if (t.column === final) t.where = 'done'
          else t.sprint = s.id
        }
        for (const t of Object.values(st.tasks)) if (t.sprint === s.id && (t.where === 'backlog' || t.where === 'board')) {
          if (t.where === 'backlog') { t.where = 'board'; t.column = st.columns[0].id; t.columnSince = op.ts; t.movedTs = op.ts }
          planned += convertEstimate(t.estimate, 'sp', st.rate) || 0; n++
        }
        s.planned = planned; s.plannedTasks = n; break
      }
      case 'sprint.finish': {
        const s = st.sprintList.find((x) => x.id === d.id); if (!s || s.state !== 'active') break
        const final = st.columns.at(-1)!.id
        let done = 0, doneN = 0, carried = 0
        const next = d.next ? st.sprintList.find((x) => x.id === d.next && x.state === 'draft') : null
        const top = Math.min(0, ...Object.values(st.tasks).filter((t) => t.where === 'backlog').map((t) => t.rank)) - 1
        let i = 0
        // состав спринта запоминаем до переноса: иначе вернувшиеся в бэклог задачи выпадут из итогов
        s.taskIds = Object.values(st.tasks).filter((t) => t.sprint === s.id && (t.where === 'board' || t.where === 'done')).map((t) => t.id)
        for (const t of Object.values(st.tasks)) {
          if (t.sprint !== s.id || t.where !== 'board') continue
          if (t.column === final) { t.where = 'done'; done += convertEstimate(t.estimate, 'sp', st.rate) || 0; doneN++ }
          else { carried++; if (next && d.carry !== 'backlog') { t.sprint = next.id; t.where = 'backlog' } else { t.sprint = null; t.where = 'backlog'; t.rank = top - (i++) } }
        }
        s.state = 'done'; s.finishedTs = op.ts; s.done = done; s.doneTasks = doneN; s.carried = carried
        break
      }
      case 'export.request': st.exports.push({ id: d.id, by: op.author, ts: op.ts, scope: d.scope, state: full ? 'ok' : 'pending', decidedBy: full ? op.author : undefined, decidedTs: full ? op.ts : undefined }); break
      case 'export.decide': { const e = st.exports.find((x) => x.id === d.id); if (e && full && e.state === 'pending') { e.state = d.ok ? 'ok' : 'no'; e.decidedBy = op.author; e.decidedTs = op.ts } break }
    }
  }
  return st
}

function applyField(st: BoardState, t: Task, f: string, v: any, op: Op) {
  const final = st.columns.at(-1)?.id
  switch (f) {
    case 'title': t.title = String(v || '').slice(0, 300); break
    case 'description': t.description = String(v || '').slice(0, 20000); break
    case 'assignee': t.assignee = v && st.members[v] ? v : null; break
    case 'priority': t.priority = Math.max(0, Math.min(3, Number(v) || 0)); break
    case 'due': t.due = v || null; break
    case 'estimate': t.estimate = v && typeof v.v === 'number' ? { v: v.v, u: v.u === 'h' ? 'h' : 'sp' } : null; break
    case 'labels': t.labels = (Array.isArray(v) ? v : []).filter((x: string) => st.labels[x]); if (!t.labels.includes(BLOCKED)) t.blocked = null; break
    case 'blocked':
      t.blocked = v ? { reason: String(v.reason || '').slice(0, 500), by: op.author, ts: op.ts } : null
      t.labels = v ? [BLOCKED, ...t.labels.filter((x) => x !== BLOCKED)] : t.labels.filter((x) => x !== BLOCKED)
      break
    case 'links': t.links = (Array.isArray(v) ? v : []).slice(0, 50).map((l: any) => ({ url: String(l.url), name: String(l.name || l.url) })); break
    case 'column':
      if (!st.columns.some((c) => c.id === v) || t.column === v) break
      t.column = v; t.movedTs = op.ts; t.columnSince = op.ts
      if (v !== st.columns[0].id && !t.startedTs) t.startedTs = op.ts
      t.doneTs = v === final ? op.ts : null
      break
    case 'where':
      if (!['board', 'backlog', 'archive'].includes(v) || t.where === v) break
      if (v === 'archive') t.archivedTs = op.ts
      if (v === 'board') {
        if (st.sprints) { const a = st.sprintList.find((s) => s.state === 'active'); t.sprint = a?.id || t.sprint }
        if (t.where === 'backlog') { t.column = st.columns[0].id; t.columnSince = op.ts }
      }
      if (v === 'backlog' && t.where === 'board' && st.sprints) t.sprint = null
      t.where = v; t.movedTs = op.ts; break
    case 'sprint': t.sprint = v || null; break
    case 'rank': t.rank = Number(v) || 0; break
  }
}

// ---------- доставка ----------
export type Delivery = { state: 'ok' } | { state: 'own' } | { state: 'part'; missing: string[] } | { state: 'conflict'; who: string[] }

export function deliveryOf(t: Task, st: BoardState, ops: Map<string, Op>, me: string, known: Record<string, VV>): Delivery {
  if (t.conflicts.length) {
    const c = t.conflicts.at(-1)!
    return { state: 'conflict', who: [...new Set([ops.get(c.a)?.author, ops.get(c.b)?.author].filter(Boolean) as string[])] }
  }
  const others = Object.values(st.members).filter((m) => !m.removed && m.peer !== me).map((m) => m.peer)
  if (!others.length) return { state: 'ok' }
  const missing = new Set<string>(); let mineNowhere = false
  for (const id of t.ops) {
    const op = ops.get(id); if (!op) continue
    const lacking = others.filter((p) => p !== op.author && !covers(known[p], op))
    lacking.forEach((p) => missing.add(p))
    if (op.author === me && lacking.length === others.length) mineNowhere = true
  }
  if (!missing.size) return { state: 'ok' }
  if (mineNowhere && missing.size === others.length) return { state: 'own' }
  return { state: 'part', missing: [...missing] }
}
