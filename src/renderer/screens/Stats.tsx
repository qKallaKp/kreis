// E · Статистика: E1, E2, E4, E7, E16, E11–E15; F3, F11, F28, F29, I8
import { tx } from '../i18n'
import React, { useMemo, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Button, Segment, Metric, Popover, Checkbox, Dialog, Avatar } from '../ds/ds'
import { useApp } from '../App'
import { type Board, type Task, type JOp, k, instr, estVal, unitShort, member, activeMembers, finalCol, parseDay, isoDay, addDays, today, dayShort, plural, tasksWord, ago, nameOf, pad } from '../lib'

const DAY = 86400000
const days = (ms: number) => Math.round((ms / DAY) * 10) / 10
const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
const fmtDays = (n: number | null) => (n === null ? '—' : `${fmt(n)} ${plural(Math.round(n), tx("день"), tx("дня"), tx("дней"))}`)
const rangeText = (a: string, b: string) => { const x = parseDay(a), y = parseDay(b); return x.getMonth() === y.getMonth() ? `${x.getDate()}–${dayShort(b)}` : `${dayShort(a)} – ${dayShort(b)}` }

// история перемещений по задачам из журнала
function moves(journal: JOp[], b: Board) {
  const final = finalCol(b), first = b.columns[0]?.id
  const m: Record<string, { start?: number; done?: number; cols: { col: string; ts: number }[] }> = {}
  for (const o of journal) {
    if (o.type === 'task.create') m[o.data.id] = { cols: [{ col: o.data.column || first, ts: o.ts }] }
    if (o.type === 'task.set' && o.data.field === 'column' && m[o.data.id]) {
      const r = m[o.data.id]; r.cols.push({ col: o.data.value, ts: o.ts })
      if (o.data.value !== first && !r.start) r.start = o.ts
      r.done = o.data.value === final ? o.ts : undefined
    }
  }
  return m
}

export function StatsView() {
  const { board: b } = useApp()
  const [mode, setMode] = useState<'est' | 'count'>('est')
  const [exp, setExp] = useState(false)
  const mine = b.exports.filter((e) => e.by === (window as any).__me)
  return <div className="screen">
    <div className="shead"><h1>{tx("Статистика")}</h1><span className="grow" />
      <Button type="Secondary" onClick={() => setExp(true)}>{tx("Выгрузить отчёт")}</Button>
      <Segment tall value={mode} onChange={setMode} items={[{ v: 'est', label: b.params.unit === 'sp' ? tx("Сторипоинты") : tx("Часы") }, { v: 'count', label: tx("Задачи") }]} />
      <span id="stats-slot" style={{ display: 'contents' }} />
    </div>
    <div className="scroll-content"><div className="content" style={{ gap: 16 }}>
      <ExportStatus />
      {b.params.sprints ? <SprintStats mode={mode} /> : <FlowStats mode={mode} />}
    </div></div>
    {exp && <ExportDialog onClose={() => setExp(false)} />}
    <ExportApprovals />
  </div>
}

