// Общие типы, вызовы ядра и форматирование для интерфейса
export const k: any = (window as any).kreis

export type Unit = 'sp' | 'h'
export interface Member { peer: string; name: string; color: string; rights: 'full' | 'normal'; removed?: boolean; me: boolean; online: boolean; lastSync: number | null; missing: number; ts: number }
export interface Column { id: string; title: string }
export interface Label { id: string; name: string; color: string; builtin?: boolean }
export interface Task {
  id: string; num: string; title: string; description: string; author: string; ts: number; where: 'board' | 'backlog' | 'archive' | 'done'; column: string; sprint: string | null; rank: number
  assignee: string | null; priority: number; due: string | null; estimate: { v: number; u: Unit } | null; labels: string[]; blocked: { reason: string; by: string; ts: number } | null
  links: { url: string; name: string }[]; comments: { op: string; author: string; text: string; ts: number; mentions: string[] }[]; ops: string[]; conflicts: { field: string; a: string; b: string; ts: number }[]
  movedTs: number; columnSince: number; startedTs: number | null; doneTs: number | null; archivedTs: number | null; field: Record<string, string>
  delivery: { state: 'ok' | 'own' | 'part' | 'conflict'; missing?: string[]; who?: string[] }
}
export interface Sprint { id: string; num: number; start: string; end: string; state: 'draft' | 'active' | 'done'; startedTs?: number; finishedTs?: number; planned?: number; plannedTasks?: number; done?: number; doneTasks?: number; carried?: number; taskIds?: string[] }
export interface Board {
  id: string; name: string; prefix: string; columns: Column[]; labels: Label[]; members: Member[]; tasks: Task[]; sprints: Sprint[]
  params: { sprints: boolean; unit: Unit; rate: number; sprintDays: number; successPct: number; unitChanges: { ts: number; from: Unit; to: Unit }[] }
  exports: { id: string; by: string; ts: number; scope: any; state: 'pending' | 'ok' | 'no'; decidedBy?: string; decidedTs?: number }[]
  myRights: 'full' | 'normal' | null; removed: boolean; broken: boolean; pendingMine: number; pendingOps: { id: string; type: string; data: any; ts: number }[]; nowhere: number; seenAt: number; opsCount: number
}
export interface Snap { me: { peer: string; name: string; host: string; port: number }; boards: Board[]; joinRequests: { id: string; board: string; boardName: string; peer: string; name: string; host: string; code: string; rights: string; ts: number }[]; closed: { id: string; name: string; reason: string }[] }
export interface JOp { id: string; board: string; author: string; seq: number; ts: number; type: string; data: any }

export const act = (b: string, type: string, data: any) => k.act(b, type, data)

