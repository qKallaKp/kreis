// E5–E10, E17–E20, F4, F19–F21 · Параметры доски
import { tx, getLang } from '../i18n'
import { UpdateSettings } from './Update'
import React, { useState } from 'react'
import { Button, Input, ChoiceCard, Toggle, Dialog, LabelRow, Popover, Radio, Tag, tagVar, Segment } from '../ds/ds'
import { useApp } from '../App'
import { type Board, k, activeMembers, nameOf, estVal, plural, tasksWord, addDays, today, activeSprint, draftSprint , isMac } from '../lib'

const COLOR_RU: Record<string, string> = { Blue: tx("синяя"), Amber: tx("янтарная"), Violet: tx("фиолетовая"), Green: tx("зелёная"), Teal: tx("бирюзовая"), Pink: tx("розовая"), Orange: tx("оранжевая"), Brown: tx("коричневая") }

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
  const set = (key: string, value: any, extra: any = {}) => act('board.set', { key, value, ...extra }, null, tx("Изменения уйдут всем участникам"))
  const fulls = activeMembers(b).filter((m) => m.rights === 'full').map((m) => m.name)
  const count = (col: string) => b.tasks.filter((t) => t.where === 'board' && t.column === col).length
  const lcount = (id: string) => b.tasks.filter((t) => t.labels.includes(id) && t.where !== 'archive').length
  const weeks = Math.round(p.sprintDays / 7)
  const toggleSprints = (on: boolean) => { const s = today(); set('sprints', on, on ? { sprintStart: s, sprintEnd: addDays(s, p.sprintDays - 1) } : {}) }
  return <div className="screen">
    <div className="shead"><h1>{tx("Параметры_доски")}</h1></div>
    <div className="scroll-content"><div className="content" style={{ gap: 24, maxWidth: 968 }}>
      <LocalSettings />
      {!full && <div className="note-box"><b className="t-task">{tx("Менять параметры могут")} {fulls.join(tx(" и "))}</b><span className="t-body-s c-secondary">{tx("У")} {fulls.length > 1 ? tx("них") : tx("него")} {tx("полные права. Если нужно что-то поменять, напишите")} {fulls.length > 1 ? tx("им") : tx("ему")}.</span></div>}
      <div className="params-grid">
        <div className="onb-col" style={{ gap: 24 }}>
          <div className="fgroup"><span className="t-body-s c-secondary">{tx("Название")}</span><Input value={name} onChange={setName} state={full ? undefined : 'Disabled'} onEnter={() => name.trim() && name !== b.name && set('name', name.trim())} onBlur={() => name.trim() && name !== b.name && set('name', name.trim())} style={{ minHeight: 40 }} /></div>
          <div className="onb-col" style={{ gap: 12 }}>
            <div className="fgroup" style={{ gap: 4 }}><span className="t-body-s c-secondary">{tx("Оценка задач")}</span>
              <div className="onb-row" style={{ gap: 8, opacity: full ? 1 : .45, pointerEvents: full ? undefined : 'none' }}><ChoiceCard title={tx("Сторипоинты")} note={tx("условная сложность")} on={p.unit === 'sp'} onClick={() => p.unit !== 'sp' && setUnitAsk(true)} /><ChoiceCard title={tx("Часы")} note={tx("сколько уйдёт времени")} on={p.unit === 'h'} onClick={() => p.unit !== 'h' && setUnitAsk(true)} /></div></div>
            <div className="note-box">
              <div className="onb-row" style={{ gap: 8 }}><b className="t-task">{tx("Курс пересчёта: 1 сп =")}</b>{full ? <input className="rate" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, ''))} onBlur={() => { const v = Number(rate.replace(',', '.')); if (v > 0 && v !== p.rate) set('rate', v); else setRate(String(p.rate)) }} /> : <b className="t-task">{p.rate}</b>}<b className="t-task">{tx("ч")}</b></div>
              <span className="t-body-s c-secondary">{tx("По нему переводим старые оценки при смене единицы, чтобы графики не прерывались.")}</span>
            </div>
          </div>
          {p.sprints && <>
            <div className="fgroup"><span className="t-body-s c-secondary">{tx("Успешный спринт")}</span><button className={`field ${pop?.k === 'pct' ? 'open' : ''}`} disabled={!full} onClick={(e) => setPop({ k: 'pct', rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })} style={{ minHeight: 40 }}><span className="val">{tx("Сделано не меньше")} {p.successPct}{tx("% плана")}</span>{full && <span className="arr">↓</span>}</button></div>
            <div className="fgroup"><span className="t-body-s c-secondary">{tx("Длина спринта")}</span><button className={`field ${pop?.k === 'len' ? 'open' : ''}`} disabled={!full} onClick={(e) => setPop({ k: 'len', rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })} style={{ minHeight: 40 }}><span className="val">{p.sprintDays % 7 === 0 ? `${weeks} ${plural(weeks, tx("неделя"), tx("недели"), tx("недель"))}` : `${p.sprintDays} ${plural(p.sprintDays, tx("день"), tx("дня"), tx("дней"))}`}</span>{full && <span className="arr">↓</span>}</button></div>
          </>}
          <div className="box toggle-row" style={{ opacity: full ? 1 : .45 }}><div className="onb-col" style={{ gap: 2 }}><b className="t-task">{tx("Спринты")}</b><span className="t-body-s c-secondary">{p.sprints ? tx("Выключите, если работаете потоком") : tx("Включите, если работаете отрезками по 1–2 недели. Задачи с доски никуда не денутся.")}</span></div><Toggle on={p.sprints} disabled={!full} onChange={toggleSprints} /></div>
          <span className="t-body-s c-secondary">{tx("Изменения параметров уходят всем участникам доски.")}</span>
        </div>
        <div className="onb-col" style={{ gap: 24, opacity: full ? 1 : .45, pointerEvents: full ? undefined : 'none' }}>
          <div className="onb-col" style={{ gap: 8 }}>
            <span className="t-body-s c-secondary">{tx("Колонки")}</span>
            {b.columns.map((c, i) => { const last = i === b.columns.length - 1; return <div key={c.id} className={`pcol box ${drag === c.id ? 'dragging' : ''}`} draggable={!last && renaming !== c.id} onDragStart={() => setDrag(c.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && drag !== c.id) act('column.move', { id: drag, index: last ? i - 1 : i }, null); setDrag(null) }}>
              <span className="grip" style={{ visibility: last ? 'hidden' : undefined }}><i /><i /><i /></span>
              {renaming === c.id ? <input className="pcol-in" autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onBlur={() => { if (renameVal.trim() && renameVal !== c.title) act('column.rename', { id: c.id, title: renameVal.trim() }, null); setRenaming(null) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null) }} />
                : <button className="t-body pcol-name" onClick={() => { setRenaming(c.id); setRenameVal(c.title) }}>{c.title}</button>}
              <span className="t-body-s c-secondary">{tasksWord(count(c.id))}</span>
              {last ? <span className="pcol-mark">{tx("завершающая")}</span> : null}
              <button className="pcol-x" disabled={last || b.columns.length <= 2} title={last ? tx("Завершающую колонку удалить нельзя") : undefined} onClick={() => count(c.id) ? setDelCol(c.id) : act('column.delete', { id: c.id, moveTo: b.columns[0].id === c.id ? b.columns[1].id : b.columns[0].id }, null, tx("Колонка «{0}» удалена", c.title))}>×</button>
            </div> })}
            {newCol !== null ? <div className="pcol box" style={{ boxShadow: 'inset 0 0 0 2px var(--accent)' }}><span className="grip"><i /><i /><i /></span><input className="pcol-in" autoFocus value={newCol} placeholder={tx("Название колонки")} onChange={(e) => setNewCol(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newCol.trim()) { act('column.add', { id: 'c' + Date.now().toString(36), title: newCol.trim(), index: b.columns.length - 1 }, null); setNewCol(null) } if (e.key === 'Escape') setNewCol(null) }} onBlur={() => !newCol.trim() && setNewCol(null)} /><span className="t-body-s c-muted">{tx("Enter — сохранить")}</span></div>
              : <button className="addcol" onClick={() => setNewCol('')}>{tx("+ Добавить колонку")}</button>}
            <span className="t-body-s c-secondary">{tx("Перетащите, чтобы поменять порядок. Новая колонка встаёт перед завершающей. Задачи в завершающей колонке считаются сделанными.")}</span>
          </div>
          <div className="onb-col" style={{ gap: 8 }}>
            <span className="t-body-s c-secondary">{tx("Метки")}</span>
            <div className="onb-col" style={{ gap: 0 }}>
              {b.labels.map((l) => editLabel === l.id ? <LabelEdit key={l.id} b={b} id={l.id} onDone={() => setEditLabel(null)} /> :
                <LabelRow key={l.id} color={l.color} name={l.name} count={l.builtin ? tx("встроенная · {0}", lcount(l.id)) : tasksWord(lcount(l.id))} onClick={l.builtin ? undefined : () => setEditLabel(l.id)} onDelete={l.builtin ? undefined : () => setDelLabel(l.id)} />)}
            </div>
            <span className="t-body-s c-secondary">{tx("Новые метки создают прямо в задаче. Переименовать — нажать на метку. «Заблокировано» удалить нельзя.")}</span>
          </div>
        </div>
      </div>
      <BackupBlock />
    </div></div>
    {pop?.k === 'len' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={440} pad>
      <div className="pop-foot" style={{ padding: '6px 10px' }}>{tx("Длина по умолчанию для новых спринтов. Даты конкретного спринта можно поменять в бэклоге.")}</div>
      {[7, 14, 21, 28].map((d) => <button key={d} className={`mi ${d === p.sprintDays ? 'on' : ''}`} onClick={() => { set('sprintDays', d); const ds = draftSprint(b); if (ds) act('sprint.set', { id: ds.id, end: addDays(ds.start, d - 1) }, null); setPop(null) }}><span className="lbl">{d / 7} {plural(d / 7, tx("неделя"), tx("недели"), tx("недель"))}</span>{d === p.sprintDays && <span className="right">✓</span>}</button>)}
    </Popover>}
    {pop?.k === 'pct' && <Popover anchor={pop.rect} onClose={() => setPop(null)} width={440} pad>
      <div className="pop-foot" style={{ padding: '6px 10px' }}>{tx("С какого выполнения спринт считается успешным в итогах и статистике.")}</div>
      {[100, 90, 80, 70].map((x) => <button key={x} className={`mi ${x === p.successPct ? 'on' : ''}`} onClick={() => { set('successPct', x); setPop(null) }}><span className="lbl">{tx("Сделано не меньше")} {x}{tx("% плана")}</span>{x === p.successPct && <span className="right">✓</span>}</button>)}
    </Popover>}
    {unitAsk && <UnitDialog b={b} onClose={() => setUnitAsk(false)} />}
    {delCol && (() => { const c = b.columns.find((x) => x.id === delCol)!; return <DeleteColumn b={b} id={delCol} onClose={() => setDelCol(null)} /> })()}
    {delLabel && (() => { const l = b.labels.find((x) => x.id === delLabel)!; const n = lcount(l.id); return <Dialog title={tx("Удалить метку «{0}»?", l.name)} onClose={() => setDelLabel(null)} text={tx("Метка снимется с {0}{1}. Сами задачи и история останутся.", getLang() === 'en' ? tasksWord(n) : `${n} ${plural(n, 'задачи', 'задач', 'задач')}`, n ? tx(", у них пропадёт {0} полоса", COLOR_RU[l.color] || '') : '')} actions={<><Button type="Secondary" onClick={() => setDelLabel(null)}>{tx("Отмена")}</Button><Button type="Danger" onClick={() => { act('label.delete', { id: l.id }, null, tx("Метка «{0}» удалена", l.name)); setDelLabel(null) }}>{tx("Удалить")}</Button></>} /> })()}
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
      <div className="onb-row" style={{ gap: 8 }}><Button type="Ghost" onClick={onDone}>{tx("Отмена")}</Button><Button onClick={save}>{tx("Сохранить")}</Button></div>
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
  const u = (x: 'sp' | 'h') => (x === 'sp' ? tx("сп") : tx("ч"))
  const planNow = a ? b.tasks.filter((t) => t.sprint === a.id).reduce((s, t) => s + (estVal(t.estimate, b.params.unit, r) || 0), 0) : 0
  return <Dialog title={tx("Перевести доску на {0}?", to === 'h' ? tx("часы") : tx("сторипоинты"))} wide onClose={onClose} text={tx("Все оценки пересчитаются по курсу 1 сп = {0} ч. Прошлые спринты тоже — линия графиков не прервётся, а над ними появится отметка о смене.", r)} actions={<><Button type="Secondary" onClick={onClose}>{tx("Отмена")}</Button><Button onClick={() => { act('board.set', { key: 'unit', value: to }, null, tx("Доска переведена на {0}", to === 'h' ? tx("часы") : tx("сторипоинты"))); onClose() }}>{tx("Перевести на")} {to === 'h' ? tx("часы") : tx("сторипоинты")}</Button></>}>
    <div className="note-box">
      {sample && <div className="onb-row" style={{ justifyContent: 'space-between' }}><span className="t-body">{sample.num} {sample.title.slice(0, 28)}</span><b className="t-task">{estVal(sample.estimate, b.params.unit, r)} {u(b.params.unit)} → {conv(estVal(sample.estimate, b.params.unit, r)!)} {u(to)}</b></div>}
      {a && <div className="onb-row" style={{ justifyContent: 'space-between' }}><span className="t-body">{tx("Спринт")} {a.num}{tx(", план")}</span><b className="t-task">{Math.round(planNow * 10) / 10} {u(b.params.unit)} → {conv(planNow)} {u(to)}</b></div>}
      <span className="t-body-s c-secondary">{tx("История изменений сохранится. Вернуть единицу можно в любой момент.")}</span>
    </div>
  </Dialog>
}

