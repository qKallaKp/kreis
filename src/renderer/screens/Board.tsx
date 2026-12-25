// B · Доска: B1–B4, B6, B12–B18, F1, F6, F7, F12, F13, F22
import { tx } from '../i18n'
import React, { useMemo, useRef, useState } from 'react'
import { Button, ColumnHeader, Delivery, Avatar, Tag, Priority, SpecCell, MenuItem, Popover, Input, usePop } from '../ds/ds'
import { useApp, useMiddleOpen } from '../App'
import { type Board, type Task, boardTasks, boardTitle, member, activeMembers, stripeColor, labelOf, estText, dayDot, isLate, finalCol, byRank, backlogTasks, stuckDays, ago, plural, colName, activeSprint } from '../lib'
import { TaskPanel, PrioMenu, AssigneeMenu, DueMenu } from './TaskView'

type Mode = { kind: 'all' } | { kind: 'mine' } | { kind: 'member'; peer: string } | { kind: 'everything' }

// карточка задачи (Task card 135:83)
export function TaskCard({ b, t, onOpen, onMenu, dragging, onDragStart, onDragEnd, stuck }: { b: Board; t: Task; onOpen: () => void; onMenu?: (e: React.MouseEvent) => void; dragging?: boolean; onDragStart?: (e: React.DragEvent) => void; onDragEnd?: () => void; stuck?: number }) {
  const [who, setWho] = useState<DOMRect | null>(null)
  const a = member(b, t.assignee)
  const blocked = t.labels.includes('blocked'); const conflict = t.delivery.state === 'conflict'
  const stripe = stripeColor(b, t)
  const people = (t.delivery.state === 'conflict' ? t.delivery.who : t.delivery.missing || []).map((p) => member(b, p)!).filter(Boolean)
  const late = isLate(t.due) && t.column !== finalCol(b)
  const mid = useMiddleOpen(t.id)
  return <div {...mid} className={`card ${blocked ? 'blocked' : ''} ${conflict ? 'conflict' : ''} ${dragging ? 'dragging' : ''}`} draggable={!!onDragStart} onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen} onContextMenu={onMenu ? (e) => { e.preventDefault(); onMenu(e) } : undefined}>
    {stripe && <span className="stripe" style={{ '--c': stripe } as any} />}
    <div className="body">
      <div className="top"><span className="num">{t.num}</span><span className="who">{a ? <><Avatar m={a} /><span>{a.name}</span></> : <span>—</span>}</span></div>
      <div className="txt"><span className="title">{t.title}</span>{t.description && <span className="desc">{t.description}</span>}{t.blocked?.reason && <span className="reason">{tx("Стоит:")} {t.blocked.reason}</span>}</div>
      {t.labels.length > 0 && <div className="tags">{t.labels.slice(0, 3).map((l) => { const lb = labelOf(b, l); return lb && <Tag key={l} color={lb.color} label={lb.name} /> })}</div>}
      {!!stuck && <span className="stuck">{tx("Стоит в «")}{colName(b, t.column)}» {stuck} {plural(stuck, tx("день"), tx("дня"), tx("дней"))}</span>}
    </div>
    {t.delivery.state !== 'ok' && <Delivery state={t.delivery.state} people={people} onClick={people.length ? (e) => setWho((e.currentTarget as HTMLElement).getBoundingClientRect()) : undefined} />}
    <div className="specs">
      <SpecCell k={b.params.unit === 'sp' ? tx("СП") : tx("Ч")} v={estText(t.estimate, b, true)} />
      <SpecCell k={tx("Срок")} v={t.due ? dayDot(t.due) : '—'} alert={late} />
      <div className="spec"><Priority level={t.priority} wide /></div>
    </div>
    {who && <WhoPopup b={b} t={t} anchor={who} onClose={() => setWho(null)} />}
  </div>
}

// Поп-ап / Кто не получил
export function WhoPopup({ b, t, anchor, onClose }: { b: Board; t: Task; anchor: DOMRect; onClose: () => void }) {
  const ids = t.delivery.state === 'conflict' ? t.delivery.who || [] : t.delivery.missing || []
  return <Popover anchor={anchor} onClose={onClose} width={300} pad>
    <div className="whopop" onClick={(e) => e.stopPropagation()}>
      <span className="lbl">{t.delivery.state === 'conflict' ? tx("Меняли одновременно · {0}", ids.length) : tx("Не дошло · {0}", ids.length)}</span>
      {ids.map((p) => { const m = member(b, p); return m && <div key={p} className="who-row"><Avatar m={m} /><span className="t-body grow">{m.name}</span><span className="t-body-s c-muted">{m.online ? tx("в сети") : m.lastSync ? tx("не в сети {0}", ago(m.lastSync)) : tx("не в сети")}</span></div> })}
      <span className="t-body-s c-secondary">{t.delivery.state === 'conflict' ? tx("Откройте задачу, чтобы решить, какой вариант оставить.") : tx("Правка дойдёт сама, когда они появятся в сети. Компьютер можно выключать: правки уйдут при следующем запуске.")}</span>
    </div>
  </Popover>
}

