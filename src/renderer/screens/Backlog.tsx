// D · Бэклог и спринт: D1–D12, F2, F25–F27, I6
import { tx } from '../i18n'
import React, { useMemo, useState } from 'react'
import { Button, Segment, FilterChip, Input, Tag, Priority, Avatar, Delivery, Popover, Checkbox, Radio, DatePickerField, Dialog, PRIO } from '../ds/ds'
import { useApp, useMiddleOpen } from '../App'
import { type Board, type Task, k, member, labelOf, estText, sumEst, dayDot, dayShort, dayLong, datesRange, isLate, activeSprint, draftSprint, backlogTasks, byRank, finalCol, tasksWord, plural, addDays, today, unitShort, estVal, parseDay, isoDay, activeMembers, stripeColor , startDates } from '../lib'
import { TaskPanel, Calendar } from './TaskView'

// Строка задачи 178:228
export function TaskRow({ b, t, note, onOpen, actions, hoverActions, handle, dragging, onDragStart, onDragEnd, ghost, showPriority = true, showDue = true }: { b: Board; t: Task; note?: string; onOpen: () => void; actions?: { label: string; primary?: boolean; on: () => void }[]; hoverActions?: boolean; handle?: boolean; dragging?: boolean; onDragStart?: (e: React.DragEvent) => void; onDragEnd?: () => void; ghost?: boolean; showPriority?: boolean; showDue?: boolean }) {
  const a = member(b, t.assignee); const blocked = t.labels.includes('blocked'); const stripe = stripeColor(b, t)
  const people = (t.delivery.missing || []).map((p) => member(b, p)!).filter(Boolean)
  const mid = useMiddleOpen(t.id)
  return <div {...mid} className={`row ${blocked ? 'blocked' : ''} ${t.delivery.state === 'conflict' ? 'conflict' : ''} ${dragging ? 'dragging' : ''} ${ghost ? 'ghost' : ''}`} onClick={onOpen} draggable={!!onDragStart} onDragStart={onDragStart} onDragEnd={onDragEnd}>
    {stripe && <span className="stripe" style={{ '--c': stripe } as any} />}
    {handle && <span className="handle"><i /><i /><i /></span>}
    <span className="num">{t.num}</span>
    <span className="core"><span className="ttl">{t.title}</span>{t.labels.slice(0, 2).map((l) => { const lb = labelOf(b, l); return lb && <Tag key={l} color={lb.color} label={lb.name} /> })}
      {t.delivery.state !== 'ok' && t.delivery.state !== 'conflict' && <Delivery state={t.delivery.state} mark people={people} />}</span>
    <span className="meta">
      {t.estimate && <span className="est">{estText(t.estimate, b)}</span>}
      {showDue && t.due && <span className={`due ${isLate(t.due) ? 'late' : ''}`}>{dayDot(t.due)}</span>}
      {showPriority && <Priority level={t.priority} />}
      {a ? <Avatar m={a} /> : <span className="t-label c-muted" style={{ width: 20, textAlign: 'center' }}>—</span>}
      {note && <span className="note">{note}</span>}
      {actions && <span className={`row-acts ${hoverActions ? 'h' : ''}`}>{actions.map((x, i) => <button key={i} className={`btn btn-${x.primary ? 'primary' : 'secondary'}`} onClick={(e) => { e.stopPropagation(); x.on() }}>{x.label}</button>)}</span>}
    </span>
  </div>
}

export function useTaskFilters(b: Board) {
  const [who, setWho] = useState<'all' | 'mine' | 'none'>('all')
  const [labels, setLabels] = useState<string[]>([]), [noLabels, setNoLabels] = useState(false)
  const [prios, setPrios] = useState<number[]>([]), [order, setOrder] = useState<'manual' | 'prio'>('manual')
  const apply = (list: Task[], me: string) => {
    let r = list
    if (who === 'mine') r = r.filter((t) => t.assignee === me); if (who === 'none') r = r.filter((t) => !t.assignee)
    if (labels.length || noLabels) r = r.filter((t) => (noLabels && !t.labels.length) || t.labels.some((l) => labels.includes(l)))
    if (prios.length) r = r.filter((t) => prios.includes(t.priority))
    if (order === 'prio') r = [...r].sort((a, c) => c.priority - a.priority || byRank(a, c))
    return r
  }
  return { who, setWho, labels, setLabels, noLabels, setNoLabels, prios, setPrios, order, setOrder, apply }
}

