import { tx } from './i18n'
import { getLang } from './i18n'
// Общие типы, вызовы ядра и форматирование для интерфейса
export const k: any = (window as any).kreis

export type Unit = 'sp' | 'h'
export interface Member { peer: string; name: string; color: string; rights: 'full' | 'normal'; removed?: boolean; me: boolean; online: boolean; lastSync: number | null; missing: number; ts: number; ver?: { app: string; model: number; ts: number } | null }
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
const MON = [tx("янв"), tx("фев"), tx("мар"), tx("апр"), tx("мая"), tx("июн"), tx("июл"), tx("авг"), tx("сен"), tx("окт"), tx("ноя"), tx("дек")]
const MONTHS = [tx("Январь"), tx("Февраль"), tx("Март"), tx("Апрель"), tx("Май"), tx("Июнь"), tx("Июль"), tx("Август"), tx("Сентябрь"), tx("Октябрь"), tx("Ноябрь"), tx("Декабрь")]
const MON_G = [tx("января"), tx("февраля"), tx("марта"), tx("апреля"), tx("мая"), tx("июня"), tx("июля"), tx("августа"), tx("сентября"), tx("октября"), tx("ноября"), tx("декабря")]
export const monthName = (m: number) => MONTHS[m]
export const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDay = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => isoDay(new Date())
export const addDays = (s: string, n: number) => { const d = parseDay(s); d.setDate(d.getDate() + n); return isoDay(d) }
export const daysBetween = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)
export const isMac = () => (window as any).kreis?.platform === 'darwin'
export const undoKey = () => (isMac() ? '⌘Z' : 'Ctrl+Z')
// BUG-M10: спринт начали не в день его старта — сдвигаем даты на сегодня, длина та же
export function startDates(s: { start: string; end: string }) {
  const t = today(); if (s.start === t) return { start: s.start, end: s.end }
  return { start: t, end: addDays(t, Math.max(0, daysBetween(s.start, s.end))) }
}
export const dayShort = (s: string) => { const d = parseDay(s); return `${d.getDate()} ${MON[d.getMonth()]}` }
export const dayLong = (s: string) => { const d = parseDay(s); return `${d.getDate()} ${MON_G[d.getMonth()]}` }
export const dayDot = (s: string) => { const d = parseDay(s); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}` }
export const isLate = (due: string | null) => !!due && due < today()
export const time = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
export function when(t: number) {
  const d = new Date(t); const day = isoDay(d)
  if (day === today()) return tx("сегодня, {0}", time(t))
  if (day === addDays(today(), -1)) return tx("вчера, {0}", time(t))
  return `${d.getDate()} ${MON[d.getMonth()]}, ${time(t)}`
}
export function ago(t: number | null) {
  if (!t) return tx("ещё не сверялись")
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return tx("только что"); if (s < 3600) { const m = Math.round(s / 60); return tx("{0} {1} назад", m, plural(m, tx("минуту"), tx("минуты"), tx("минут"))) }
  if (s < 86400) { const h = Math.round(s / 3600); return tx("{0} {1} назад", h, plural(h, tx("час"), tx("часа"), tx("часов"))) }
  const dd = Math.round(s / 86400); return `${dd} ${plural(dd, tx("день"), tx("дня"), tx("дней"))}`
}
export function plural(n: number, one: string, few: string, many: string) { if (getLang() === 'en') return Math.abs(n) === 1 ? one : many; const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many }
export const tasksWord = (n: number) => `${n} ${plural(n, tx("задача"), tx("задачи"), tx("задач"))}`
export const datesRange = (a: string, b: string) => `${dayShort(a)} — ${dayShort(b)}`

// ---------- оценки ----------
export function estVal(e: Task['estimate'], unit: Unit, rate: number) { if (!e) return null; if (e.u === unit) return e.v; return e.u === 'sp' ? e.v * rate : Math.round((e.v / rate) * 10) / 10 }
export const unitShort = (u: Unit) => (u === 'sp' ? tx("сп") : tx("ч"))
export function estText(e: Task['estimate'], b: Board, short = false) { const v = estVal(e, b.params.unit, b.params.rate); if (v === null) return short ? '—' : tx("Не задана"); return short ? pad(v) : `${v} ${unitShort(b.params.unit)}` }
export const sumEst = (ts: Task[], b: Board) => Math.round(ts.reduce((s, t) => s + (estVal(t.estimate, b.params.unit, b.params.rate) || 0), 0) * 10) / 10

// ---------- участники ----------
export const member = (b: Board, p: string | null | undefined) => (p ? b.members.find((m) => m.peer === p) : undefined)
export const nameOf = (b: Board, p: string | null | undefined, me?: boolean) => { const m = member(b, p); return m ? m.name + (me && m.me ? tx(" (вы)") : '') : '—' }
export const activeMembers = (b: Board) => b.members.filter((m) => !m.removed)
export const labelOf = (b: Board, id: string) => b.labels.find((l) => l.id === id)
export const stripeColor = (b: Board, t: Task) => (t.labels.includes('blocked') ? 'var(--danger)' : t.labels.length ? `var(--tag-${(labelOf(b, t.labels[0])?.color || 'blue').toLowerCase()})` : '')
export const finalCol = (b: Board) => b.columns[b.columns.length - 1]?.id
export const activeSprint = (b: Board) => b.sprints.find((s) => s.state === 'active')
export const draftSprint = (b: Board) => b.sprints.find((s) => s.state === 'draft')
export const boardTitle = (b: Board) => {
  if (b.params.sprints) { const a = activeSprint(b); if (a) return tx("СПРИНТ_{0}", pad(a.num)) }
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
const PRIO = [tx("низкий"), tx("обычный"), tx("высокий"), tx("критичный")]
export function opText(b: Board, o: JOp, prevVal?: any): string {
  const d = o.data
  switch (o.type) {
    case 'task.create': return d.where === 'backlog' ? tx("Создание задачи в бэклоге") : tx("Создание задачи")
    case 'task.comment': return tx("Комментарий: «{0}{1}»", String(d.text).slice(0, 80), String(d.text).length > 80 ? '…' : '')
    case 'conflict.ack': return tx("Оставлено как есть после конфликта")
    case 'task.set': {
      const v = d.value
      switch (d.field) {
        case 'column': return tx("Перенос: «{0}» → «{1}»", prevVal ? colName(b, prevVal) : '…', colName(b, v))
        case 'title': return tx("Название: «{0}»", v)
        case 'description': return tx("Правка описания")
        case 'assignee': return v ? tx("Исполнитель: {0}", nameOf(b, v)) : tx("Исполнитель снят")
        case 'priority': return tx("Приоритет: {0}", PRIO[v])
        case 'due': return v ? (prevVal ? tx("Срок: {0} → {1}", dayShort(prevVal), dayShort(v)) : tx("Срок: {0}", dayShort(v))) : tx("Срок убран")
        case 'estimate': return v ? tx("Оценка: {0} {1}", v.v, unitShort(v.u)) : tx("Оценка убрана")
        case 'labels': { const added = (v as string[]).filter((x) => !(prevVal || []).includes(x)); const removed = ((prevVal || []) as string[]).filter((x) => !v.includes(x)); return added.length ? tx("Метка «{0}» добавлена", labelOf(b, added[0])?.name || '…') : removed.length ? tx("Метка «{0}» снята", labelOf(b, removed[0])?.name || '…') : tx("Метки") }
        case 'blocked': return v ? tx("Заблокировано: «{0}»", v.reason) : tx("Блокировка снята")
        case 'links': return (v?.length || 0) >= (prevVal?.length || 0) ? tx("Ссылка «{0}» добавлена", v.at(-1)?.name || '') : tx("Ссылка убрана")
        case 'where': return v === 'archive' ? tx("Убрана в архив") : v === 'backlog' ? tx("Возвращена в бэклог") : tx("Поставлена на доску")
        case 'sprint': return v ? tx("В спринт {0}", b.sprints.find((s) => s.id === v)?.num ?? '') : tx("Убрана из спринта")
        case 'rank': return tx("Порядок в бэклоге")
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
  if (o.type === 'task.create') return `${who}: ${o.data.where === 'backlog' ? tx("добавление в бэклог") : tx("новая задача")}`
  if (o.type === 'task.comment') return tx("{0}: комментарий", who)
  if (o.type === 'task.set') {
    const f = o.data.field, v = o.data.value
    if (f === 'column') return tx("{0}: перенос в «{1}»", who, colName(b, v))
    if (f === 'due') return v ? tx("{0}: срок {1}", who, dayLong(v)) : tx("{0}: срок убран", who)
    if (f === 'assignee') return v ? tx("{0}: исполнитель {1}", who, nameOf(b, v)) : tx("{0}: исполнитель снят", who)
    if (f === 'where' && v === 'archive') return tx("{0}: в архив", who)
    return `${who}: ${opText(b, o).toLowerCase()}`
  }
  if (o.type === 'member.add') return tx("{0} вошёл на доску", o.data.name)
  if (o.type === 'sprint.start') return tx("{0}: начат спринт", who)
  if (o.type === 'sprint.finish') return tx("{0}: спринт завершён", who)
  return tx("{0}: правка параметров", who)
}

/* i18n:skip-start — падежи имён нужны только русскому интерфейсу */
// творительный падеж имени: «с Машей и Колей», «с Алексеем»
export function instr(name: string) { if (getLang() === 'en') return name.trim();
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
export function gen(name: string) { if (getLang() === 'en') return name.trim(); const n = name.trim(), l = n.slice(-1).toLowerCase(), l2 = n.slice(-2, -1).toLowerCase(); if (l === 'а') return n.slice(0, -1) + (soft(l2) ? 'и' : 'ы'); if (l === 'я' || l === 'ь') return n.slice(0, -1) + (l === 'я' ? 'и' : 'я'); if (l === 'й') return n.slice(0, -1) + 'я'; if (/[бвгджзклмнпрстфхцчшщ]/.test(l)) return n + 'а'; return n }
export function acc(name: string) { if (getLang() === 'en') return name.trim(); const n = name.trim(), l = n.slice(-1).toLowerCase(); if (l === 'а') return n.slice(0, -1) + 'у'; if (l === 'я') return n.slice(0, -1) + 'ю'; return gen(n) }
export function dat(name: string) { if (getLang() === 'en') return name.trim(); const n = name.trim(), l = n.slice(-1).toLowerCase(); if (l === 'а' || l === 'я') return n.slice(0, -1) + (n.slice(-2, -1).toLowerCase() === 'и' ? 'и' : 'е'); if (l === 'й' || l === 'ь') return n.slice(0, -1) + 'ю'; if (/[бвгджзклмнпрстфхцчшщ]/.test(l)) return n + 'у'; return n }
/* i18n:skip-end */
export const fuzzy = (s: string, q: string) => s.toLowerCase().includes(q.trim().toLowerCase())
export const copy = (t: string) => k.copy(t)
