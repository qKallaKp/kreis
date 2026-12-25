// E5–E10, E17–E20, F4, F19–F21 · Параметры доски
import React, { useState } from 'react'
import { Button, Input, ChoiceCard, Toggle, Dialog, LabelRow, Popover, Radio, Tag, tagVar } from '../ds/ds'
import { useApp } from '../App'
import { type Board, k, activeMembers, estVal, plural, tasksWord, addDays, today, activeSprint, draftSprint } from '../lib'

const COLOR_RU: Record<string, string> = { Blue: 'синяя', Amber: 'янтарная', Violet: 'фиолетовая', Green: 'зелёная', Teal: 'бирюзовая', Pink: 'розовая', Orange: 'оранжевая', Brown: 'коричневая' }

export function ParamsView() {
  const { board: b, act, say } = useApp()
  const full = b.myRights === 'full'
  const p = b.params
  const [name, setName] = useState(b.name)
  const [unitAsk, setUnitAsk] = useState(false)
  const [rate, setRate] = useState(String(p.rate))
  const [pop, setPop] = useState<null | { k: 'len' | 'pct'; rect: DOMRect }>(null)
  const [newCol, setNewCol] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null), [renameVal, setRenameVal] = useState('')
  const [delCol, setDelCol] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState<string | null>(null), [delLabel, setDelLabel] = useState<string | null>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const set = (key: string, value: any, extra: any = {}) => act('board.set', { key, value, ...extra }, null, 'Изменения уйдут всем участникам')
  const fulls = activeMembers(b).filter((m) => m.rights === 'full').map((m) => m.name)
  const count = (col: string) => b.tasks.filter((t) => t.where === 'board' && t.column === col).length
  const lcount = (id: string) => b.tasks.filter((t) => t.labels.includes(id) && t.where !== 'archive').length
  const weeks = Math.round(p.sprintDays / 7)
  const toggleSprints = (on: boolean) => { const s = today(); set('sprints', on, on ? { sprintStart: s, sprintEnd: addDays(s, p.sprintDays - 1) } : {}) }
  return <div className="screen">
    <div className="shead"><h1>Параметры_доски</h1></div>
    <div className="scroll-content"><div className="content" style={{ gap: 24, maxWidth: 968 }}>
      {!full && <div className="note-box"><b className="t-task">Менять параметры могут {fulls.join(' и ')}</b><span className="t-body-s c-secondary">У {fulls.length > 1 ? 'них' : 'него'} полные права. Если нужно что-то поменять, напишите {fulls.length > 1 ? 'им' : 'ему'}.</span></div>}
      <div className="params-grid">
        <div className="onb-col" style={{ gap: 24 }}>
          <div className="fgroup"><span className="t-body-s c-secondary">Название</span><Input value={name} onChange={setName} state={full ? undefined : 'Disabled'} onEnter={() => name.trim() && name !== b.name && set('name', name.trim())} onBlur={() => name.trim() && name !== b.name && set('name', name.trim())} style={{ minHeight: 40 }} /></div>
          <div className="onb-col" style={{ gap: 12 }}>
            <div className="fgroup" style={{ gap: 4 }}><span className="t-body-s c-secondary">Оценка задач</span>
              <div className="onb-row" style={{ gap: 8, opacity: full ? 1 : .45, pointerEvents: full ? undefined : 'none' }}><ChoiceCard title="Сторипоинты" note="условная сложность" on={p.unit === 'sp'} onClick={() => p.unit !== 'sp' && setUnitAsk(true)} /><ChoiceCard title="Часы" note="сколько уйдёт времени" on={p.unit === 'h'} onClick={() => p.unit !== 'h' && setUnitAsk(true)} /></div></div>
            <div className="note-box">
              <div className="onb-row" style={{ gap: 8 }}><b className="t-task">Курс пересчёта:  1 сп =</b>{full ? <input className="rate" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, ''))} onBlur={() => { const v = Number(rate.replace(',', '.')); if (v > 0 && v !== p.rate) set('rate', v); else setRate(String(p.rate)) }} /> : <b className="t-task">{p.rate}</b>}<b className="t-task">ч</b></div>
              <span className="t-body-s c-secondary">По нему переводим старые оценки при смене единицы, чтобы графики не прерывались.</span>
            </div>
          </div>
          {p.sprints && <>
            <div className="fgroup"><span className="t-body-s c-secondary">Успешный спринт</span><button className={`field ${pop?.k === 'pct' ? 'open' : ''}`} disabled={!full} onClick={(e) => setPop({ k: 'pct', rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })} style={{ minHeight: 40 }}><span className="val">Сделано не меньше {p.successPct}% плана</span>{full && <span className="arr">↓</span>}</button></div>
            <div className="fgroup"><span className="t-body-s c-secondary">Длина спринта</span><button className={`field ${pop?.k === 'len' ? 'open' : ''}`} disabled={!full} onClick={(e) => setPop({ k: 'len', rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })} style={{ minHeight: 40 }}><span className="val">{p.sprintDays % 7 === 0 ? `${weeks} ${plural(weeks, 'неделя', 'недели', 'недель')}` : `${p.sprintDays} ${plural(p.sprintDays, 'день', 'дня', 'дней')}`}</span>{full && <span className="arr">↓</span>}</button></div>
          </>}
          <div className="box toggle-row" style={{ opacity: full ? 1 : .45 }}><div className="onb-col" style={{ gap: 2 }}><b className="t-task">Спринты</b><span className="t-body-s c-secondary">{p.sprints ? 'Выключите, если работаете потоком' : 'Включите, если работаете отрезками по 1–2 недели. Задачи с доски никуда не денутся.'}</span></div><Toggle on={p.sprints} disabled={!full} onChange={toggleSprints} /></div>
          <span className="t-body-s c-secondary">Изменения параметров уходят всем участникам доски.</span>
        </div>
        <div className="onb-col" style={{ gap: 24, opacity: full ? 1 : .45, pointerEvents: full ? undefined : 'none' }}>
          <div className="onb-col" style={{ gap: 8 }}>
            <span className="t-body-s c-secondary">Колонки</span>
            {b.columns.map((c, i) => { const last = i === b.columns.length - 1; return <div key={c.id} className={`pcol box ${drag === c.id ? 'dragging' : ''}`} draggable={!last && renaming !== c.id} onDragStart={() => setDrag(c.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && drag !== c.id) act('column.move', { id: drag, index: last ? i - 1 : i }, null); setDrag(null) }}>
              <span className="grip" style={{ visibility: last ? 'hidden' : undefined }}><i /><i /><i /></span>
              {renaming === c.id ? <input className="pcol-in" autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onBlur={() => { if (renameVal.trim() && renameVal !== c.title) act('column.rename', { id: c.id, title: renameVal.trim() }, null); setRenaming(null) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null) }} />
                : <button className="t-body pcol-name" onClick={() => { setRenaming(c.id); setRenameVal(c.title) }}>{c.title}</button>}
              <span className="t-body-s c-secondary">{tasksWord(count(c.id))}</span>
              {last ? <span className="pcol-mark">завершающая</span> : null}
              <button className="pcol-x" disabled={last || b.columns.length <= 2} title={last ? 'Завершающую колонку удалить нельзя' : undefined} onClick={() => count(c.id) ? setDelCol(c.id) : act('column.delete', { id: c.id, moveTo: b.columns[0].id === c.id ? b.columns[1].id : b.columns[0].id }, null, `Колонка «${c.title}» удалена`)}>×</button>
            </div> })}
            {newCol !== null ? <div className="pcol box" style={{ boxShadow: 'inset 0 0 0 2px var(--accent)' }}><span className="grip"><i /><i /><i /></span><input className="pcol-in" autoFocus value={newCol} placeholder="Название колонки" onChange={(e) => setNewCol(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newCol.trim()) { act('column.add', { id: 'c' + Date.now().toString(36), title: newCol.trim(), index: b.columns.length - 1 }, null); setNewCol(null) } if (e.key === 'Escape') setNewCol(null) }} onBlur={() => !newCol.trim() && setNewCol(null)} /><span className="t-body-s c-muted">Enter — сохранить</span></div>
              : <button className="addcol" onClick={() => setNewCol('')}>+ Добавить колонку</button>}
            <span className="t-body-s c-secondary">Перетащите, чтобы поменять порядок. Новая колонка встаёт перед завершающей. Задачи в завершающей колонке считаются сделанными.</span>
          </div>
          <div className="onb-col" style={{ gap: 8 }}>
            <span className="t-body-s c-secondary">Метки</span>
            <div className="onb-col" style={{ gap: 0 }}>
              {b.labels.map((l) => editLabel === l.id ? <LabelEdit key={l.id} b={b} id={l.id} onDone={() => setEditLabel(null)} /> :
                <LabelRow key={l.id} color={l.color} name={l.name} count={l.builtin ? `встроенная · ${lcount(l.id)}` : tasksWord(lcount(l.id))} onClick={l.builtin ? undefined : () => setEditLabel(l.id)} onDelete={l.builtin ? undefined : () => setDelLabel(l.id)} />)}
            </div>
            <span className="t-body-s c-secondary">Новые метки создают прямо в задаче. Переименовать — нажать на метку. «Заблокировано» удалить нельзя.</span>
          </div>
        </div>
      </div>
    </div></div>
    {pop?.k === 'len' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={440} pad>
      <div className="pop-foot" style={{ padding: '6px 10px' }}>Длина по умолчанию для новых спринтов. Даты конкретного спринта можно поменять в бэклоге.</div>
      {[7, 14, 21, 28].map((d) => <button key={d} className={`mi ${d === p.sprintDays ? 'on' : ''}`} onClick={() => { set('sprintDays', d); setPop(null) }}><span className="lbl">{d / 7} {plural(d / 7, 'неделя', 'недели', 'недель')}</span>{d === p.sprintDays && <span className="right">✓</span>}</button>)}
    </Popover>}
    {pop?.k === 'pct' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={440} pad>
      <div className="pop-foot" style={{ padding: '6px 10px' }}>С какого выполнения спринт считается успешным в итогах и статистике.</div>
      {[100, 90, 80, 70].map((x) => <button key={x} className={`mi ${x === p.successPct ? 'on' : ''}`} onClick={() => { set('successPct', x); setPop(null) }}><span className="lbl">Сделано не меньше {x}% плана</span>{x === p.successPct && <span className="right">✓</span>}</button>)}
    </Popover>}
    {unitAsk && <UnitDialog b={b} onClose={() => setUnitAsk(false)} />}
    {delCol && (() => { const c = b.columns.find((x) => x.id === delCol)!; return <DeleteColumn b={b} id={delCol} onClose={() => setDelCol(null)} /> })()}
    {delLabel && (() => { const l = b.labels.find((x) => x.id === delLabel)!; const n = lcount(l.id); return <Dialog title={`Удалить метку «${l.name}»?`} onClose={() => setDelLabel(null)} text={`Метка снимется с ${tasksWord(n)}${n ? `, у них пропадёт ${COLOR_RU[l.color] || ''} полоса` : ''}. Сами задачи и история останутся.`} actions={<><Button type="Secondary" onClick={() => setDelLabel(null)}>Отмена</Button><Button type="Danger" onClick={() => { act('label.delete', { id: l.id }, null, `Метка «${l.name}» удалена`); setDelLabel(null) }}>Удалить</Button></>} /> })()}
  </div>
}