export function LabelFilter({ b, f, anchor, onClose, pool }: { b: Board; f: ReturnType<typeof useTaskFilters>; anchor: DOMRect; onClose: () => void; pool: Task[] }) {
  return <Popover anchor={anchor} onClose={onClose} width={260} pad>
    {b.labels.map((l) => { const on = f.labels.includes(l.id); return <button key={l.id} className={`mi ${on ? 'on' : ''}`} onClick={() => f.setLabels(on ? f.labels.filter((x) => x !== l.id) : [...f.labels, l.id])}><span className={`check ${on ? 'on' : ''}`}><span className="box">{on ? '✓' : ''}</span></span><Tag color={l.color} label={l.name} /><span className="grow" /><span className="right muted">{pool.filter((t) => t.labels.includes(l.id)).length}</span></button> })}
    <div className="pop-sep" />
    <button className={`mi ${f.noLabels ? 'on' : ''}`} onClick={() => f.setNoLabels(!f.noLabels)}><span className="lbl">{tx("Без меток")}</span><span className="right muted">{pool.filter((t) => !t.labels.length).length}</span></button>
    <button className="mi" onClick={() => { f.setLabels([]); f.setNoLabels(false); onClose() }}><span className="lbl c-secondary">{tx("Сбросить")}</span></button>
  </Popover>
}
const PRIO_GLYPH = ['—', '!', '!!', '!!!']; const PRIO_COLOR = ['var(--text-secondary)', 'var(--accent)', 'var(--warning)', 'var(--danger)']
export function PrioFilter({ f, anchor, onClose, pool, withOrder = true }: { f: ReturnType<typeof useTaskFilters>; anchor: DOMRect; onClose: () => void; pool: Task[]; withOrder?: boolean }) {
  return <Popover anchor={anchor} onClose={onClose} width={240} pad>
    {[3, 2, 1, 0].map((p) => { const on = f.prios.includes(p); return <button key={p} className="mi" style={{ minHeight: 32 }} onClick={() => f.setPrios(on ? f.prios.filter((x) => x !== p) : [...f.prios, p])}><span className={`check ${on ? 'on' : ''}`}><span className="box">{on ? '✓' : ''}</span></span><span className="t-task" style={{ color: PRIO_COLOR[p], width: 16 }}>{PRIO_GLYPH[p]}</span><span className="lbl">{PRIO[p]}</span><span className="right muted">{pool.filter((t) => t.priority === p).length}</span></button> })}
    {withOrder && <><div className="pop-sep" /><div className="pop-foot" style={{ padding: '2px 10px 4px' }}>{tx("Порядок")}</div>
      <button className={`mi ${f.order === 'manual' ? 'on' : ''}`} style={{ minHeight: 32 }} onClick={() => f.setOrder('manual')}><span className="lbl">{tx("Ручной")}{f.order === 'manual' ? '  ✓' : ''}</span></button>
      <button className={`mi ${f.order === 'prio' ? 'on' : ''}`} style={{ minHeight: 32 }} onClick={() => f.setOrder('prio')}><span className="lbl">{tx("По приоритету")}{f.order === 'prio' ? '  ✓' : ''}</span></button>
      <div className="pop-foot">{tx("Ручной порядок остаётся главным: сортировка — временный взгляд.")}</div></>}
  </Popover>
}