// ---------- даты ----------
const MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const MON_G = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
export const monthName = (m: number) => MONTHS[m]
export const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDay = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => isoDay(new Date())
export const addDays = (s: string, n: number) => { const d = parseDay(s); d.setDate(d.getDate() + n); return isoDay(d) }
export const dayShort = (s: string) => { const d = parseDay(s); return `${d.getDate()} ${MON[d.getMonth()]}` }
export const dayLong = (s: string) => { const d = parseDay(s); return `${d.getDate()} ${MON_G[d.getMonth()]}` }
export const dayDot = (s: string) => { const d = parseDay(s); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}` }
export const isLate = (due: string | null) => !!due && due < today()
export const time = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
export function when(t: number) {
  const d = new Date(t); const day = isoDay(d)
  if (day === today()) return `сегодня, ${time(t)}`
  if (day === addDays(today(), -1)) return `вчера, ${time(t)}`
  return `${d.getDate()} ${MON[d.getMonth()]}, ${time(t)}`
}
export function ago(t: number | null) {
  if (!t) return 'ещё не сверялись'
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'только что'; if (s < 3600) { const m = Math.round(s / 60); return `${m} ${plural(m, 'минуту', 'минуты', 'минут')} назад` }
  if (s < 86400) { const h = Math.round(s / 3600); return `${h} ${plural(h, 'час', 'часа', 'часов')} назад` }
  const dd = Math.round(s / 86400); return `${dd} ${plural(dd, 'день', 'дня', 'дней')}`
}
export function plural(n: number, one: string, few: string, many: string) { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many }
export const tasksWord = (n: number) => `${n} ${plural(n, 'задача', 'задачи', 'задач')}`
export const datesRange = (a: string, b: string) => `${dayShort(a)} — ${dayShort(b)}`

// ---------- оценки ----------
export function estVal(e: Task['estimate'], unit: Unit, rate: number) { if (!e) return null; if (e.u === unit) return e.v; return e.u === 'sp' ? e.v * rate : Math.round((e.v / rate) * 10) / 10 }
export const unitShort = (u: Unit) => (u === 'sp' ? 'сп' : 'ч')
export function estText(e: Task['estimate'], b: Board, short = false) { const v = estVal(e, b.params.unit, b.params.rate); if (v === null) return short ? '—' : 'Не задана'; return short ? pad(v) : `${v} ${unitShort(b.params.unit)}` }
export const sumEst = (ts: Task[], b: Board) => Math.round(ts.reduce((s, t) => s + (estVal(t.estimate, b.params.unit, b.params.rate) || 0), 0) * 10) / 10

// ---------- участники ----------
export const member = (b: Board, p: string | null | undefined) => (p ? b.members.find((m) => m.peer === p) : undefined)
export const nameOf = (b: Board, p: string | null | undefined, me?: boolean) => { const m = member(b, p); return m ? m.name + (me && m.me ? ' (вы)' : '') : '—' }
export const activeMembers = (b: Board) => b.members.filter((m) => !m.removed)
export const labelOf = (b: Board, id: string) => b.labels.find((l) => l.id === id)
export const stripeColor = (b: Board, t: Task) => (t.labels.includes('blocked') ? 'var(--danger)' : t.labels.length ? `var(--tag-${(labelOf(b, t.labels[0])?.color || 'blue').toLowerCase()})` : '')
export const finalCol = (b: Board) => b.columns[b.columns.length - 1]?.id
export const activeSprint = (b: Board) => b.sprints.find((s) => s.state === 'active')
export const draftSprint = (b: Board) => b.sprints.find((s) => s.state === 'draft')
export const boardTitle = (b: Board) => {
  if (b.params.sprints) { const a = activeSprint(b); if (a) return `СПРИНТ_${pad(a.num)}` }
  return b.name.toUpperCase().replace(/\s+/g, '_')
}
export const colName = (b: Board, id: string) => b.columns.find((c) => c.id === id)?.title || '—'

// задачи на доске (по выбранному режиму «чьи задачи»)
export function boardTasks(b: Board) {
  const a = activeSprint(b)
  return b.tasks.filter((t) => t.where === 'board' && (!b.params.sprints || !a || !t.sprint || t.sprint === a.id))
}
export const byRank = (a: Task, b: Task) => a.rank - b.rank || a.ts - b.ts
export const backlogTasks = (b: Board) => b.tasks.filter((t) => t.where === 'backlog' && (!t.sprint || !b.sprints.some((s) => s.id === t.sprint && s.state === 'draft'))).sort(byRank)

// застряла ли задача в колонке (без спринтов): дольше, чем обычно в этой колонке
export function stuckDays(b: Board, t: Task, typical: Record<string, number>) {
  if (t.where !== 'board' || t.column === finalCol(b) || t.column === b.columns[0]?.id) return 0
  const days = (Date.now() - t.columnSince) / 86400000; const norm = Math.max(3, typical[t.column] || 3)
  return days > norm * 1.5 ? Math.floor(days) : 0
}

// ---------- история задачи: «кто, что и когда» ----------
const PRIO = ['низкий', 'обычный', 'высокий', 'критичный']
export function opText(b: Board, o: JOp, prevVal?: any): string {
  const d = o.data
  switch (o.type) {
    case 'task.create': return d.where === 'backlog' ? 'Создание задачи в бэклоге' : 'Создание задачи'
    case 'task.comment': return `Комментарий: «${String(d.text).slice(0, 80)}${String(d.text).length > 80 ? '…' : ''}»`
    case 'conflict.ack': return 'Оставлено как есть после конфликта'
    case 'task.set': {
      const v = d.value
      switch (d.field) {
        case 'column': return `Перенос: «${prevVal ? colName(b, prevVal) : '…'}» → «${colName(b, v)}»`
        case 'title': return `Название: «${v}»`
        case 'description': return 'Правка описания'
        case 'assignee': return v ? `Исполнитель: ${nameOf(b, v)}` : 'Исполнитель снят'
        case 'priority': return `Приоритет: ${PRIO[v]}`
        case 'due': return v ? (prevVal ? `Срок: ${dayShort(prevVal)} → ${dayShort(v)}` : `Срок: ${dayShort(v)}`) : 'Срок убран'
        case 'estimate': return v ? `Оценка: ${v.v} ${unitShort(v.u)}` : 'Оценка убрана'
        case 'labels': { const added = (v as string[]).filter((x) => !(prevVal || []).includes(x)); const removed = ((prevVal || []) as string[]).filter((x) => !v.includes(x)); return added.length ? `Метка «${labelOf(b, added[0])?.name || '…'}» добавлена` : removed.length ? `Метка «${labelOf(b, removed[0])?.name || '…'}» снята` : 'Метки' }
        case 'blocked': return v ? `Заблокировано: «${v.reason}»` : 'Блокировка снята'
        case 'links': return (v?.length || 0) >= (prevVal?.length || 0) ? `Ссылка «${v.at(-1)?.name || ''}» добавлена` : 'Ссылка убрана'
        case 'where': return v === 'archive' ? 'Убрана в архив' : v === 'backlog' ? 'Возвращена в бэклог' : 'Поставлена на доску'
        case 'sprint': return v ? `В спринт ${b.sprints.find((s) => s.id === v)?.num ?? ''}` : 'Убрана из спринта'
        case 'rank': return 'Порядок в бэклоге'
      }
    }
  }
  return o.type
}

export function taskHistory(b: Board, t: Task, journal: JOp[]) {
  const ops = journal.filter((o) => o.data?.id === t.id && (o.type.startsWith('task.') || o.type === 'conflict.ack') && !(o.type === 'task.set' && o.data.field === 'rank'))
  const prev: Record<string, any> = { column: undefined }
  const res: { op: JOp; text: string }[] = []
  for (const o of ops) {
    if (o.type === 'task.create') { prev.column = o.data.column || b.columns[0]?.id; prev.labels = o.data.labels || []; prev.links = []; prev.due = o.data.due ?? null }
    const f = o.type === 'task.set' ? o.data.field : null
    res.push({ op: o, text: opText(b, o, f ? prev[f] : undefined) })
    if (f) prev[f] = o.data.value
  }
  return res.reverse()
}

// краткий текст для сводки «пока вас не было»
export function summaryText(b: Board, o: JOp) {
  const who = nameOf(b, o.author)
  if (o.type === 'task.create') return `${who}: ${o.data.where === 'backlog' ? 'добавление в бэклог' : 'новая задача'}`
  if (o.type === 'task.comment') return `${who}: комментарий`
  if (o.type === 'task.set') {
    const f = o.data.field, v = o.data.value
    if (f === 'column') return `${who}: перенос в «${colName(b, v)}»`
    if (f === 'due') return v ? `${who}: срок ${dayLong(v)}` : `${who}: срок убран`
    if (f === 'assignee') return v ? `${who}: исполнитель ${nameOf(b, v)}` : `${who}: исполнитель снят`
    if (f === 'where' && v === 'archive') return `${who}: в архив`
    return `${who}: ${opText(b, o).toLowerCase()}`
  }
  if (o.type === 'member.add') return `${o.data.name} вошёл на доску`
  if (o.type === 'sprint.start') return `${who}: начат спринт`
  if (o.type === 'sprint.finish') return `${who}: спринт завершён`
  return `${who}: правка параметров`
}

// творительный падеж имени: «с Машей и Колей», «с Алексеем»
export function instr(name: string) {
  const n = name.trim(); const l = n.slice(-1).toLowerCase(), l2 = n.slice(-2, -1).toLowerCase()
  if (l === 'а') return n.slice(0, -1) + ('жшчщц'.includes(l2) ? 'ей' : 'ой')
  if (l === 'я') return n.slice(0, -1) + (l2 === 'и' ? 'ей' : 'ей')
  if (l === 'й') return n.slice(0, -1) + 'ем'
  if (l === 'ь') return n.slice(0, -1) + 'ем'
  if (/[бвгджзклмнпрстфхцчшщ]/.test(l)) return n + ('жшчщц'.includes(l) ? 'ем' : 'ом')
  return n
}
// родительный («доска Маши», «компьютер Алексея»), винительный («попросите Машу») и дательный («напишите Маше»)
const soft = (c: string) => 'гкхжшчщ'.includes(c)
export function gen(name: string) { const n = name.trim(), l = n.slice(-1).toLowerCase(), l2 = n.slice(-2, -1).toLowerCase(); if (l === 'а') return n.slice(0, -1) + (soft(l2) ? 'и' : 'ы'); if (l === 'я' || l === 'ь') return n.slice(0, -1) + (l === 'я' ? 'и' : 'я'); if (l === 'й') return n.slice(0, -1) + 'я'; if (/[бвгджзклмнпрстфхцчшщ]/.test(l)) return n + 'а'; return n }
export function acc(name: string) { const n = name.trim(), l = n.slice(-1).toLowerCase(); if (l === 'а') return n.slice(0, -1) + 'у'; if (l === 'я') return n.slice(0, -1) + 'ю'; return gen(n) }
export function dat(name: string) { const n = name.trim(), l = n.slice(-1).toLowerCase(); if (l === 'а' || l === 'я') return n.slice(0, -1) + (n.slice(-2, -1).toLowerCase() === 'и' ? 'и' : 'е'); if (l === 'й' || l === 'ь') return n.slice(0, -1) + 'ю'; if (/[бвгджзклмнпрстфхцчшщ]/.test(l)) return n + 'у'; return n }
export const fuzzy = (s: string, q: string) => s.toLowerCase().includes(q.trim().toLowerCase())
export const copy = (t: string) => k.copy(t)
