// Поиск (B9, I5, I10–I20, F8) и архив (B10, I7, F9)
import { tx } from '../i18n'
import React, { useMemo, useState } from 'react'
import { Input, FilterChip, Popover, Avatar, Tag, MenuItem } from '../ds/ds'
import { useApp } from '../App'
import { type Task, member, nameOf, activeSprint, draftSprint, dayShort, colName, fuzzy, activeMembers, plural, finalCol } from '../lib'
import { TaskRow, useTaskFilters, LabelFilter, PrioFilter } from './Backlog'
import { TaskPanel } from './TaskView'

type Where = 'board' | 'backlog' | 'comments' | 'archive' | 'done'
const WHERE_LABEL: Record<Where, string> = { board: tx("Доска"), backlog: tx("Бэклог"), comments: tx("Комментарии"), archive: tx("Архив"), done: tx("Завершённые спринты") }

export function SearchView() {
  const { board: b, snap, searchQuery, setSearchQuery } = useApp()
  const [q, setQ] = [searchQuery, setSearchQuery]
  const f = useTaskFilters(b)
  const sprints = b.params.sprints
  const allWhere: Where[] = sprints ? ['board', 'backlog', 'comments', 'archive', 'done'] : ['board', 'backlog', 'comments', 'archive']
  const [where, setWhere] = useState<Where[]>(allWhere)
  const [sprintSel, setSprintSel] = useState<string[]>([])
  const [people, setPeople] = useState<string[]>([]), [noOne, setNoOne] = useState(false)
  const [cols, setCols] = useState<string[]>([])
  const [pop, setPop] = useState<null | { k: string; rect: DOMRect }>(null)
  const [open, setOpen] = useState<string | null>(null)
  const as = activeSprint(b), ds = draftSprint(b)

  const pool = b.tasks
  const textHit = (t: Task) => !q.trim() || fuzzy(t.title, q) || fuzzy(t.num, q) || fuzzy(t.description, q)
  const commentHit = (t: Task) => !!q.trim() && t.comments.some((c) => fuzzy(c.text, q))
  const passFilters = (t: Task) => {
    if (people.length || noOne) if (!((noOne && !t.assignee) || (t.assignee && people.includes(t.assignee)))) return false
    if (cols.length && t.where === 'board' && !cols.includes(t.column)) return false
    if (cols.length && t.where !== 'board') return false
    if (sprintSel.length && !sprintSel.includes(t.sprint || (t.where === 'backlog' ? 'backlog' : ''))) return false
    return true
  }
  const base = f.apply(pool.filter(passFilters), snap.me.peer)
  const groups: { title: string; items: Task[]; note?: (t: Task) => string; archived?: boolean }[] = []
  if (q.trim() || people.length || noOne || f.labels.length || f.prios.length || cols.length || sprintSel.length) {
    if (where.includes('board')) groups.push({ title: tx("На доске"), items: base.filter((t) => t.where === 'board' && textHit(t)), note: (t) => colName(b, t.column) })
    if (where.includes('backlog')) groups.push({ title: tx("В бэклоге"), items: base.filter((t) => t.where === 'backlog' && textHit(t)), note: (t) => t.sprint && ds && t.sprint === ds.id ? tx("Черновик спринта {0}", ds.num) : tx("Бэклог") })
    if (where.includes('comments')) groups.push({ title: tx("В комментариях"), items: base.filter((t) => commentHit(t) && !textHit(t)), note: (t) => t.where === 'archive' ? tx("В архиве") : t.where === 'backlog' ? tx("Бэклог") : colName(b, t.column) })
    if (where.includes('done')) groups.push({ title: tx("В завершённых спринтах"), items: base.filter((t) => t.where === 'done' && textHit(t)), note: (t) => tx("Спринт {0}", b.sprints.find((s) => s.id === t.sprint)?.num ?? '') })
    if (where.includes('archive')) groups.push({ title: tx("В архиве"), items: base.filter((t) => t.where === 'archive' && textHit(t)), note: () => tx("В архиве"), archived: true })
  }
  const total = groups.reduce((s, g) => s + g.items.length, 0)
  const searched = groups.length > 0
  const chip = (key: string, label: string, active: boolean, reset: () => void) => <FilterChip label={label} state={pop?.k === key ? 'Open' : active ? 'Active' : 'Default'} onClick={(e) => setPop(pop?.k === key ? null : { k: key, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })} onReset={reset} />
  const toggle = <T,>(arr: T[], set: (v: T[]) => void, v: T) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const check = (on: boolean) => <span className={`check ${on ? 'on' : ''}`}><span className="box">{on ? '✓' : ''}</span></span>
  const count = (pred: (t: Task) => boolean) => pool.filter((t) => textHit(t) && pred(t)).length

  return <div className="screen">
    <div className="shead"><h1>{tx("Поиск")}</h1></div>
    <div className="scroll-content"><div className="content" style={{ gap: 32 }}>
      <div className="onb-col" style={{ gap: 8 }}>
        <Input value={q} onChange={setQ} autoFocus placeholder={tx("Номер, название, описание или комментарий")} big />
        <div className="onb-row" style={{ gap: 12, flexWrap: 'wrap' }}>
          {chip('where', where.length === allWhere.length ? tx("Где: везде") : tx("Где: {0}", where.map((w) => WHERE_LABEL[w].toLowerCase()).join(', ')), where.length !== allWhere.length, () => setWhere(allWhere))}
          {sprints && chip('sprint', sprintSel.length ? tx("Спринт · {0}", sprintSel.length) : tx("Спринт"), !!sprintSel.length, () => setSprintSel([]))}
          {chip('people', people.length + (noOne ? 1 : 0) ? tx("Исполнитель · {0}", people.length + (noOne ? 1 : 0)) : tx("Исполнитель"), !!people.length || noOne, () => { setPeople([]); setNoOne(false) })}
          {chip('labels', f.labels.length + (f.noLabels ? 1 : 0) ? tx("Метки · {0}", f.labels.length + (f.noLabels ? 1 : 0)) : tx("Метки"), !!f.labels.length || f.noLabels, () => { f.setLabels([]); f.setNoLabels(false) })}
          {chip('prio', f.prios.length ? tx("Приоритет · {0}", f.prios.length) : tx("Приоритет"), !!f.prios.length, () => f.setPrios([]))}
          {chip('cols', cols.length ? tx("Колонка · {0}", cols.length) : tx("Колонка"), !!cols.length, () => setCols([]))}
        </div>
        <span className="t-body-s c-secondary">{tx("Ищем по названию, номеру, описанию и комментариям. Работает без сети.")}</span>
      </div>
      {searched && total > 0 && <div className="onb-col" style={{ gap: 16 }}>{groups.filter((g) => g.items.length).map((g) => <div key={g.title} className="onb-col" style={{ gap: 8 }}>
        <b className="t-task">{g.title} · {g.items.length}</b>
        <div className="rows">{g.items.slice(0, 60).map((t) => <TaskRow key={t.id} b={b} t={t} note={g.note?.(t)} showPriority={!g.archived} onOpen={() => setOpen(t.id)} />)}</div>
      </div>)}</div>}
      {searched && total === 0 && <div className="empty"><span className="empty-ico" /><b className="t-title">{tx("Ничего не нашлось")}{q ? tx(" по «{0}»", q) : ''}</b><span className="t-body c-secondary">{where.length !== allWhere.length ? tx("Попробуйте искать везде: в бэклоге, комментариях и архиве. ") : ''}{tx("Проверьте фильтры или поищите по номеру задачи, например")} {b.prefix}-12.</span></div>}
      {!searched && <span className="t-body c-secondary">{tx("Начните набирать — результаты появятся сразу.")}</span>}
    </div></div>
    {pop?.k === 'where' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={260} pad>
      <div className="pop-foot" style={{ padding: '4px 10px' }}>{tx("Где искать")}</div>
      {allWhere.map((w) => <button key={w} className="mi" onClick={() => toggle(where, setWhere, w)}>{check(where.includes(w))}<span className="lbl">{WHERE_LABEL[w]}</span></button>)}
    </Popover>}
    {pop?.k === 'sprint' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={260} pad>
      {as && <button className="mi" onClick={() => toggle(sprintSel, setSprintSel, as.id)}>{check(sprintSel.includes(as.id))}<span className="lbl">{tx("Спринт")} {as.num} {tx("· текущий")}</span><span className="right muted">{count((t) => t.sprint === as.id)}</span></button>}
      {ds && <button className="mi" onClick={() => toggle(sprintSel, setSprintSel, ds.id)}>{check(sprintSel.includes(ds.id))}<span className="lbl">{tx("Спринт")} {ds.num} {tx("· черновик")}</span><span className="right muted">{count((t) => t.sprint === ds.id)}</span></button>}
      {b.sprints.filter((s) => s.state === 'done').reverse().slice(0, 8).map((s) => <button key={s.id} className="mi" onClick={() => toggle(sprintSel, setSprintSel, s.id)}>{check(sprintSel.includes(s.id))}<span className="lbl">{tx("Спринт")} {s.num} {tx("· завершён")}</span><span className="right muted">{count((t) => t.sprint === s.id)}</span></button>)}
      <div className="pop-sep" />
      <button className="mi" onClick={() => toggle(sprintSel, setSprintSel, 'backlog')}>{check(sprintSel.includes('backlog'))}<span className="lbl">{tx("Бэклог")}</span><span className="right muted">{count((t) => t.where === 'backlog' && !t.sprint)}</span></button>
    </Popover>}
    {pop?.k === 'people' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={260} pad>
      {activeMembers(b).map((m) => <button key={m.peer} className="mi" onClick={() => toggle(people, setPeople, m.peer)}>{check(people.includes(m.peer))}<Avatar m={m} /><span className="lbl">{m.name}{m.me ? tx(" (вы)") : ''}</span><span className="right muted">{count((t) => t.assignee === m.peer)}</span></button>)}
      <div className="pop-sep" /><button className="mi" onClick={() => setNoOne(!noOne)}>{check(noOne)}<span className="lbl">{tx("Без исполнителя")}</span><span className="right muted">{count((t) => !t.assignee)}</span></button>
    </Popover>}
    {pop?.k === 'labels' && <LabelFilter b={b} f={f} anchor={pop.rect} onClose={() => setPop(null)} pool={pool.filter(textHit)} />}
    {pop?.k === 'prio' && <PrioFilter f={f} anchor={pop.rect} onClose={() => setPop(null)} pool={pool.filter(textHit)} withOrder={false} />}
    {pop?.k === 'cols' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={240} pad>
      {b.columns.map((c) => <button key={c.id} className="mi" onClick={() => toggle(cols, setCols, c.id)}>{check(cols.includes(c.id))}<span className="lbl">{c.title}</span><span className="right muted">{count((t) => t.where === 'board' && t.column === c.id)}</span></button>)}
      <div className="pop-foot">{tx("Для бэклога и архива колонка не учитывается.")}</div>
    </Popover>}
    {open && <TaskPanel taskId={open} onClose={() => setOpen(null)} />}
  </div>
}