// E9 · удалить колонку с задачами
function DeleteColumn({ b, id, onClose }: { b: Board; id: string; onClose: () => void }) {
  const { act } = useApp(); const c = b.columns.find((x) => x.id === id)!
  const others = b.columns.filter((x) => x.id !== id)
  const [to, setTo] = useState(others[0].id)
  const n = b.tasks.filter((t) => t.where === 'board' && t.column === id).length
  return <Dialog title={tx("Удалить колонку «{0}»?", c.title)} wide onClose={onClose} text={tx("В ней {0}. Куда их перенести?", tasksWord(n))} actions={<><Button type="Secondary" onClick={onClose}>{tx("Отмена")}</Button><Button type="Danger" onClick={() => { act('column.delete', { id, moveTo: to }, null, tx("Колонка «{0}» удалена", c.title)); onClose() }}>{tx("Удалить")}</Button></>}>
    <div className="onb-col" style={{ gap: 10 }}>{others.map((o) => <Radio key={o.id} on={to === o.id} onChange={() => setTo(o.id)} label={<span className="t-body">{tx("В «")}{o.title}»</span>} />)}</div>
    <span className="t-body-s c-secondary">{tx("Изменение уйдёт всем участникам. У коллег не в сети колонка исчезнет, когда они сверятся, — задачи переедут туда же.")}</span>
  </Dialog>
}