export function BacklogView({ panelTask, setPanelTask }: { panelTask: string | null; setPanelTask: (id: string | null) => void }) {
  const { board: b, snap, act, go, say, setSearchQuery } = useApp()
  const me = snap.me.peer
  const f = useTaskFilters(b)
  const [pop, setPop] = useState<null | { k: 'labels' | 'prio' | 'dates'; rect: DOMRect }>(null)
  const [quick, setQuick] = useState(''), [quickFocus, setQuickFocus] = useState(false)
  const [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<{ zone: 'draft' | 'backlog'; index: number } | null>(null)
  const [finish, setFinish] = useState(false)
  const sprints = b.params.sprints
  const as = activeSprint(b), ds = draftSprint(b)
  const pool = backlogTasks(b)
  const list = f.apply(pool, me)
  const draft = ds ? b.tasks.filter((t) => t.sprint === ds.id && t.where === 'backlog').sort(byRank) : []
  const draftShown = f.apply(draft, me)
  const sprintTasks = as ? b.tasks.filter((t) => t.sprint === as.id && t.where === 'board') : []
  const doneN = sprintTasks.filter((t) => t.column === finalCol(b)).length
  const velocity = useMemo(() => { const done = b.sprints.filter((s) => s.state === 'done' && s.done !== undefined); if (!done.length) return null; const v = done.slice(-3).reduce((s, x) => s + (x.done || 0), 0) / Math.min(3, done.length); return b.params.unit === 'sp' ? Math.round(v) : Math.round(v * b.params.rate) }, [b.sprints])
  const unit = unitShort(b.params.unit)
  const draftSum = sumEst(draft, b)
  const dragTask = drag ? b.tasks.find((t) => t.id === drag) : null
  const adding = dragTask && over?.zone === 'draft' && dragTask.sprint !== ds?.id ? estVal(dragTask.estimate, b.params.unit, b.params.rate) || 0 : 0

  const create = async () => {
    const t = quick.trim(); if (!t) return
    await act('task.create', { title: t, where: 'backlog', rank: (pool[0]?.rank ?? 0) - 1, priority: 1 }, null); setQuick('')
  }
  const rankIn = (arr: Task[], index: number, exclude: string) => { const l = arr.filter((t) => t.id !== exclude); const a = l[index - 1], c = l[index]; return !a && !c ? 0 : !a ? c.rank - 1 : !c ? a.rank + 1 : (a.rank + c.rank) / 2 }
  const drop = async (zone: 'draft' | 'backlog') => {
    const t = dragTask; const idx = over?.zone === zone ? over.index : 1e9; setDrag(null); setOver(null); if (!t) return
    const target = zone === 'draft' ? draft : pool
    const r = rankIn(target, Math.min(idx, target.length), t.id)
    const ops: any[] = [], undo: any[] = []
    if (zone === 'draft' && ds && t.sprint !== ds.id) { ops.push({ type: 'task.set', data: { id: t.id, field: 'sprint', value: ds.id } }); undo.push({ type: 'task.set', data: { id: t.id, field: 'sprint', value: t.sprint } }) }
    if (zone === 'backlog' && t.sprint) { ops.push({ type: 'task.set', data: { id: t.id, field: 'sprint', value: null } }); undo.push({ type: 'task.set', data: { id: t.id, field: 'sprint', value: t.sprint } }) }
    if (r !== t.rank) { ops.push({ type: 'task.set', data: { id: t.id, field: 'rank', value: r } }); undo.push({ type: 'task.set', data: { id: t.id, field: 'rank', value: t.rank } }) }
    if (!ops.length) return
    await k.actMany(b.id, ops)
    if (zone !== (t.sprint === ds?.id ? 'draft' : 'backlog')) say(zone === 'draft' ? tx("{0} в черновике спринта {1}", t.num, ds?.num) : tx("{0} в бэклоге", t.num), () => k.actMany(b.id, undo))
  }
  const overList = (zone: 'draft' | 'backlog') => (e: React.DragEvent) => { e.preventDefault(); if (!drag) return; const rows = [...(e.currentTarget as HTMLElement).querySelectorAll('.row:not(.ghost)')]; let i = rows.findIndex((el) => e.clientY < el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2); if (i < 0) i = rows.length; if (over?.zone !== zone || over.index !== i) setOver({ zone, index: i }) }
  const takeMine = (t: Task) => ds && sprints ? k.actMany(b.id, [{ type: 'task.set', data: { id: t.id, field: 'assignee', value: me } }, { type: 'task.set', data: { id: t.id, field: 'sprint', value: ds.id } }]).then(() => say(tx("{0} ваша, в спринте {1}", t.num, ds.num), () => k.actMany(b.id, [{ type: 'task.set', data: { id: t.id, field: 'sprint', value: t.sprint } }, { type: 'task.set', data: { id: t.id, field: 'assignee', value: t.assignee } }])))
    : k.actMany(b.id, [{ type: 'task.set', data: { id: t.id, field: 'assignee', value: me } }, { type: 'task.set', data: { id: t.id, field: 'where', value: 'board' } }]).then(() => say(tx("{0} ваша, на доске", t.num), () => k.actMany(b.id, [{ type: 'task.set', data: { id: t.id, field: 'where', value: 'backlog' } }, { type: 'task.set', data: { id: t.id, field: 'assignee', value: t.assignee } }])))
  const rowActions = (t: Task) => (sprints && ds ? [{ label: tx("Взять себе"), on: () => takeMine(t) }, { label: tx("В спринт"), on: () => act('task.set', { id: t.id, field: 'sprint', value: ds.id }, [{ type: 'task.set', data: { id: t.id, field: 'sprint', value: null } }], tx("{0} в спринте {1}", t.num, ds.num)) }]
    : [{ label: tx("Взять себе"), on: () => takeMine(t) }, { label: tx("На доску"), on: () => act('task.set', { id: t.id, field: 'where', value: 'board' }, [{ type: 'task.set', data: { id: t.id, field: 'where', value: 'backlog' } }], tx("{0} на доске", t.num)) }])
  const chip = (key: 'labels' | 'prio', label: string, active: boolean, reset: () => void) => <FilterChip label={label} state={pop?.k === key ? 'Open' : active ? 'Active' : 'Default'} onClick={(e) => setPop(pop?.k === key ? null : { k: key, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })} onReset={reset} />
  // распределение нагрузки по людям в черновике
  const byPerson = useMemo(() => { const m: Record<string, number> = {}; for (const t of draft) { const v = estVal(t.estimate, b.params.unit, b.params.rate) || 0; m[t.assignee || ''] = (m[t.assignee || ''] || 0) + v } return m }, [draft])
  const slot = <div className="row slot-row">{tx("Отпустите — задача встанет сюда")}</div>

  return <div className="screen">
    <div className="shead">
      <h1>{tx("Бэклог")}</h1><span className="grow" />
      {chip('prio', f.prios.length ? tx("Приоритет · {0}", f.prios.length) : tx("Приоритет"), !!f.prios.length || f.order === 'prio', () => { f.setPrios([]); f.setOrder('manual') })}
      {chip('labels', f.labels.length + (f.noLabels ? 1 : 0) ? tx("Метки · {0}", f.labels.length + (f.noLabels ? 1 : 0)) : tx("Метки"), !!f.labels.length || f.noLabels, () => { f.setLabels([]); f.setNoLabels(false) })}
      <Segment tall value={f.who} onChange={f.setWho} items={[{ v: 'all', label: tx("Все") }, { v: 'mine', label: tx("Мои") }, { v: 'none', label: tx("Без исполнителя") }]} />
      <button className="field search" style={{ width: 200 }} onClick={() => { setSearchQuery(''); go('search') }}><span className="val ph">{tx("Поиск задач")}</span></button>
    </div>
    {pop?.k === 'labels' && <LabelFilter b={b} f={f} anchor={pop.rect} onClose={() => setPop(null)} pool={pool} />}
    {pop?.k === 'prio' && <PrioFilter f={f} anchor={pop.rect} onClose={() => setPop(null)} pool={pool} />}
    <div className="scroll-content">
      <div className="content" onDragOver={(e) => e.preventDefault()}>
        {sprints && <div className="onb-col" style={{ gap: 12 }}>
          {as && <div className="sprint-cur">
            <b className="t-task">{tx("▸ Спринт")} {as.num} {tx("· идёт · до")} {dayLong(as.end)}</b>
            <span className="t-body c-secondary">{tasksWord(sprintTasks.length)} · {sumEst(sprintTasks, b)} {unit} {tx("· готово")} {doneN}</span>
            <span className="grow" />
            <Button type="Ghost" onClick={() => go('board')}>{tx("Открыть доску")}</Button>
            {b.myRights === 'full' && <Button type="Secondary" onClick={() => setFinish(true)}>{tx("Завершить спринт")}</Button>}
          </div>}
          {ds && <div className={`sprint-draft ${drag ? 'hot' : ''}`} onDragOver={overList('draft')} onDrop={() => drop('draft')}>
            <div className="onb-row" style={{ gap: 16 }}>
              <b className="t-task">{tx("Спринт")} {ds.num} {tx("· черновик")}{draft.length ? ` · ${tasksWord(draft.length)} · ${draftSum} ${unit}` : ''}</b>
              <DatePickerField text={datesRange(ds.start, ds.end)} open={pop?.k === 'dates'} onClick={(e) => setPop({ k: 'dates', rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })} />
              <span className="grow" />
              {b.myRights === 'full' && <Button type={draft.length && !as ? 'Primary' : 'Secondary'} disabled={!draft.length || !!as} title={as ? tx("Сначала завершите текущий спринт") : undefined} onClick={async () => { const sd = startDates(ds); await act('sprint.start', { id: ds.id, ...sd }, null); await act('sprint.create', { num: ds.num + 1, start: addDays(sd.end, 1), end: addDays(sd.end, b.params.sprintDays) }, null); say(tx("Спринт {0} начат · коллеги получат, когда будут в сети", ds.num)); go('board') }}>{tx("Начать спринт")} {ds.num}</Button>}
            </div>
            {draftShown.length || (drag && over?.zone === 'draft') ? <div className="rows">{draftShown.map((t, i) => <React.Fragment key={t.id}>{over?.zone === 'draft' && over.index === i && drag && slot}<TaskRow b={b} t={t} handle onOpen={() => setPanelTask(t.id)} dragging={drag === t.id} onDragStart={() => setDrag(t.id)} onDragEnd={() => { setDrag(null); setOver(null) }} /></React.Fragment>)}{over?.zone === 'draft' && over.index >= draftShown.length && drag && slot}</div>
              : <div className="dropzone">{tx("Перетащите задачи из бэклога или нажмите «В спринт»")}</div>}
            {(draft.length > 0 || adding > 0) && <Load sum={draftSum} add={adding} velocity={velocity} unit={unit} byPerson={byPerson} b={b} />}
          </div>}
        </div>}
        <div className="onb-col" style={{ gap: 8 }}>
          <div className="onb-row" style={{ gap: 24 }}><b className="t-task">{tx("Бэклог ·")} {sprints ? pool.length : `${tasksWord(pool.length)} · ${sumEst(pool, b)} ${unit}`}</b><span className="t-body c-secondary">{tx("Порядок сверху вниз — что важнее")}</span></div>
          <Input value={quick} onChange={setQuick} placeholder={tx("+ Записать задачу: только название и Enter")} onEnter={create} onEscape={() => setQuick('')} hint={quickFocus ? tx("Enter — записать, Esc — отмена") : undefined} onFocus={() => setQuickFocus(true)} onBlur={() => setQuickFocus(false)} style={{ minHeight: 40 }} />
          {!pool.length && !quick ? <div className="empty"><span className="empty-ico" /><b className="t-title">{tx("Здесь будут задачи на потом")}</b><span className="t-body c-secondary">{tx("Записывайте всё, что нужно сделать потом: только название и Enter. Отсюда задачи уходят")} {sprints ? tx("в спринт") : tx("на доску")}.</span></div> :
            <div className="rows" onDragOver={overList('backlog')} onDrop={() => drop('backlog')}>
              {list.map((t, i) => <React.Fragment key={t.id}>{over?.zone === 'backlog' && over.index === i && drag && slot}<TaskRow b={b} t={t} handle={f.order === 'manual'} onOpen={() => setPanelTask(t.id)} showDue={!!t.due} actions={rowActions(t)} hoverActions dragging={drag === t.id} onDragStart={f.order === 'manual' ? () => setDrag(t.id) : undefined} onDragEnd={() => { setDrag(null); setOver(null) }} /></React.Fragment>)}
              {over?.zone === 'backlog' && over.index >= list.length && drag && slot}
              {!list.length && <span className="t-body c-secondary" style={{ padding: 12 }}>{tx("Под эти фильтры задач нет.")}</span>}
            </div>}
          {!sprints && pool.length > 0 && <span className="t-body-s c-secondary">{tx("Сверху то, что важнее. На доску задачу берут, когда освободились: так в работе не копится лишнее.")}</span>}
        </div>
      </div>
    </div>
    {pop?.k === 'dates' && ds && <SprintDates b={b} s={ds} anchor={pop.rect} onClose={() => setPop(null)} />}
    {finish && as && <FinishSprint b={b} onClose={() => setFinish(false)} />}
    {panelTask && <TaskPanel taskId={panelTask} onClose={() => setPanelTask(null)} />}
  </div>
}

// шкала нагрузки черновика: обычная скорость, сверх неё и то, что добавится
function Load({ sum, add, velocity, unit, byPerson, b }: { sum: number; add: number; velocity: number | null; unit: string; byPerson: Record<string, number>; b: Board }) {
  const v = velocity || Math.max(sum, 1); const max = Math.max(v, sum + add) * 1.12
  const pct = (x: number) => `${(x / max) * 100}%`
  const over = sum + add - v
  return <div className="load">
    <b className="t-task">{add ? `${sum} → ${Math.round((sum + add) * 10) / 10}` : sum}{velocity ? tx(" из {0}", velocity) : ''} {unit}</b>
    {/* без скорости не с чем сравнивать: полоса всегда была бы почти полной (BUG-M5) — показываем только сумму */}
    {velocity ? <div className="load-bar"><i className="norm" style={{ width: pct(Math.min(sum, v)) }} />{sum > v && <i className="over" style={{ left: pct(v), width: pct(sum - v) }} />}{add > 0 && <i className="add" style={{ left: pct(sum), width: pct(add) }} />}<i className="mark" style={{ left: pct(v) }} /></div> : null}
    <span className="t-body-s c-secondary">{velocity ? (over > 0 ? tx("+{0} {1} сверх обычного", Math.round(over * 10) / 10, unit) : tx("ещё {0} {1} до обычной скорости", Math.round(-over * 10) / 10, unit)) : tx("скорость появится после первого спринта")}{Object.entries(byPerson).map(([p, x]) => `  ·  ${p ? member(b, p)?.name : tx("без исп.")} ${Math.round(x * 10) / 10}`).join('')}</span>
  </div>
}

// D9 · даты спринта
function SprintDates({ b, s, anchor, onClose }: { b: Board; s: { id: string; num: number; start: string; end: string }; anchor: DOMRect; onClose: () => void }) {
  const { act } = useApp(); const [a, setA] = useState(s.start), [e, setE] = useState(s.end), [which, setWhich] = useState<'a' | 'e'>('a')
  const days = Math.round((parseDay(e).getTime() - parseDay(a).getTime()) / 86400000) + 1
  let work = 0; for (let d = parseDay(a); d <= parseDay(e); d.setDate(d.getDate() + 1)) if (d.getDay() % 6 !== 0) work++
  return <Popover anchor={anchor} onClose={onClose} width={340} pad>
    <div className="onb-col" style={{ gap: 12, padding: '10px 10px 6px' }}>
      <b className="t-task">{tx("Спринт")} {s.num}</b>
      <div className="onb-row" style={{ gap: 14 }}>
        <div className="fgroup" style={{ flex: 1 }}><span className="t-body-s c-secondary">{tx("Начало")}</span><button className={`field ${which === 'a' ? 'open' : ''}`} onClick={() => setWhich('a')}>{dayShort(a)} {parseDay(a).getFullYear()}</button></div>
        <div className="fgroup" style={{ flex: 1 }}><span className="t-body-s c-secondary">{tx("Конец")}</span><button className={`field ${which === 'e' ? 'open' : ''}`} onClick={() => setWhich('e')}>{dayShort(e)} {parseDay(e).getFullYear()}</button></div>
      </div>
      <Calendar value={which === 'a' ? a : e} range={[a, e]} onPick={(d) => { if (which === 'a') { const len = Math.round((parseDay(e).getTime() - parseDay(a).getTime()) / 86400000); setA(d); setE(addDays(d, Math.max(0, len))); setWhich('e') } else if (d >= a) setE(d) }} />
      <span className="t-body-s c-secondary">{days === b.params.sprintDays ? tx("{0} {1}, как в параметрах доски.", Math.round(days / 7), plural(Math.round(days / 7), tx("неделя"), tx("недели"), tx("недель"))) : tx("{0} {1}, в параметрах доски — {2}.", days, plural(days, tx("день"), tx("дня"), tx("дней")), b.params.sprintDays)} {work} {plural(work, tx("рабочий день"), tx("рабочих дня"), tx("рабочих дней"))}.</span>
      <div className="onb-row" style={{ gap: 8, justifyContent: 'flex-end' }}><Button type="Secondary" onClick={onClose}>{tx("Отмена")}</Button><Button onClick={() => { act('sprint.set', { id: s.id, start: a, end: e }, null); onClose() }}>{tx("Готово")}</Button></div>
    </div>
  </Popover>
}

// D4 · завершить спринт
function FinishSprint({ b, onClose }: { b: Board; onClose: () => void }) {
  const { act, say, go } = useApp()
  const as = activeSprint(b)!, ds = draftSprint(b)
  const tasks = b.tasks.filter((t) => t.sprint === as.id && t.where === 'board')
  const done = tasks.filter((t) => t.column === finalCol(b)); const left = tasks.filter((t) => t.column !== finalCol(b))
  const [carry, setCarry] = useState<'next' | 'backlog'>(ds ? 'next' : 'backlog'), [startNext, setStartNext] = useState(!!ds)
  const draftN = ds ? b.tasks.filter((t) => t.sprint === ds.id && t.where === 'backlog').length : 0
  const go2 = async () => {
    await act('sprint.finish', { id: as.id, next: ds?.id, carry }, null)
    if (ds && startNext) { const sd = startDates(ds); await act('sprint.start', { id: ds.id, ...sd }, null); await act('sprint.create', { num: ds.num + 1, start: addDays(sd.end, 1), end: addDays(sd.end, b.params.sprintDays) }, null); say(tx("Спринт {0} начат · коллеги получат, когда будут в сети", ds.num)); go('board') }
    else { if (!ds) await act('sprint.create', { num: as.num + 1, start: addDays(today(), 0), end: addDays(today(), b.params.sprintDays - 1) }, null); say(tx("Спринт {0} завершён", as.num)) }
    onClose()
  }
  return <Dialog title={tx("Завершить спринт {0}", as.num)} wide onClose={onClose} actions={<><Button onClick={go2} style={{ flex: 1 }}>{ds && startNext ? tx("Завершить и начать спринт {0}", ds.num) : tx("Завершить спринт")}</Button><Button type="Ghost" onClick={onClose}>{tx("Отмена")}</Button></>}>
    <div className="note-box"><b className="t-task">{tx("Готово")} {done.length} {tx("из")} {tasksWord(tasks.length)}</b></div>
    {left.length > 0 && <>
      <span className="t-task">{left.length} {plural(left.length, tx("задача не закончена"), tx("задачи не закончены"), tx("задач не закончено"))}: {left.slice(0, 6).map((t) => t.num).join(', ')}</span>
      <div className="onb-col" style={{ gap: 8 }}>
        {ds && <div className="onb-col" style={{ gap: 2 }}><Radio on={carry === 'next'} onChange={() => setCarry('next')} label={<span className="t-task">{tx("Перенести в спринт")} {ds.num}</span>} /><span className="t-body-s c-secondary" style={{ paddingLeft: 24 }}>{tx("Останутся у тех же исполнителей")}</span></div>}
        <div className="onb-col" style={{ gap: 2 }}><Radio on={carry === 'backlog'} onChange={() => setCarry('backlog')} label={<span className="t-task">{tx("Вернуть в бэклог")}</span>} /><span className="t-body-s c-secondary" style={{ paddingLeft: 24 }}>{tx("Встанут наверх списка")}</span></div>
      </div>
    </>}
    {ds && <Checkbox on={startNext} onChange={setStartNext} label={<span className="t-body">{tx("Сразу начать спринт")} {ds.num}: {tasksWord(draftN)} {tx("из черновика")}{carry === 'next' && left.length ? tx(" и {0} {1}", left.length, plural(left.length, tx("перенесённая"), tx("перенесённые"), tx("перенесённых"))) : ''}</span>} />}
    <span className="t-body-s c-secondary">{tx("Завершённые задачи уйдут с доски и останутся в поиске и истории.")}</span>
  </Dialog>
}