export function ArchiveView() {
  const { board: b, act } = useApp()
  const [open, setOpen] = useState<string | null>(null)
  const list = b.tasks.filter((t) => t.where === 'archive').sort((a, c) => (c.archivedTs || 0) - (a.archivedTs || 0))
  const whoArchived = (t: Task) => { const opId = t.field.where; const author = opId?.split(':')[0]; return tx("Убрал(а): {0}{1}", nameOf(b, author), t.archivedTs ? ' · ' + dayShort(new Date(t.archivedTs).toISOString().slice(0, 10)) : '') }
  return <div className="screen">
    <div className="shead"><h1>{tx("Архив")}</h1></div>
    <div className="scroll-content"><div className="content" style={{ gap: 16 }}>
      {list.length ? <>
        <span className="t-body c-secondary">{tx("Убранные задачи не удаляются. Их видно в поиске, и любую можно вернуть.")}</span>
        <div className="rows">{list.map((t) => <TaskRow key={t.id} b={b} t={t} note={whoArchived(t)} showPriority={false} showDue={false} onOpen={() => setOpen(t.id)} actions={[{ label: tx("Вернуть"), on: () => act('task.set', { id: t.id, field: 'where', value: 'board' }, [{ type: 'task.set', data: { id: t.id, field: 'where', value: 'archive' } }], tx("{0} снова на доске", t.num)) }]} />)}</div>
      </> : <div className="empty"><span className="empty-ico" /><b className="t-title">{tx("В архиве пока ничего")}</b><span className="t-body c-secondary">{tx("Сюда попадают задачи, которые убрали с доски: правый клик по карточке → «В архив». Удалённого здесь нет — любую задачу можно вернуть.")}</span></div>}
    </div></div>
    {open && <TaskPanel taskId={open} onClose={() => setOpen(null)} />}
  </div>
}