// ---------- спринты ----------
function SprintStats({ mode }: { mode: 'est' | 'count' }) {
  const { board: b, journal, go } = useApp()
  const sprints = b.sprints.filter((s) => s.state !== 'draft')
  const [sel, setSel] = useState<string | 'summary'>(sprints.find((s) => s.state === 'active')?.id || sprints.at(-1)?.id || 'summary')
  const [pick, setPick] = useState<DOMRect | null>(null)
  const unit = mode === 'count' ? tx("задач") : unitShort(b.params.unit)
  const val = (t: Task) => (mode === 'count' ? 1 : estVal(t.estimate, b.params.unit, b.params.rate) || 0)
  const mv = useMemo(() => moves(journal, b), [journal])
  const sprintTasks = (id: string) => { const sp = b.sprints.find((x) => x.id === id); return sp?.taskIds ? b.tasks.filter((t) => sp.taskIds!.includes(t.id)) : b.tasks.filter((t) => t.sprint === id && (t.where === 'board' || t.where === 'done')) }
  const anyEst = b.tasks.some((t) => t.estimate)
  if (!sprints.length || (mode === 'est' && !anyEst)) return <div className="empty" style={{ marginTop: 80 }}>
    <b className="t-title">{tx("Статистика появится после первого спринта")}</b>
    <span className="t-body c-secondary">{tx("Чтобы считать сгорание, у задач нужна оценка в")} {b.params.unit === 'sp' ? tx("сторипоинтах") : tx("часах")} {tx("и хотя бы один начатый спринт. Соберите черновик в бэклоге и начните спринт.")}</span>
    <Button onClick={() => go('backlog')}>{tx("Перейти в бэклог")}</Button>
  </div>
  const s = sprints.find((x) => x.id === sel)
  const fresh = activeMembers(b).filter((m) => !m.me && m.online).map((m) => m.name)
  const stale = activeMembers(b).filter((m) => !m.me && !m.online && m.lastSync && Date.now() - m.lastSync > DAY)
  const freshness = <span className="t-body-s c-secondary">{fresh.length ? tx("Сверено с {0} только что.", fresh.map(instr).join(tx(" и "))) : tx("Коллеги сейчас не в сети.")}{stale.length ? tx(" Правки {0} за последние {1} дн. могут быть ещё не учтены.", stale.map((m) => m.name).join(', '), Math.round((Date.now() - (stale[0].lastSync || 0)) / DAY)) : ''} {tx("Считается на этом компьютере по истории изменений.")}</span>
  const unitNote = b.params.unitChanges.length > 0 && <span className="t-body-s c-warning">{dayShort(isoDay(new Date(b.params.unitChanges.at(-1)!.ts)))} {tx("доска перешла на")} {b.params.unitChanges.at(-1)!.to === 'h' ? tx("часы") : tx("сторипоинты")}{tx(": прошлые цифры пересчитаны по курсу 1 сп =")} {b.params.rate} {tx("ч.")}</span>
  const picker = <Slot><Button type="Secondary" onClick={(e) => setPick((e.currentTarget as HTMLElement).getBoundingClientRect())}>{sel === 'summary' ? tx("Последние {0} {1}", Math.min(5, sprints.length), plural(Math.min(5, sprints.length), tx("спринт"), tx("спринта"), tx("спринтов"))) : tx("Спринт {0} · {1}", s?.num, s?.state === 'active' ? tx("идёт") : tx("завершён"))} ↓</Button>
    {pick && <Popover anchor={pick} onClose={() => setPick(null)} width={260} pad align="right">
      {[...sprints].reverse().map((x) => <button key={x.id} className={`mi ${x.id === sel ? 'on' : ''}`} onClick={() => { setSel(x.id); setPick(null) }}><span className="lbl">{tx("Спринт")} {x.num}</span><span className="t-body-s c-muted">{x.state === 'active' ? tx("идёт") : rangeText(x.start, x.end)}</span></button>)}
      <div className="pop-sep" /><button className={`mi ${sel === 'summary' ? 'on' : ''}`} onClick={() => { setSel('summary'); setPick(null) }}><span className="lbl">{tx("Итоги спринтов")}</span></button>
    </Popover>}</Slot>

  if (sel === 'summary' || !s) {
    const done = sprints.filter((x) => x.state === 'done').slice(-5)
    const rows = sprints.slice(-5).reverse().map((x) => {
      const ts = sprintTasks(x.id)
      const planned = mode === 'count' ? (x.plannedTasks ?? ts.length) : x.state === 'done' ? conv(x.planned || 0, b) : ts.reduce((a, t) => a + val(t), 0)
      const fin = mode === 'count' ? (x.state === 'done' ? x.doneTasks || 0 : ts.filter((t) => t.column === finalCol(b)).length) : x.state === 'done' ? conv(x.done || 0, b) : ts.filter((t) => t.column === finalCol(b)).reduce((a, t) => a + val(t), 0)
      const pct = planned ? Math.round((fin / planned) * 100) : 0
      return { x, planned, fin, pct, carried: x.carried ?? ts.filter((t) => t.column !== finalCol(b)).length, ok: x.state === 'active' ? tx("идёт") : pct >= b.params.successPct ? tx("успех") : tx("не успели") }
    })
    const ok = rows.filter((r) => r.ok === tx("успех")).length; const fin = rows.filter((r) => r.x.state === 'done')
    const avgVel = fin.length ? fin.reduce((a, r) => a + r.fin, 0) / fin.length : 0
    const avgCarry = fin.length ? fin.reduce((a, r) => a + r.carried, 0) / fin.length : 0
    const avgSize = (() => { const ts = b.tasks.filter((t) => t.estimate && t.sprint); return ts.length ? ts.reduce((a, t) => a + (estVal(t.estimate, b.params.unit, b.params.rate) || 0), 0) / ts.length : 0 })()
    return <>
      {freshness}{picker}
      {unitNote}
      <div className="metrics"><Metric accent name={tx("Закрыто в срок")} value={tx("{0} из {1}", ok, fin.length || rows.length)} note={tx("сделано от {0}% плана", b.params.successPct)} /><Metric name={tx("Средняя скорость")} value={`${fmt(avgVel)} ${unit}`} note={tx("за спринт")} /><Metric name={tx("Перенос")} value={`${fmt(avgCarry)}`} note={tx("задач уходит в следующий спринт")} /><Metric name={tx("Средний размер")} value={`${fmt(avgSize)} ${unitShort(b.params.unit)}`} note={tx("одной задачи")} /></div>
      <div className="box stable">
        <div className="st-row head"><span className="lbl">{tx("Спринт")}</span><span className="lbl">{tx("Даты")}</span><span className="lbl">{tx("План → сделано")}</span><span className="lbl">{tx("Выполнение")}</span><span className="lbl">{tx("Перенесено")}</span><span className="lbl">{tx("Итог")}</span></div>
        {rows.map((r) => <button key={r.x.id} className="st-row" onClick={() => setSel(r.x.id)}>
          <b className="t-task">{tx("Спринт")} {r.x.num}</b><span className="t-body">{rangeText(r.x.start, r.x.end)}</span><span className="t-body">{fmt(r.planned)} → {fmt(r.fin)} {unit}</span>
          <span className="onb-row" style={{ gap: 10 }}><span className="fill" style={{ width: 200, height: 10 }}><i style={{ width: `${Math.min(100, r.pct)}%`, background: r.x.state === 'active' ? 'var(--text-muted)' : 'var(--accent)' }} /></span><span className="t-body-s c-secondary">{r.pct}%</span></span>
          <span className="t-body">{r.carried ? tasksWord(r.carried) : '—'}</span><span className={`t-task ${r.ok === tx("не успели") ? 'c-danger' : ''}`}>{r.ok}</span>
        </button>)}
      </div>
      <span className="t-body-s c-secondary">{tx("Успех — сделано не меньше")} {b.params.successPct}{tx("% запланированного. Порог можно поменять в параметрах доски.")}</span>
    </>
  }

  // один спринт: сгорание, скорость, участники
  const ts = sprintTasks(s.id)
  const final = finalCol(b)
  const planned = mode === 'count' ? (s.plannedTasks ?? ts.length) : ts.reduce((a, t) => a + val(t), 0)
  const start = s.startedTs || parseDay(s.start).getTime(), end = parseDay(s.end).getTime() + DAY - 1
  const workdays: string[] = []; for (let d = parseDay(s.start); d.getTime() <= end; d.setDate(d.getDate() + 1)) if (d.getDay() % 6 !== 0) workdays.push(isoDay(d))
  const doneAt = (t: Task) => mv[t.id]?.done ?? (t.column === final ? t.doneTs : null)
  const nowTs = s.state === 'active' ? Date.now() : s.finishedTs || end
  const burned = ts.filter((t) => { const d = doneAt(t); return d && d <= nowTs }).reduce((a, t) => a + val(t), 0)
  const remainingAt = (day: string) => planned - ts.filter((t) => { const d = doneAt(t); return d && d <= parseDay(day).getTime() + DAY - 1 }).reduce((a, t) => a + val(t), 0)
  const todayIdx = Math.max(0, workdays.findIndex((d) => d >= today())); const passed = s.state === 'active' ? (workdays.indexOf(today()) >= 0 ? workdays.indexOf(today()) + 1 : workdays.filter((d) => d < today()).length) : workdays.length
  const fact = workdays.slice(0, Math.max(1, passed)).map(remainingAt)
  const doneTasks = ts.filter((t) => doneAt(t)); const inWork = ts.filter((t) => !doneAt(t) && t.column !== b.columns[0]?.id).length
  const cycle = doneTasks.map((t) => (doneAt(t)! - (mv[t.id]?.start || t.ts)) / DAY).filter((x) => x >= 0)
  const avgCycle = cycle.length ? cycle.reduce((a, x) => a + x, 0) / cycle.length : null
  const pace = passed ? burned / passed : 0; const left = planned - burned - pace * (workdays.length - passed)
  const vel = b.sprints.filter((x) => x.state !== 'draft').slice(-6).map((x) => { const t2 = sprintTasks(x.id); return { x, plan: mode === 'count' ? (x.plannedTasks ?? t2.length) : x.state === 'done' ? conv(x.planned || 0, b) : t2.reduce((a, t) => a + val(t), 0), done: mode === 'count' ? (x.state === 'done' ? x.doneTasks || 0 : t2.filter((t) => t.column === final).length) : x.state === 'done' ? conv(x.done || 0, b) : t2.filter((t) => t.column === final).reduce((a, t) => a + val(t), 0) } })
  const finished = vel.filter((v) => v.x.state === 'done'); const avgVel = finished.length ? finished.reduce((a, v) => a + v.done, 0) / finished.length : null
  const people = activeMembers(b).map((m) => { const mt = ts.filter((t) => t.assignee === m.peer); const md = mt.filter((t) => doneAt(t)); const c = md.map((t) => (doneAt(t)! - (mv[t.id]?.start || t.ts)) / DAY); return { m, burned: md.reduce((a, t) => a + val(t), 0), total: mt.reduce((a, t) => a + val(t), 0), dn: md.length, n: mt.length, avg: c.length ? c.reduce((a, x) => a + x, 0) / c.length : null, moved: s.state === 'done' ? mt.filter((t) => !doneAt(t)).length : 0 } }).filter((p) => p.n)
  return <>
    {freshness}{picker}
    {unitNote}
    <div className="metrics">
      <Metric accent name={tx("Сожжено")} value={tx("{0} из {1} {2}", fmt(burned), fmt(planned), unit)} note={`${planned ? Math.round((burned / planned) * 100) : 0}% · ${s.state === 'active' ? tx("идёт {0}-й день из {1}", passed, workdays.length) : tx("спринт завершён")}`} />
      <Metric name={tx("Задач закрыто")} value={tx("{0} из {1}", doneTasks.length, ts.length)} note={inWork ? tx("ещё {0} в работе", inWork) : tx("в работе пусто")} />
      <Metric name={tx("Время выполнения")} value={fmtDays(avgCycle)} note={tx("в среднем от старта до «Готово»")} />
      <Metric warn={s.state === 'active' && left > 0.05} name={tx("Прогноз")} value={s.state !== 'active' ? (burned >= planned ? tx("Успели") : tx("Не успели")) : left <= 0.05 ? tx("Успеваем") : tx("Не успеваем")} note={s.state !== 'active' ? tx("сделано {0}%", planned ? Math.round((burned / planned) * 100) : 0) : left <= 0.05 ? tx("в этом темпе всё закроем") : tx("в этом темпе останется ~{0} {1}", fmt(left), unit)} />
    </div>
    <div className="charts">
      <div className="box chart" style={{ flex: '620 1 0' }}><b className="t-task">{tx("Сгорание")} {mode === 'count' ? tx("задач") : b.params.unit === 'sp' ? tx("сторипоинтов") : tx("часов")}</b>
        <Burndown planned={planned} fact={fact} n={workdays.length} todayIdx={s.state === 'active' ? todayIdx : -1} />
        <span className="t-body-s c-secondary">{tx("— факт - - - идеал по оси X — рабочие дни спринта")}</span></div>
      <div className="box chart" style={{ flex: '376 1 0' }}><b className="t-task">{tx("Скорость по спринтам")}</b><span className="t-body-s c-secondary">{tx("план / сделано,")} {mode === 'count' ? tx("задачи") : b.params.unit === 'sp' ? tx("сторипоинты") : tx("часы")}</span>
        <Bars items={vel.map((v) => ({ label: tx("С{0}{1}", v.x.num, v.x.state === 'active' ? '*' : ''), plan: v.plan, done: v.done, muted: v.x.state === 'active' }))} />
        <span className="t-body-s c-secondary">{vel.some((v) => v.x.state === 'active') ? tx("* текущий спринт ещё идёт · ") : ''}{avgVel !== null ? tx("средняя скорость {0} {1}", fmt(avgVel), unit) : tx("средняя скорость появится после первого завершённого спринта")}</span></div>
    </div>
    <PeopleTable cols={[tx("Сожжено, {0}", unit), tx("Задач"), tx("Среднее время"), tx("Перенесено")]} rows={people.map((p) => [p.m, tx("{0} из {1}", fmt(p.burned), fmt(p.total)), tx("{0} из {1}", p.dn, p.n), fmtDays(p.avg), p.moved ? tasksWord(p.moved) : '—'])} />
  </>
}
function Slot({ children }: { children: React.ReactNode }) { const [el, setEl] = useState<HTMLElement | null>(null); useEffect(() => setEl(document.getElementById('stats-slot')), []); return el ? createPortal(children, el) : null }
const conv = (spVal: number, b: Board) => (b.params.unit === 'sp' ? spVal : spVal * b.params.rate)