// E20 · изменить метку
function LabelEdit({ b, id, onDone }: { b: Board; id: string; onDone: () => void }) {
  const { act } = useApp(); const l = b.labels.find((x) => x.id === id)!
  const [name, setName] = useState(l.name), [color, setColor] = useState(l.color)
  const save = () => { if (name.trim() && (name !== l.name || color !== l.color)) act('label.set', { id, name: name.trim(), color }, null); onDone() }
  return <div className="label-edit">
    <Input value={name} onChange={setName} autoFocus onEnter={save} onEscape={onDone} />
    <div className="onb-row" style={{ justifyContent: 'space-between' }}>
      <div className="swatches">{['Blue', 'Amber', 'Violet', 'Green', 'Pink', 'Teal', 'Orange', 'Brown'].map((c) => <button key={c} className={`sw ${c === color ? 'on' : ''}`} style={{ background: tagVar(c) }} onClick={() => setColor(c)} />)}</div>
      <div className="onb-row" style={{ gap: 8 }}><Button type="Ghost" onClick={onDone}>Отмена</Button><Button onClick={save}>Сохранить</Button></div>
    </div>
  </div>
}

// E6 · сменить единицу
function UnitDialog({ b, onClose }: { b: Board; onClose: () => void }) {
  const { act } = useApp()
  const to = b.params.unit === 'sp' ? 'h' : 'sp'; const r = b.params.rate
  const sample = b.tasks.filter((t) => t.estimate && t.where !== 'archive').slice(0, 1)[0]
  const a = activeSprint(b) || b.sprints.filter((s) => s.state === 'done').at(-1)
  const conv = (v: number) => (to === 'h' ? Math.round(v * r * 10) / 10 : Math.round((v / r) * 10) / 10)
  const u = (x: 'sp' | 'h') => (x === 'sp' ? 'сп' : 'ч')
  const planNow = a ? b.tasks.filter((t) => t.sprint === a.id).reduce((s, t) => s + (estVal(t.estimate, b.params.unit, r) || 0), 0) : 0
  return <Dialog title={`Перевести доску на ${to === 'h' ? 'часы' : 'сторипоинты'}?`} wide onClose={onClose} text={`Все оценки пересчитаются по курсу 1 сп = ${r} ч. Прошлые спринты тоже — линия графиков не прервётся, а над ними появится отметка о смене.`} actions={<><Button type="Secondary" onClick={onClose}>Отмена</Button><Button onClick={() => { act('board.set', { key: 'unit', value: to }, null, `Доска переведена на ${to === 'h' ? 'часы' : 'сторипоинты'}`); onClose() }}>Перевести на {to === 'h' ? 'часы' : 'сторипоинты'}</Button></>}>
    <div className="note-box">
      {sample && <div className="onb-row" style={{ justifyContent: 'space-between' }}><span className="t-body">{sample.num} {sample.title.slice(0, 28)}</span><b className="t-task">{estVal(sample.estimate, b.params.unit, r)} {u(b.params.unit)} → {conv(estVal(sample.estimate, b.params.unit, r)!)} {u(to)}</b></div>}
      {a && <div className="onb-row" style={{ justifyContent: 'space-between' }}><span className="t-body">Спринт {a.num}, план</span><b className="t-task">{Math.round(planNow * 10) / 10} {u(b.params.unit)} → {conv(planNow)} {u(to)}</b></div>}
      <span className="t-body-s c-secondary">История изменений сохранится. Вернуть единицу можно в любой момент.</span>
    </div>
  </Dialog>
}

// E9 · удалить колонку с задачами
function DeleteColumn({ b, id, onClose }: { b: Board; id: string; onClose: () => void }) {
  const { act } = useApp(); const c = b.columns.find((x) => x.id === id)!
  const others = b.columns.filter((x) => x.id !== id)
  const [to, setTo] = useState(others[0].id)
  const n = b.tasks.filter((t) => t.where === 'board' && t.column === id).length
  return <Dialog title={`Удалить колонку «${c.title}»?`} wide onClose={onClose} text={`В ней ${tasksWord(n)}. Куда их перенести?`} actions={<><Button type="Secondary" onClick={onClose}>Отмена</Button><Button type="Danger" onClick={() => { act('column.delete', { id, moveTo: to }, null, `Колонка «${c.title}» удалена`); onClose() }}>Удалить</Button></>}>
    <div className="onb-col" style={{ gap: 10 }}>{others.map((o) => <Radio key={o.id} on={to === o.id} onChange={() => setTo(o.id)} label={<span className="t-body">В «{o.title}»</span>} />)}</div>
    <span className="t-body-s c-secondary">Изменение уйдёт всем участникам. У коллег не в сети колонка исчезнет, когда они сверятся, — задачи переедут туда же.</span>
  </Dialog>
}