// B4 · Меню карточки (правый клик)
export function CardMenu({ t, at, onClose, onOpen }: { t: Task; at: { x: number; y: number }; onClose: () => void; onOpen: () => void }) {
  const { board: b, act } = useApp()
  const [sub, setSub] = useState<null | { k: 'move' | 'assign' | 'due' | 'prio'; rect: DOMRect }>(null)
  const open = (k: 'move' | 'assign' | 'due' | 'prio') => (e: React.MouseEvent) => { e.stopPropagation(); setSub({ k, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() }) }
  const set = (field: string, value: any, prev: any, msg?: string) => { act('task.set', { id: t.id, field, value }, [{ type: 'task.set', data: { id: t.id, field, value: prev } }], msg); onClose() }
  return <Popover anchor={at} onClose={onClose} width={220} pad>
    <MenuItem label={tx("Перенести в…")} right="▸" state={sub?.k === 'move' ? 'Selected' : undefined} onClick={open('move')} />
    <MenuItem label={tx("Назначить")} right="▸" state={sub?.k === 'assign' ? 'Selected' : undefined} onClick={open('assign')} />
    <MenuItem label={tx("Срок")} right="▸" state={sub?.k === 'due' ? 'Selected' : undefined} onClick={open('due')} />
    <MenuItem label={tx("Приоритет")} right="▸" state={sub?.k === 'prio' ? 'Selected' : undefined} onClick={open('prio')} />
    <MenuItem label={tx("Открыть")} onClick={() => { onOpen(); onClose() }} />
    <MenuItem label={tx("В архив")} onClick={() => set('where', 'archive', t.where, tx("{0} убрана в архив", t.num))} />
    {sub?.k === 'move' && <Popover anchor={sub.rect} side="right" onClose={() => setSub(null)} width={200} pad>
      {b.columns.map((c) => <button key={c.id} className="mi" onClick={() => c.id !== t.column && set('column', c.id, t.column, `${t.num} → «${c.title}»`)}><span className="lbl">{c.id === t.column ? '✓  ' : '     '}{c.title}</span></button>)}
    </Popover>}
    {sub?.k === 'assign' && <AssigneeMenu b={b} value={t.assignee} anchor={sub.rect} side="right" onClose={() => setSub(null)} onPick={(p) => set('assignee', p, t.assignee, p ? `${t.num}: ${member(b, p)?.name}` : tx("{0}: без исполнителя", t.num))} />}
    {sub?.k === 'due' && <DueMenu value={t.due} anchor={sub.rect} side="right" onClose={() => setSub(null)} onPick={(d) => set('due', d, t.due, d ? tx("{0}: срок {1}", t.num, dayDot(d)) : tx("{0}: срок убран", t.num))} />}
    {sub?.k === 'prio' && <PrioMenu value={t.priority} anchor={sub.rect} side="right" onClose={() => setSub(null)} onPick={(p) => set('priority', p, t.priority, tx("{0}: приоритет изменён", t.num))} />}
  </Popover>
}