function PeopleTable({ cols, rows }: { cols: string[]; rows: any[][] }) {
  if (!rows.length) return null
  return <div className="box ptable">
    <div className="pt-row head"><span className="lbl">{tx("Участник")}</span>{cols.map((c) => <span key={c} className="lbl">{c}</span>)}</div>
    {rows.map((r, i) => <div key={i} className="pt-row"><span className="onb-row" style={{ gap: 12 }}><Avatar m={r[0]} size={24} /><b className="t-task">{r[0].name}</b></span>{r.slice(1).map((c, j) => <span key={j} className="t-body">{c}</span>)}</div>)}
  </div>
}

function Burndown({ planned, fact, n, todayIdx }: { planned: number; fact: number[]; n: number; todayIdx: number }) {
  const W = 560, H = 230, L = 30, B = 22, max = Math.max(planned, ...fact, 1)
  const x = (i: number) => L + (i / Math.max(1, n - 1)) * (W - L - 10), y = (v: number) => 8 + (1 - v / max) * (H - B - 8)
  // целые деления без повторов: 6 → 0,2,4,6; 16 → 0,4,8,12,16
  const step = Math.max(1, Math.ceil(max / 4)), ticks: number[] = []; for (let t = 0; t <= max; t += step) ticks.push(t)
  return <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="svgchart" style={{ maxHeight: 340 }}>
    {ticks.map((t) => <g key={t}><line x1={L} x2={W - 10} y1={y(t)} y2={y(t)} stroke="var(--bg-selected)" /><text x={L - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
    {Array.from({ length: n }, (_, i) => <text key={i} x={x(i)} y={H - 4} textAnchor="middle">{i + 1}</text>)}
    <line x1={x(0)} y1={y(planned)} x2={x(n - 1)} y2={y(0)} stroke="var(--text-muted)" strokeWidth="1.5" strokeDasharray="5 4" />
    <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={fact.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
    {fact.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={3} fill="var(--accent)" />)}
    {todayIdx >= 0 && <g><line x1={x(todayIdx)} x2={x(todayIdx)} y1={4} y2={H - B} stroke="var(--text-primary)" /><text x={todayIdx > n * 0.8 ? x(todayIdx) - 4 : x(todayIdx) + 4} textAnchor={todayIdx > n * 0.8 ? 'end' : 'start'} y={14} className="lab">{tx("сегодня")}</text></g>}
  </svg>
}
function Bars({ items, avg, single }: { items: { label: string; plan?: number; done: number; muted?: boolean }[]; avg?: number; single?: boolean }) {
  const W = single ? 580 : 340, H = 220, B = 22, max = Math.max(1, ...items.map((i) => Math.max(i.plan || 0, i.done)))
  const step = (W - 20) / Math.max(1, items.length), y = (v: number) => H - B - (v / max) * (H - B - 14)
  return <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="svgchart" style={{ maxHeight: 340 }}>
    {items.map((it, i) => { const cx = 10 + step * i + step / 2; return <g key={i}>
      {it.plan !== undefined && <rect x={cx - 20} y={y(it.plan)} width={40} height={H - B - y(it.plan)} fill="none" stroke="var(--line-strong)" />}
      <rect x={cx - (it.plan !== undefined ? 14 : 20)} y={y(it.done)} width={it.plan !== undefined ? 28 : 40} height={Math.max(0, H - B - y(it.done))} fill={it.muted ? 'var(--text-muted)' : 'var(--accent)'} />
      {single && <text x={cx} y={y(it.done) - 4} textAnchor="middle">{fmt(it.done)}</text>}
      <text x={cx} y={H - 4} textAnchor="middle">{it.label}</text></g> })}
    {avg !== undefined && <line x1={10} x2={W - 10} y1={y(avg)} y2={y(avg)} stroke="var(--text-muted)" strokeDasharray="4 4" />}
  </svg>
}

// ---------- поток (без спринтов) ----------
function FlowStats({ mode }: { mode: 'est' | 'count' }) {
  const { board: b, journal, openTask } = useApp()
  const [weeks, setWeeks] = useState(8), [pick, setPick] = useState<DOMRect | null>(null)
  const unit = mode === 'count' ? tx("задач") : unitShort(b.params.unit)
  const val = (t: Task) => (mode === 'count' ? 1 : estVal(t.estimate, b.params.unit, b.params.rate) || 0)
  const mv = useMemo(() => moves(journal, b), [journal])
  const first = journal[0]?.ts || Date.now()
  if (Date.now() - first < 7 * DAY) return <div className="empty" style={{ marginTop: 80 }}>
    <b className="t-title">{tx("Цифры появятся через неделю работы")}</b>
    <span className="t-body c-secondary">{tx("Доске")} {Math.max(1, Math.round((Date.now() - first) / DAY))} {plural(Math.max(1, Math.round((Date.now() - first) / DAY)), tx("день"), tx("дня"), tx("дней"))}{tx(". Статистика потока считает, сколько сделано за неделю и сколько идёт задача — для этого нужна хотя бы одна полная неделя. Примерно")} {dayShort(isoDay(new Date(first + 7 * DAY)))} {tx("здесь будут первые графики.")}</span>
  </div>
  const final = finalCol(b)
  const weekStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() }
  const thisWeek = weekStart(Date.now())
  const buckets = Array.from({ length: weeks }, (_, i) => thisWeek - (weeks - 1 - i) * 7 * DAY)
  const done = b.tasks.map((t) => ({ t, d: mv[t.id]?.done ?? (t.column === final ? t.doneTs : null) })).filter((x) => x.d) as { t: Task; d: number }[]
  const perWeek = buckets.map((w) => done.filter((x) => x.d >= w && x.d < w + 7 * DAY).reduce((a, x) => a + val(x.t), 0))
  const avg = perWeek.slice(0, -1).reduce((a, x) => a + x, 0) / Math.max(1, weeks - 1)
  const inPeriod = done.filter((x) => x.d >= buckets[0])
  const cycles = inPeriod.map((x) => (x.d - (mv[x.t.id]?.start || x.t.ts)) / DAY).filter((x) => x >= 0)
  const avgCycle = cycles.length ? cycles.reduce((a, x) => a + x, 0) / cycles.length : null
  // обычное время в колонке
  const per: Record<string, number[]> = {}
  for (const r of Object.values(mv)) for (let i = 0; i < r.cols.length - 1; i++) (per[r.cols[i].col] ||= []).push((r.cols[i + 1].ts - r.cols[i].ts) / DAY)
  const typical = Object.fromEntries(Object.entries(per).map(([c, xs]) => [c, xs.reduce((a, x) => a + x, 0) / xs.length]))
  const stuck = b.tasks.filter((t) => t.where === 'board' && t.column !== final && t.column !== b.columns[0]?.id).map((t) => ({ t, dd: (Date.now() - t.columnSince) / DAY, norm: Math.max(1, typical[t.column] || 3) })).filter((x) => x.dd > x.norm * 1.5).sort((a, c) => c.dd - a.dd)
  const backlog = b.tasks.filter((t) => t.where === 'backlog'); const bsum = backlog.reduce((a, t) => a + val(t), 0)
  const weeksLeft = avg ? bsum / avg : null
  const people = activeMembers(b).map((m) => { const md = inPeriod.filter((x) => x.t.assignee === m.peer); const c = md.map((x) => (x.d - (mv[x.t.id]?.start || x.t.ts)) / DAY); return { m, sum: md.reduce((a, x) => a + val(x.t), 0), n: md.length, avg: c.length ? c.reduce((a, x) => a + x, 0) / c.length : null, now: b.tasks.filter((t) => t.assignee === m.peer && t.where === 'board' && t.column !== final && t.column !== b.columns[0]?.id).length } }).filter((p) => p.n || p.now)
  return <>
    <div className="onb-row" style={{ justifyContent: 'flex-end' }}><Button type="Secondary" onClick={(e) => setPick((e.currentTarget as HTMLElement).getBoundingClientRect())}>{tx("Последние")} {weeks} {plural(weeks, tx("неделя"), tx("недели"), tx("недель"))} ↓</Button>
      {pick && <Popover anchor={pick} onClose={() => setPick(null)} width={220} pad align="right">{[4, 8, 12, 26].map((w) => <button key={w} className={`mi ${w === weeks ? 'on' : ''}`} onClick={() => { setWeeks(w); setPick(null) }}><span className="lbl">{tx("Последние")} {w} {plural(w, tx("неделя"), tx("недели"), tx("недель"))}</span>{w === 8 && <span className="t-body-s c-muted">{tx("по умолчанию")}</span>}</button>)}</Popover>}</div>
    <div className="metrics">
      <Metric accent name={tx("Сделано за неделю")} value={`${fmt(perWeek.at(-1) || 0)} ${unit}`} note={tx("{0} · в среднем {1}", tasksWord(done.filter((x) => x.d >= thisWeek).length), fmt(avg))} />
      <Metric name={tx("Время выполнения")} value={fmtDays(avgCycle)} note={tx("от «{0}» до «{1}»", b.columns[1]?.title || tx("В работе"), b.columns.at(-1)?.title)} />
      <Metric name={tx("Застряли")} value={tasksWord(stuck.length)} note={tx("стоят дольше обычного")} />
      <Metric name={tx("Бэклог")} value={weeksLeft === null ? '—' : `≈ ${Math.ceil(weeksLeft)} ${plural(Math.ceil(weeksLeft), tx("неделя"), tx("недели"), tx("недель"))}`} note={tx("{0} {1} в текущем темпе", fmt(bsum), unit)} />
    </div>
    <div className="charts">
      <div className="box chart" style={{ flex: '620 1 0' }}><b className="t-task">{tx("Сделано по неделям")}</b><span className="t-body-s c-secondary">{mode === 'count' ? tx("задачи") : b.params.unit === 'sp' ? tx("сторипоинты") : tx("часы")} {tx("· пунктир — среднее")}</span>
        <Bars single avg={avg} items={buckets.map((w, i) => ({ label: i === weeks - 1 ? tx("эта") : dayShort(isoDay(new Date(w))), done: perWeek[i], muted: i === weeks - 1 }))} /></div>
      <div className="box chart" style={{ flex: '376 1 0', gap: 16 }}>
        <div className="onb-col" style={{ gap: 4 }}><b className="t-task">{tx("Застряли")}</b><span className="t-body-s c-secondary">{tx("дольше обычного в одной колонке")}</span></div>
        {stuck.length ? stuck.slice(0, 4).map(({ t, dd, norm }) => <button key={t.id} className="box stuck-item" onClick={() => openTask(t.id)}><span className="onb-col" style={{ gap: 2, flex: 1, minWidth: 0 }}><span className="t-body-s c-secondary">{t.num}</span><b className="t-task" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</b><span className="t-body-s">{b.columns.find((c) => c.id === t.column)?.title} {Math.floor(dd)} {plural(Math.floor(dd), tx("день"), tx("дня"), tx("дней"))} {tx("· обычно")} {Math.round(norm)}</span></span>{member(b, t.assignee) && <Avatar m={member(b, t.assignee)} size={24} />}</button>) : <span className="t-body c-secondary">{tx("Ничего не застряло.")}</span>}
        <span className="t-body-s c-secondary">{tx("«Обычно» — среднее время задач в этой колонке за")} {weeks} {plural(weeks, tx("неделю"), tx("недели"), tx("недель"))}.</span>
      </div>
    </div>
    <PeopleTable cols={[tx("Сделано за {0} {1}", weeks, plural(weeks, tx("неделю"), tx("недели"), tx("недель"))), tx("Задач"), tx("Среднее время"), tx("Сейчас в работе")]} rows={people.map((p) => [p.m, `${fmt(p.sum)} ${unit}`, String(p.n), fmtDays(p.avg), String(p.now)])} />
  </>
}

// ---------- выгрузка отчёта ----------
function ExportDialog({ onClose }: { onClose: () => void }) {
  const { board: b, act, say } = useApp()
  const sprints = b.sprints.filter((s) => s.state !== 'draft').reverse()
  const [sel, setSel] = useState<string[]>(sprints.slice(0, 2).map((s) => s.id))
  const [weeks, setWeeks] = useState(8)
  const [inc, setInc] = useState({ summary: true, tasks: true, comments: false })
  const full = b.myRights === 'full'
  const scope = b.params.sprints ? { sprints: sel, inc } : { weeks, inc }
  const admins = activeMembers(b).filter((m) => m.rights === 'full' && !m.me).map((m) => m.name)
  const go = async () => {
    await act('export.request', { scope }, null)
    if (full) { await saveReport(b, scope); onClose() } else { say(tx("Запрос ушёл всем, у кого полные права")); onClose() }
  }
  return <Dialog title={tx("Выгрузить отчёт")} wide onClose={onClose} actions={<><Button type="Secondary" onClick={onClose}>{tx("Отмена")}</Button><Button disabled={b.params.sprints && !sel.length} onClick={go} style={{ minWidth: 160 }}>{full ? tx("Сохранить PDF") : tx("Запросить")}</Button></>}>
    {b.params.sprints ? <div className="fgroup" style={{ gap: 4 }}><span className="t-body-s c-secondary">{tx("Спринты")}</span>
      {sprints.map((s) => <button key={s.id} className="exp-row" style={sel.includes(s.id) ? { background: 'var(--bg-app)' } : undefined} onClick={() => setSel(sel.includes(s.id) ? sel.filter((x) => x !== s.id) : [...sel, s.id])}><span className={`check ${sel.includes(s.id) ? 'on' : ''}`}><span className="box">{sel.includes(s.id) ? '✓' : ''}</span></span><b className="t-task">{tx("Спринт")} {s.num}</b><span className="t-body c-secondary">{s.state === 'active' ? tx("идёт · ") : ''}{rangeText(s.start, s.end)}</span></button>)}
      <span className="t-body-s c-secondary">{tx("Выбрано")} {sel.length} {plural(sel.length, tx("спринт"), tx("спринта"), tx("спринтов"))} {tx("· формат PDF")}</span></div> :
      <div className="fgroup" style={{ gap: 6 }}><span className="t-body-s c-secondary">{tx("Период")}</span><div className="onb-row" style={{ gap: 0 }}>{[4, 8, 12, 26].map((w) => <button key={w} className={`exp-seg ${w === weeks ? 'on' : ''}`} onClick={() => setWeeks(w)}>{w} {tx("нед.")}</button>)}</div><span className="t-body-s c-secondary">{tx("Последние")} {weeks} {plural(weeks, tx("неделя"), tx("недели"), tx("недель"))} {tx("· формат PDF")}</span></div>}
    <div className="fgroup" style={{ gap: 8 }}><span className="t-body-s c-secondary">{tx("Что войдёт")}</span>
      <Checkbox on={inc.summary} onChange={(v) => setInc({ ...inc, summary: v })} label={tx("Сводка и показатели")} />
      <Checkbox on={inc.tasks} onChange={(v) => setInc({ ...inc, tasks: v })} label={tx("Задачи с исполнителями и оценками")} />
      <Checkbox on={inc.comments} onChange={(v) => setInc({ ...inc, comments: v })} label={tx("Комментарии к задачам")} /></div>
    <span className="t-body-s c-secondary">{full ? tx("Выгрузка попадёт в журнал доски: кто, когда и за какой период.") : tx("У вас обычные права. Сохранить файл можно будет, когда {0} одобрит запрос.", admins.join(tx(" или ")) || tx("участник с полными правами"))}</span>
  </Dialog>
}

// E14 / E15 — что видит тот, кто запросил
function ExportStatus() {
  const { board: b, act } = useApp()
  const me = (window as any).__me
  const mine = b.exports.filter((e) => !e.scope?.backup && e.by === me && e.state !== 'pending' && e.decidedBy !== me && (e.decidedTs || 0) > Date.now() - 7 * DAY)
  const [hidden, setHidden] = useState<string[]>([])
  const pending = b.exports.filter((e) => !e.scope?.backup && e.by === me && e.state === 'pending')
  return <>
    {pending.map((e) => <div key={e.id} className="exp-note"><span className="t-body">{tx("Запрос на выгрузку отчёта ждёт одобрения у")} {activeMembers(b).filter((m) => m.rights === 'full').map((m) => m.name).join(tx(" или "))}.</span></div>)}
    {mine.filter((e) => !hidden.includes(e.id)).map((e) => <div key={e.id} className={`exp-note ${e.state === 'no' ? 'no' : 'ok'}`}>
      <span className="t-body">{e.state === 'ok' ? tx("{0} разрешил(а) выгрузку отчёта.", nameOf(b, e.decidedBy)) : tx("{0} отклонил(а) запрос на выгрузку. Повторить можно, но лучше сначала обсудить.", nameOf(b, e.decidedBy))}</span>
      <span className="grow" />{e.state === 'ok' && <Button onClick={() => saveReport(b, e.scope)}>{tx("Сохранить PDF")}</Button>}<Button type="Ghost" onClick={() => setHidden([...hidden, e.id])}>{tx("Скрыть")}</Button>
    </div>)}
  </>
}

// E13 — одобрить выгрузку (видят все с полными правами)
export function ExportApprovals() {
  const { board: b, act } = useApp()
  if (b.myRights !== 'full') return null
  const e = b.exports.find((x) => x.state === 'pending'); if (!e) return null
  const m = member(b, e.by)
  const what = e.scope?.backup ? tx("Резервная копия доски · все задачи и история") : e.scope?.sprints ? tx("Спринты {0} · PDF", e.scope.sprints.map((id: string) => b.sprints.find((s) => s.id === id)?.num).sort().join(tx(" и "))) : tx("Последние {0} недель · PDF", e.scope?.weeks)
  return <Dialog title={e.scope?.backup ? tx("{0} хочет сохранить копию доски", m?.name) : tx("{0} хочет выгрузить отчёт", m?.name)} onClose={() => {}} actions={<><Button style={{ flex: 1 }} onClick={() => act('export.decide', { id: e.id, ok: true }, null, tx("Выгрузка разрешена"))}>{tx("Разрешить")}</Button><Button type="Secondary" style={{ flex: 1 }} onClick={() => act('export.decide', { id: e.id, ok: false }, null, tx("Запрос отклонён"))}>{tx("Отклонить")}</Button></>}>
    <div className="onb-row" style={{ gap: 12 }}><Avatar m={m} size={32} /><div className="onb-col" style={{ gap: 0 }}><b className="t-task">{what}</b><span className="t-body-s c-secondary">{e.scope?.inc?.comments ? tx("с комментариями · ") : ''}{tx("запрос")} {ago(e.ts)}</span></div></div>
    <p className="txt">{tx("Хватает одного «Разрешить». Решение попадёт в журнал доски,")} {m?.name} {tx("узнает о нём, когда ваш компьютер с ним сверится.")}</p>
  </Dialog>
}

async function saveReport(b: Board, scope: any) {
  const esc = (s: string) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' } as any)[c])
  const unit = unitShort(b.params.unit)
  const sel = scope.sprints ? b.sprints.filter((s) => scope.sprints.includes(s.id)) : []
  const since = scope.weeks ? Date.now() - scope.weeks * 7 * DAY : 0
  const tasks = scope.sprints ? b.tasks.filter((t) => t.sprint && scope.sprints.includes(t.sprint)) : b.tasks.filter((t) => t.ts >= since || (t.doneTs || 0) >= since)
  const final = finalCol(b)
  const rows = tasks.map((t) => `<tr><td>${t.num}</td><td>${esc(t.title)}</td><td>${esc(nameOf(b, t.assignee))}</td><td>${estVal(t.estimate, b.params.unit, b.params.rate) ?? '—'}</td><td>${esc(t.where === 'done' ? tx("Готово") : b.columns.find((c) => c.id === t.column)?.title || '')}</td></tr>${scope.inc?.comments && t.comments.length ? `<tr><td></td><td colspan="4" class="c">${t.comments.map((c) => `<b>${esc(nameOf(b, c.author))}:</b> ${esc(c.text)}`).join('<br>')}</td></tr>` : ''}`).join('')
  const summary = scope.sprints ? sel.map((s) => { const ts = b.tasks.filter((t) => t.sprint === s.id); const plan = s.state === 'done' ? conv(s.planned || 0, b) : ts.reduce((a, t) => a + (estVal(t.estimate, b.params.unit, b.params.rate) || 0), 0); const done = s.state === 'done' ? conv(s.done || 0, b) : ts.filter((t) => t.column === final).reduce((a, t) => a + (estVal(t.estimate, b.params.unit, b.params.rate) || 0), 0); return tx("<tr><td>Спринт {0}</td><td>{1}</td><td>{2} → {3} {4}</td><td>{5}%</td></tr>", s.num, rangeText(s.start, s.end), fmt(plan), fmt(done), unit, plan ? Math.round((done / plan) * 100) : 0) }).join('')
    : tx("<tr><td>Сделано за период</td><td colspan=\"3\">{0} задач</td></tr>", tasks.filter((t) => t.column === final || t.where === 'done').length)
  const html = tx("<!doctype html><html><head><meta charset=\"utf-8\"><style>body{font:12px/1.5 'Segoe UI',Inter,sans-serif;color:#141414;margin:24px}h1{font:700 26px/1.2 'Segoe UI';margin:0 0 4px}h2{font:600 15px/1.3 'Segoe UI';margin:22px 0 8px}p{color:#5c5c58;margin:0}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #d2d2ce;padding:6px 8px;text-align:left;vertical-align:top}th{font:500 10px/14px monospace;text-transform:uppercase;color:#5c5c58}.c{color:#5c5c58;font-size:11px}.bar{height:3px;background:#e8461e;width:56px;margin-bottom:16px}</style></head><body>\n    <div class=\"bar\"></div><h1>{0} · отчёт</h1><p>{1} · сформирован {2}</p>\n    {3}\n    {4}\n    <p style=\"margin-top:24px\">Крайс · данные с этого компьютера на момент выгрузки.</p></body></html>", esc(b.name), scope.sprints ? tx("Спринты {0}", sel.map((s) => s.num).join(', ')) : tx("Последние {0} недель", scope.weeks), new Date().toLocaleString('ru-RU'), scope.inc?.summary ? tx("<h2>Сводка</h2><table>{0}</table>", summary) : '', scope.inc?.tasks ? tx("<h2>Задачи</h2><table><tr><th>Номер</th><th>Задача</th><th>Исполнитель</th><th>Оценка, {0}</th><th>Статус</th></tr>{1}</table>", unit, rows) : '')
  await k.savePdf(tx("{0} — отчёт {1}.pdf", b.name, today()).replace(/[\\/:*?"<>|«»]/g, ''), html)
}