// E22 · резервная копия доски. Порядок как у отчёта: полные права — сразу, обычные — после одобрения.
function BackupBlock() {
  const { board: b, act, say } = useApp()
  const me = (window as any).__me
  const full = b.myRights === 'full'
  const [busy, setBusy] = useState(false)
  const mine = b.exports.filter((e) => e.by === me && e.scope?.backup)
  const pending = mine.find((e) => e.state === 'pending')
  const approved = !full && mine.filter((e) => e.state === 'ok' && (e.decidedTs || 0) > Date.now() - 7 * 86400000).pop()
  const refused = !full && !pending && !approved && mine.filter((e) => e.state === 'no').pop()
  const fulls = activeMembers(b).filter((m) => m.rights === 'full').map((m) => m.name)
  const save = async (id: string) => {
    const r = await k.saveBackup(b.id, id)
    if (r?.ok) say(tx("Копия сохранена: {0}. Рядом — таблица задач для Excel", tasksWord(r.tasks)))
    else if (!r?.canceled) say(tx("Не удалось сохранить копию: {0}", r?.error || ''))
  }
  const run = async () => {
    setBusy(true)
    try {
      const id = crypto.randomUUID()
      await act('export.request', { id, scope: { backup: true } }, null)
      if (full) await save(id)
    } finally { setBusy(false) }
  }
  return <div className="box backup-box">
    <div className="onb-col" style={{ gap: 4 }}>
      <b className="t-task">{tx("Резервная копия доски")}</b>
      <span className="t-body-s c-secondary">{tx("Два файла: полная история доски (.kreis.json) — из неё доску можно собрать заново, и таблица задач (.csv) — открывается в Excel.")}</span>
      <span className="t-body-s c-secondary">{tx("Файл не зашифрован: храните его как обычный рабочий документ. Выгрузка попадёт в журнал доски.")}</span>
    </div>
    {pending ? <div className="exp-note"><span className="t-body">{tx("Запрос на копию ждёт одобрения у {0}", fulls.join(tx(" или ")))}</span></div>
      : approved ? <div className="exp-note ok"><span className="t-body">{tx("{0} разрешил(а) сохранить копию.", nameOf(b, approved.decidedBy))}</span><span className="grow" /><Button onClick={() => save(approved.id)}>{tx("Сохранить копию")}</Button></div>
      : <div className="onb-row" style={{ gap: 12 }}>
        <Button type={full ? 'Primary' : 'Secondary'} onClick={run} disabled={busy}>{full ? tx("Сохранить копию доски") : tx("Запросить копию")}</Button>
        <span className="t-body-s c-secondary">{refused ? tx("{0} отклонил(а) прошлый запрос.", nameOf(b, refused.decidedBy)) : full ? tx("Сохраняется сразу.") : tx("У вас обычные права: копию одобряет {0}.", fulls.join(tx(" или ")))}</span>
      </div>}
  </div>
}