export function BoardView({ panelTask, setPanelTask }: { panelTask: string | null; setPanelTask: (id: string | null) => void }) {
  const { board: b, snap, act, invite, go, setSearchQuery, journal, say } = useApp()
  const [mode, setMode] = useState<Mode>({ kind: 'all' })
  const pop = usePop<'mode' | 'member'>()
  const [memberRect, setMemberRect] = useState<DOMRect | null>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<{ col: string; index: number } | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [menu, setMenu] = useState<{ t: Task; at: { x: number; y: number } } | null>(null)
  const [laterHidden, setLaterHidden] = useState(false)
  const me = snap.me.peer
  const sprints = b.params.sprints && !!activeSprint(b)

  // обычное время в колонке — для пометки «застряла» (режим без спринтов)
  const typical = useMemo(() => {
    const per: Record<string, number[]> = {}; const last: Record<string, { col: string; ts: number }> = {}
    for (const o of journal) {
      if (o.type === 'task.create') last[o.data.id] = { col: o.data.column || b.columns[0]?.id, ts: o.ts }
      if (o.type === 'task.set' && o.data.field === 'column' && last[o.data.id]) { const l = last[o.data.id]; (per[l.col] ||= []).push((o.ts - l.ts) / 86400000); last[o.data.id] = { col: o.data.value, ts: o.ts } }
    }
    return Object.fromEntries(Object.entries(per).map(([c, xs]) => [c, xs.reduce((a, x) => a + x, 0) / xs.length]))
  }, [journal])

  let tasks = boardTasks(b)
  if (mode.kind === 'mine') tasks = tasks.filter((t) => t.assignee === me)
  if (mode.kind === 'member') tasks = tasks.filter((t) => t.assignee === mode.peer)
  const sortCol = (list: Task[]) => [...list].sort(byRank)
  const modeLabel = mode.kind === 'mine' ? tx("только мои") : mode.kind === 'member' ? member(b, mode.peer)?.name || '' : mode.kind === 'everything' ? tx("вообще все") : sprints ? tx("весь спринт") : tx("все")
  const backlog = mode.kind === 'everything' ? backlogTasks(b) : []
  const empty = b.tasks.filter((t) => t.where === 'board' || t.where === 'backlog').length === 0
  const alone = activeMembers(b).length === 1

  const rankAt = (col: string, index: number, exclude: string) => {
    const list = sortCol(tasks.filter((t) => t.column === col && t.id !== exclude))
    const before = list[index - 1], after = list[index]
    if (!before && !after) return Date.now() / 1000
    if (!before) return after.rank - 1
    if (!after) return before.rank + 1
    return (before.rank + after.rank) / 2
  }
  const drop = async (col: string) => {
    const t = b.tasks.find((x) => x.id === drag); const idx = over?.col === col ? over.index : 1e9; setDrag(null); setOver(null); if (!t) return
    const undo: any[] = []
    if (t.where === 'backlog') { await act('task.set', { id: t.id, field: 'where', value: 'board' }, null); undo.push({ type: 'task.set', data: { id: t.id, field: 'where', value: 'backlog' } }) }
    if (t.column !== col) { await act('task.set', { id: t.id, field: 'column', value: col }, null); undo.unshift({ type: 'task.set', data: { id: t.id, field: 'column', value: t.column } }) }
    const r = rankAt(col, Math.min(idx, 1e6), t.id); if (r !== t.rank) { await act('task.set', { id: t.id, field: 'rank', value: r }, null); if (undo.length) undo.push({ type: 'task.set', data: { id: t.id, field: 'rank', value: t.rank } }) }
    if (undo.length) say(`${t.num} → «${colName(b, col)}»`, () => k2.actMany(b.id, undo))
  }
  const create = async (col: string) => {
    const tt = title.trim(); if (!tt) { setAdding(null); return }
    const list = sortCol(tasks.filter((t) => t.column === col))
    await act('task.create', { title: tt, column: col, where: 'board', rank: (list.at(-1)?.rank ?? Date.now() / 1000) + 1 }, null)
    setTitle('')
  }

  return <div className="screen">
    <div className="shead">
      <h1>{boardTitle(b)}</h1><span className="grow" />
      <button className="btn btn-secondary" onClick={pop.open('mode')}>{tx("Задачи:")} {modeLabel} ↓</button>
      <button className="field search" onClick={() => { setSearchQuery(''); go('search') }}><span className="val ph">{tx("Поиск задач")}</span></button>
      {b.myRights === 'full' && <Button onClick={invite}>{tx("Пригласить")}</Button>}
    </div>
    {pop.key === 'mode' && pop.rect && <Popover anchor={pop.rect} onClose={pop.close} width={300} pad>
      <MenuItem label={tx("Только мои")} right={mode.kind === 'mine' ? '✓' : ''} onClick={() => { setMode({ kind: 'mine' }); pop.close() }} />
      <MenuItem label={tx("Задачи участника")} right="▸" state={memberRect ? 'Selected' : undefined} onClick={(e) => setMemberRect((e.currentTarget as HTMLElement).getBoundingClientRect())} />
      <MenuItem label={sprints ? tx("Все задачи спринта") : tx("Все задачи на доске")} right={mode.kind === 'all' ? '✓' : ''} onClick={() => { setMode({ kind: 'all' }); pop.close() }} />
      {sprints && <MenuItem label={tx("Вообще все задачи")} right={mode.kind === 'everything' ? '✓' : ''} onClick={() => { setMode({ kind: 'everything' }); pop.close() }} />}
      {memberRect && <Popover anchor={memberRect} side="right" onClose={() => setMemberRect(null)} width={220} pad>
        {activeMembers(b).filter((m) => !m.me).concat(activeMembers(b).filter((m) => m.me)).map((m) => <button key={m.peer} className={`mi ${mode.kind === 'member' && mode.peer === m.peer ? 'on' : ''}`} onClick={() => { setMode(m.me ? { kind: 'mine' } : { kind: 'member', peer: m.peer }); setMemberRect(null); pop.close() }}><Avatar m={m} /><span className="lbl">{m.name}{m.me ? tx(" (вы)") : ''}</span></button>)}
      </Popover>}
    </Popover>}
    <div className="cols" onDragOver={(e) => { e.preventDefault(); const el = e.currentTarget, r = el.getBoundingClientRect(); if (e.clientX > r.right - 60) el.scrollLeft += 18; else if (e.clientX < r.left + 60) el.scrollLeft -= 18 }}
      onWheel={(e) => { // колесо над доской: если список колонки не прокручивается в эту сторону — листаем колонки вбок
        const el = e.currentTarget; if (el.scrollWidth <= el.clientWidth || e.shiftKey) return
        const list = (e.target as HTMLElement).closest('.col-list') as HTMLElement | null
        const canV = list && (e.deltaY > 0 ? list.scrollTop + list.clientHeight < list.scrollHeight - 1 : list.scrollTop > 0)
        if (!canV && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY }}>
      {mode.kind === 'everything' && <section className="col">
        <ColumnHeader title={tx("Бэклог")} count={backlog.length} />
        {backlog.slice(0, 6).map((t) => <TaskCard key={t.id} b={b} t={t} onOpen={() => setPanelTask(t.id)} onDragStart={() => setDrag(t.id)} onDragEnd={() => { setDrag(null); setOver(null) }} dragging={drag === t.id} />)}
        {backlog.length > 6 && <button className="t-body-s c-secondary" onClick={() => go('backlog')}>{tx("+ ещё")} {backlog.length - 6} {tx("в бэклоге")}</button>}
      </section>}
      {b.columns.map((c, ci) => {
        const list = sortCol(tasks.filter((t) => t.column === c.id))
        return <section key={c.id} className={`col ${over?.col === c.id ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); if (!drag) return; const cards = [...(e.currentTarget as HTMLElement).querySelectorAll('.card')]; let i = cards.findIndex((el) => e.clientY < el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2); if (i < 0) i = cards.length; if (over?.col !== c.id || over.index !== i) setOver({ col: c.id, index: i }) }} onDrop={() => drop(c.id)}>
          <ColumnHeader title={c.title} count={list.length} />
          <div className="col-list">
            {empty && ci === 0 && !adding && <div className="hint-card dash"><b className="t-task">{tx("Это первая задача")}</b><span className="t-body c-secondary">{tx("Перетащите её в «")}{b.columns[1]?.title}{tx("» или нажмите «+ Задача» ниже, чтобы добавить свою.")}</span></div>}
            {list.map((t, i) => <React.Fragment key={t.id}>
              {over?.col === c.id && over.index === i && drag && <div className="slot">{tx("Отпустите — задача встанет сюда")}</div>}
              <TaskCard b={b} t={t} stuck={!sprints ? stuckDays(b, t, typical) : 0} onOpen={() => setPanelTask(t.id)} onMenu={(e) => setMenu({ t, at: { x: e.clientX, y: e.clientY } })} dragging={drag === t.id} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDrag(t.id) }} onDragEnd={() => { setDrag(null); setOver(null) }} />
            </React.Fragment>)}
            {over?.col === c.id && over.index >= list.length && drag && <div className="slot">{tx("Отпустите — задача встанет сюда")}</div>}
            {adding === c.id ? <div className="newcard">
              <textarea autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tx("Название задачи")} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); create(c.id) } if (e.key === 'Escape') { setAdding(null); setTitle('') } }} onBlur={() => { if (!title.trim()) setAdding(null) }} />
              <span className="t-body-s c-muted">{tx("Enter — создать, Esc — отмена")}</span>
            </div> : <button className="addtask" onClick={() => { setAdding(c.id); setTitle('') }}>{tx("+ Задача")}</button>}
          </div>
        </section>
      })}
    </div>
    {empty && alone && !laterHidden && b.myRights === 'full' && <div className="invite-hint box">
      <div className="onb-col" style={{ gap: 8 }}><b className="t-task">{tx("Доска работает и без коллег")}</b><span className="t-body c-secondary">{tx("Чтобы работать вместе, пригласите их. Нужна общая сеть.")}</span></div>
      <div className="onb-row" style={{ gap: 16 }}><Button onClick={invite}>{tx("Пригласить")}</Button><Button type="Ghost" onClick={() => setLaterHidden(true)}>{tx("Позже")}</Button></div>
    </div>}
    {menu && <CardMenu t={menu.t} at={menu.at} onClose={() => setMenu(null)} onOpen={() => setPanelTask(menu.t.id)} />}
    {panelTask && <TaskPanel taskId={panelTask} onClose={() => setPanelTask(null)} />}
  </div>
}
const k2: any = (window as any).kreis