// личные настройки: живут только на этом компьютере и коллегам не уходят
function LocalSettings() {
  const [st, setSt] = useState<{ theme: string; lang: string; autoCheck?: boolean } | null>(null)
  React.useEffect(() => { k.settings().then(setSt) }, [])
  if (!st) return null
  const setTheme = async (v: string) => { const n = await k.setSetting('theme', v); setSt(n); const t = await k.theme(); document.documentElement.dataset.theme = t }
  const setLanguage = async (v: string) => { if (v === getLang()) return; await k.setSetting('lang', v); location.reload() }
  return <div className="box local-set">
    <div className="onb-col" style={{ gap: 2 }}><b className="t-task">{tx("Этот компьютер")}</b><span className="t-body-s c-secondary">{tx("Тема, язык и обновления — только для вас, коллегам не уходят.")}</span></div>
    <div className="fgroup"><span className="t-body-s c-secondary">{tx("Тема")}</span>
      <Segment tall value={st.theme} onChange={setTheme} items={[{ v: 'system', label: isMac() ? tx("Как в macOS") : tx("Как в Windows") }, { v: 'light', label: tx("Светлая") }, { v: 'dark', label: tx("Тёмная") }]} /></div>
    <div className="fgroup"><span className="t-body-s c-secondary">{tx("Язык интерфейса")}</span>
      <Segment tall value={getLang()} onChange={setLanguage} items={[{ v: 'ru', label: 'Русский' }, { v: 'en', label: 'English' }]} /></div>
    <UpdateSettings autoCheck={st.autoCheck !== false} onAutoCheck={async (v) => setSt(await k.setSetting('autoCheck', v))} onOpen={() => dispatchEvent(new Event('kreis:openUpdate'))} />
  </div>
}
