// Задача: панель поверх доски (B5, B11, B15, G1–G3, H1–H8) и вкладка (H9)
import { tx } from '../i18n'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton, FilterChip, Delivery, Select, Input, Avatar, Tag, Tab, LinkRow, HistoryEntry, Popover, MenuItem, PRIO, tagVar } from '../ds/ds'
import { useApp } from '../App'
import { type Board, type Task, k, member, nameOf, activeMembers, labelOf, colName, estVal, unitShort, dayShort, dayLong, isLate, finalCol, today, addDays, isoDay, parseDay, monthName, when, ago, taskHistory, time, draftSprint, activeSprint , isMac } from '../lib'
import { WhoPopup } from './Board'

const PRIO_GLYPH = ['—', '!', '!!', '!!!']
const PRIO_COLOR = ['var(--text-secondary)', 'var(--accent)', 'var(--warning)', 'var(--danger)']

export function PrioMenu({ value, anchor, onPick, onClose, side }: { value: number; anchor: DOMRect; onPick: (p: number) => void; onClose: () => void; side?: 'right' | 'bottom' }) {
  return <Popover anchor={anchor} onClose={onClose} width={200} pad side={side}>
    {[3, 2, 1, 0].map((p) => <button key={p} className={`mi ${p === value ? 'on' : ''}`} style={{ minHeight: 32 }} onClick={() => { onPick(p); onClose() }}><span className="t-task" style={{ color: PRIO_COLOR[p], width: 18 }}>{PRIO_GLYPH[p]}</span><span className="lbl">{PRIO[p]}</span></button>)}
  </Popover>
}
export function AssigneeMenu({ b, value, anchor, onPick, onClose, side }: { b: Board; value: string | null; anchor: DOMRect; onPick: (p: string | null) => void; onClose: () => void; side?: 'right' | 'bottom' }) {
  const [q, setQ] = useState('')
  const list = activeMembers(b).filter((m) => m.name.toLowerCase().includes(q.toLowerCase())).sort((a, c) => (a.me ? -1 : c.me ? 1 : 0))
  return <Popover anchor={anchor} onClose={onClose} width={280} pad side={side}>
    <div className="pop-search"><Input value={q} onChange={setQ} placeholder={tx("Найти по имени")} autoFocus onEnter={() => list[0] && (onPick(list[0].peer), onClose())} /></div>
    {list.map((m) => <button key={m.peer} className={`mi ${m.peer === value ? 'on' : ''}`} onClick={() => { onPick(m.peer); onClose() }}><Avatar m={m} /><span className="lbl">{m.name}{m.me ? tx(" (вы)") : ''}</span>{!m.online && !m.me && <span className="t-body-s c-muted">{tx("не в сети")}{m.lastSync ? ' ' + ago(m.lastSync) : ''}</span>}</button>)}
    <div className="pop-sep" />
    <button className={`mi ${!value ? 'on' : ''}`} onClick={() => { onPick(null); onClose() }}><span className="lbl">{tx("Не назначен")}</span></button>
  </Popover>
}
export function DueMenu({ value, anchor, onPick, onClose, side }: { value: string | null; anchor: DOMRect; onPick: (d: string | null) => void; onClose: () => void; side?: 'right' | 'bottom' }) {
  return <Popover anchor={anchor} onClose={onClose} width={300} pad side={side}><Calendar value={value} onPick={(d) => { onPick(d); onClose() }} quick onClear={value ? () => { onPick(null); onClose() } : undefined} /></Popover>
}
// H3 · календарь с быстрыми вариантами
export function Calendar({ value, onPick, quick, onClear, range }: { value: string | null; onPick: (d: string) => void; quick?: boolean; onClear?: () => void; range?: [string, string] }) {
  const base = parseDay(value || today()); const [ym, setYm] = useState({ y: base.getFullYear(), m: base.getMonth() })
  const first = new Date(ym.y, ym.m, 1); const shift = (first.getDay() + 6) % 7; const days = new Date(ym.y, ym.m + 1, 0).getDate()
  const cells: (string | null)[] = [...Array(shift).fill(null), ...Array.from({ length: days }, (_, i) => isoDay(new Date(ym.y, ym.m, i + 1)))]
  const step = (d: number) => setYm(({ y, m }) => { const n = new Date(y, m + d, 1); return { y: n.getFullYear(), m: n.getMonth() } })
  return <div className="cal">
    <div className="cal-head"><b className="t-task">{monthName(ym.m)} {ym.y}</b><span className="grow" /><button onClick={() => step(-1)}>‹</button><button onClick={() => step(1)}>›</button></div>
    <div className="cal-grid">{[tx("Пн"), tx("Вт"), tx("Ср"), tx("Чт"), tx("Пт"), tx("Сб"), tx("Вс")].map((d) => <span key={d} className="t-body-s c-secondary">{d}</span>)}
      {cells.map((d, i) => d ? <button key={i} className={`cal-day ${d === value ? 'on' : ''} ${d === today() ? 'today' : ''} ${range && d >= range[0] && d <= range[1] ? 'in' : ''} ${range && (d === range[0] || d === range[1]) ? 'on' : ''}`} onClick={() => onPick(d)}>{parseDay(d).getDate()}</button> : <span key={i} />)}</div>
    {quick && <><div className="pop-sep" /><div className="onb-row" style={{ gap: 6, padding: '0 2px' }}>
      {[[tx("Сегодня"), 0], [tx("Завтра"), 1], [tx("Через неделю"), 7]].map(([l, n]) => <button key={l} className="cal-quick" onClick={() => onPick(addDays(today(), n as number))}>{l}</button>)}
      {onClear && <><span className="grow" /><button className="t-body-s c-danger" onClick={onClear}>{tx("Убрать срок")}</button></>}
    </div></>}
  </div>
}

// G1 · метки: поиск, создание с цветом, «Заблокировано» спрашивает причину
function LabelsMenu({ b, t, anchor, onClose, onBlock }: { b: Board; t: Task; anchor: DOMRect; onClose: () => void; onBlock: () => void }) {
  const { act } = useApp()
  const [q, setQ] = useState(''), [color, setColor] = useState('Blue')
  const found = b.labels.filter((l) => !l.builtin && l.name.toLowerCase().includes(q.trim().toLowerCase()))
  const exact = b.labels.some((l) => l.name.toLowerCase() === q.trim().toLowerCase())
  const toggle = (id: string) => { const v = t.labels.includes(id) ? t.labels.filter((x) => x !== id) : [...t.labels, id]; act('task.set', { id: t.id, field: 'labels', value: v }, [{ type: 'task.set', data: { id: t.id, field: 'labels', value: t.labels } }]) }
  const create = async () => { const id = await k.act(b.id, 'label.add', { name: q.trim(), color }); act('task.set', { id: t.id, field: 'labels', value: [...t.labels, id] }); setQ(''); }
  return <Popover anchor={anchor} onClose={onClose} width={264} pad>
    <div className="pop-search"><Input value={q} onChange={setQ} placeholder={tx("Найти или создать метку")} autoFocus onEnter={() => (found[0] && !q.trim() ? null : exact ? toggle(found.find((l) => l.name.toLowerCase() === q.trim().toLowerCase())!.id) : q.trim() && create())} /></div>
    {found.length > 0 && <div className="pop-title">{q ? tx("Найдено") : tx("Метки доски")}</div>}
    {found.map((l) => <button key={l.id} className="mi" style={{ minHeight: 32, ...(t.labels.includes(l.id) ? { background: `color-mix(in srgb, ${tagVar(l.color)} 12%, transparent)` } : {}) }} onClick={() => toggle(l.id)}><Tag color={l.color} label={l.name} /><span className="grow" />{t.labels.includes(l.id) && <span className="right">✓</span>}</button>)}
    {q.trim() && !exact && <><div className="pop-sep" /><button className="mi" style={{ minHeight: 32 }} onClick={create}><span className="lbl">{tx("+ Создать метку «")}{q.trim()}»</span></button>
      <div style={{ padding: '4px 10px 6px' }}><span className="t-body-s c-secondary">{tx("Цвет")}</span><div className="swatches">{['Blue', 'Amber', 'Violet', 'Green', 'Pink', 'Teal', 'Orange', 'Brown'].map((c) => <button key={c} className={`sw ${c === color ? 'on' : ''}`} style={{ background: tagVar(c) }} onClick={() => setColor(c)} />)}</div></div></>}
    <div className="pop-sep" />
    <span className="pop-foot">{tx("Этим цветом метка и полоса на карточке.")}</span>
    <button className="mi" style={{ minHeight: 32 }} onClick={() => { if (t.labels.includes('blocked')) { act('task.set', { id: t.id, field: 'blocked', value: null }, [{ type: 'task.set', data: { id: t.id, field: 'blocked', value: t.blocked } }], tx("{0}: блокировка снята", t.num)); onClose() } else { onClose(); onBlock() } }}><Tag color="Blocked" label={tx("Заблокировано")} /><span className="grow" /><span className="t-body-s c-secondary">{t.labels.includes('blocked') ? tx("снять") : tx("спросим причину")}</span></button>
  </Popover>
}

// H4 · оценка: поле + шкала Фибоначчи / часы
function EstimateMenu({ b, t, anchor, onClose }: { b: Board; t: Task; anchor: DOMRect; onClose: () => void }) {
  const { act } = useApp()
  const unit = b.params.unit; const cur = estVal(t.estimate, unit, b.params.rate)
  const [v, setV] = useState(cur !== null ? String(cur) : '')
  const set = (n: number | null) => { act('task.set', { id: t.id, field: 'estimate', value: n === null ? null : { v: n, u: unit } }, [{ type: 'task.set', data: { id: t.id, field: 'estimate', value: t.estimate } }]); onClose() }
  const scale = unit === 'sp' ? [1, 2, 3, 5, 8, 13, 21] : [1, 2, 4, 8, 16]
  return <Popover anchor={anchor} onClose={onClose} width={300} pad>
    <div className="onb-col" style={{ gap: 8, padding: '6px 8px 8px' }}>
      <Input value={v} onChange={(x) => setV(x.replace(',', '.').replace(/[^\d.]/g, ''))} autoFocus hint={unitShort(unit)} onEnter={() => set(v ? Number(v) : null)} />
      <span className="t-body-s c-secondary">{tx("Быстро выбрать,")} {unitShort(unit)}</span>
      <div className="onb-row" style={{ gap: 4 }}>{scale.map((n) => <button key={n} className={`est-q ${cur === n ? 'on' : ''}`} onClick={() => set(n)}>{n}</button>)}</div>
      {unit === 'sp' && <span className="t-body-s c-secondary">{tx("Больше 13 сп — стоит разбить задачу")}</span>}
      {cur !== null && <button className="t-body-s c-danger" style={{ alignSelf: 'flex-start' }} onClick={() => set(null)}>{tx("Убрать оценку")}</button>}
    </div>
  </Popover>
}

// G2 · почему стоит
function BlockDialog({ t, anchor, onClose }: { t: Task; anchor: DOMRect; onClose: () => void }) {
  const { act } = useApp(); const [r, setR] = useState('')
  const go = () => { if (!r.trim()) return; act('task.set', { id: t.id, field: 'blocked', value: { reason: r.trim() } }, [{ type: 'task.set', data: { id: t.id, field: 'blocked', value: null } }], tx("{0} заблокирована", t.num)); onClose() }
  return <Popover anchor={anchor} onClose={onClose} width={300} pad>
    <div className="onb-col" style={{ gap: 12, padding: '10px 10px 8px' }}>
      <Tag color="Blocked" label={tx("Заблокировано")} />
      <div className="onb-col" style={{ gap: 6 }}><b className="t-task">{tx("Почему задача стоит?")}</b>
        <label className="field" style={{ alignItems: 'flex-start' }}><textarea rows={3} autoFocus value={r} onChange={(e) => setR(e.target.value)} placeholder={tx("Например: ждём чертежи от заказчика")} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go() } }} /></label>
        <span className="t-body-s c-secondary">{tx("Причина видна на карточке и в задаче.")}</span></div>
      <div className="onb-row" style={{ gap: 6 }}><Button type="Secondary" onClick={onClose}>{tx("Отмена")}</Button><Button disabled={!r.trim()} onClick={go} style={{ flex: 1 }}>{tx("Заблокировать")}</Button></div>
    </div>
  </Popover>
}

// поле с выпадающим списком внутри задачи
function useField() { const [st, setSt] = useState<{ k: string; rect: DOMRect } | null>(null); return { k: st?.k, rect: st?.rect, open: (key: string) => (e: React.MouseEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setSt((s) => (s?.k === key ? null : { k: key, rect: r })) }, close: () => setSt(null) } }

// ответ главного процесса на «Открыть ссылку» — объясняем, если открыли не так, как ждали
async function openLinkSafeImpl(url: string, say: (t: string) => void) {
  const r = await k.openLink(url).catch(() => null)
  if (!r) return
  if (r.how === 'reveal') say(isMac() ? tx("Это программа или скрипт — из ссылок Крайс их не запускает. Файл показан в Finder.") : tx("Это программа или скрипт — из ссылок Крайс их не запускает. Файл показан в Проводнике."))
  else if (!r.ok) say(r.error === 'missing' ? tx("Файл или папка не найдены") : tx("Такие ссылки Крайс не открывает: только http(s), папки и документы"))
}
function TaskBody({ t, wide }: { t: Task; wide?: boolean }) {
  const { board: b, act, snap, journal, say } = useApp()
  const openLinkSafe = (u: string) => openLinkSafeImpl(u, say)
  const f = useField()
  const [tab, setTab] = useState<'comments' | 'history'>('comments')
  const [editDesc, setEditDesc] = useState(false), [desc, setDesc] = useState(t.description)
  const [link, setLink] = useState<null | { url: string; name: string }>(null)
  const [comment, setComment] = useState(''), [mention, setMention] = useState<DOMRect | null>(null), [mq, setMq] = useState('')
  const cRef = useRef<HTMLInputElement>(null)
  const assignee = member(b, t.assignee)
  const late = isLate(t.due) && t.column !== finalCol(b)
  const history = useMemo(() => taskHistory(b, t, journal), [journal, t.ops.length])
  const pendingIds = new Set(b.pendingOps.map((o) => o.id))
  const set = (field: string, value: any, prev: any) => act('task.set', { id: t.id, field, value }, [{ type: 'task.set', data: { id: t.id, field, value: prev } }])
  const conflict = t.conflicts.at(-1)
  const cOps = conflict ? [journal.find((o) => o.id === conflict.a), journal.find((o) => o.id === conflict.b)] : []
  const fieldName: Record<string, string> = { column: tx("Двигали двое"), title: tx("Название меняли двое"), description: tx("Описание правили двое"), assignee: tx("Исполнителя меняли двое"), due: tx("Срок меняли двое"), priority: tx("Приоритет меняли двое"), estimate: tx("Оценку меняли двое"), labels: tx("Метки меняли двое"), where: tx("Двигали двое") }
  const valText = (field: string, v: any) => field === 'column' ? `«${colName(b, v)}»` : field === 'assignee' ? (v ? nameOf(b, v) : tx("без исполнителя")) : field === 'due' ? (v ? dayShort(v) : tx("без срока")) : field === 'priority' ? PRIO[v].toLowerCase() : field === 'estimate' ? (v ? `${v.v} ${unitShort(v.u)}` : tx("без оценки")) : field === 'where' ? ({ board: tx("на доску"), backlog: tx("в бэклог"), archive: tx("в архив") } as any)[v] : '«' + String(v ?? '').slice(0, 40) + '»'
  const sendComment = () => {
    const text = comment.trim(); if (!text) return
    const mentions = activeMembers(b).filter((m) => text.includes('@' + m.name)).map((m) => m.peer)
    act('task.comment', { id: t.id, text, mentions }); setComment('')
  }
  const mentionList = activeMembers(b).filter((m) => !m.me && m.name.toLowerCase().startsWith(mq.toLowerCase()))
  const params = <div className={wide ? 'tparams-col' : 'tparams'}>
    <PField label={tx("Исполнитель")} wide={wide}><button className={`field ${f.k === 'assignee' ? 'open' : ''}`} onClick={f.open('assignee')}>{assignee ? <><Avatar m={assignee} /><span className="val">{assignee.name}</span></> : <span className="val ph">{tx("Не назначен")}</span>}<span className="arr">↓</span></button></PField>
    <PField label={tx("Срок")} wide={wide}><Select open={f.k === 'due'} value={t.due ? `${dayShort(t.due)}${late ? tx(" · просрочен") : ''}` : undefined} placeholder={tx("Не задан")} onClick={f.open('due')} style={late ? { color: 'var(--danger)' } : undefined} /></PField>
    <PField label={tx("Приоритет")} wide={wide}><Select open={f.k === 'prio'} value={<>{PRIO_GLYPH[t.priority]}  {PRIO[t.priority]}</>} onClick={f.open('prio')} /></PField>
    <PField label={tx("Оценка")} wide={wide}><button className={`field ${f.k === 'est' ? 'open' : ''}`} onClick={f.open('est')}><span className={`val ${t.estimate ? '' : 'ph'}`}>{estVal(t.estimate, b.params.unit, b.params.rate) !== null ? `${estVal(t.estimate, b.params.unit, b.params.rate)} ${unitShort(b.params.unit)}` : tx("Не задана")}</span></button></PField>
    <PField label={tx("Метки")} wide={wide} span><div className={`field tags ${f.k === 'labels' ? 'open' : ''}`} onClick={f.open('labels')} role="button">
      {t.labels.map((l) => { const lb = labelOf(b, l); return lb && <Tag key={l} color={lb.color} label={lb.name} onRemove={() => l === 'blocked' ? set('blocked', null, t.blocked) : set('labels', t.labels.filter((x) => x !== l), t.labels)} /> })}
      <span className="addtag">{tx("+ метка")}</span></div></PField>
  </div>
  return <>
    {!wide && params}
    {t.blocked && <div className="blocked-box">
      <div className="onb-row" style={{ gap: 10 }}><Tag color="Blocked" label={tx("Заблокировано")} /><span className="t-body-s c-secondary">{nameOf(b, t.blocked.by)} · {when(t.blocked.ts)}</span><span className="grow" /><Button type="Ghost" onClick={() => set('blocked', null, t.blocked)}>{tx("Снять")}</Button></div>
      <span className="t-body">{t.blocked.reason}</span>
    </div>}
    <div className="fgroup">
      <span className="lbl">{tx("Описание")}</span>
      {editDesc ? <div className="desc-edit">
        <textarea autoFocus value={desc} rows={Math.max(3, desc.split('\n').length)} onChange={(e) => setDesc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setEditDesc(false); setDesc(t.description) } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { set('description', desc, t.description); setEditDesc(false) } }} />
        <div className="onb-row" style={{ gap: 8, justifyContent: 'flex-end' }}><Button type="Secondary" onClick={() => { setEditDesc(false); setDesc(t.description) }}>{tx("Отмена")}</Button><Button onClick={() => { if (desc !== t.description) set('description', desc, t.description); setEditDesc(false) }}>{tx("Сохранить")}</Button></div>
      </div> : <button className={`t-body desc-view ${t.description ? '' : 'c-muted'}`} onClick={() => { setDesc(t.description); setEditDesc(true) }}>{t.description || tx("Добавить описание")}</button>}
    </div>
    <div className="fgroup" style={{ gap: 8 }}>
      <span className="lbl">{tx("Ссылки")}</span>
      {t.links.map((l, i) => <LinkRow key={i} text={l.name && l.name !== l.url ? `${l.name} · ${l.url}` : l.url} onOpen={() => openLinkSafe(l.url)} onRemove={() => set('links', t.links.filter((_, j) => j !== i), t.links)} />)}
      {link ? <div className="link-form">
        <div className="fgroup"><span className="t-body-s c-secondary">{tx("Адрес")}</span><Input value={link.url} onChange={(v) => setLink({ ...link, url: v })} autoFocus placeholder={isMac() ? tx("smb://nas/папка, /Volumes/папка/файл или https://…") : tx("\\\\nas\\папка\\файл или https://…")} /></div>
        <div className="fgroup"><span className="t-body-s c-secondary">{tx("Название")}</span><div className="onb-row" style={{ gap: 8 }}>
          <Input value={link.name} onChange={(v) => setLink({ ...link, name: v })} placeholder={tx("Понятное имя")} onEnter={() => { if (link.url.trim()) { set('links', [...t.links, { url: link.url.trim(), name: link.name.trim() || link.url.trim() }], t.links); setLink(null) } }} />
          <Button type="Secondary" onClick={() => setLink(null)}>{tx("Отмена")}</Button><Button disabled={!link.url.trim()} onClick={() => { set('links', [...t.links, { url: link.url.trim(), name: link.name.trim() || link.url.trim() }], t.links); setLink(null) }}>{tx("Добавить")}</Button></div></div>
      </div> : <button className="t-body-s c-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setLink({ url: '', name: '' })}>{tx("+ Добавить ссылку")}</button>}
    </div>
    {conflict && cOps[0] && cOps[1] && <div className="conflict-box">
      <b className="t-task">{fieldName[conflict.field] || tx("Меняли двое")} · {when(conflict.ts)}</b>
      <span className="t-body">{nameOf(b, cOps[0].author)} {valText(conflict.field, cOps[0].data.value).replace(/^«/, '→ «')}, {nameOf(b, cOps[1].author)} — {valText(conflict.field, cOps[1].data.value)}{tx(". Сейчас")} {conflict.field === 'column' ? tx("стоит ") : ''}{valText(conflict.field, cOps[1].data.value)}{tx(": так решила программа, у обоих одинаково.")}</span>
      <div className="onb-row" style={{ gap: 4 }}>
        <Button type="Secondary" onClick={() => act('task.set', { id: t.id, field: conflict.field, value: cOps[0]!.data.value })}>{tx("Вернуть")} {valText(conflict.field, cOps[0].data.value)}</Button>
        <Button type="Ghost" onClick={() => act('conflict.ack', { id: t.id, field: conflict.field })}>{tx("Оставить как есть")}</Button>
      </div>
    </div>}
    <div className="tabs-row"><Tab label={tx("Комментарии · {0}", t.comments.length)} on={tab === 'comments'} onClick={() => setTab('comments')} /><Tab label={tx("История")} on={tab === 'history'} onClick={() => setTab('history')} /></div>
    {tab === 'comments' ? <div className="comments">
      {t.comments.map((c) => { const m = member(b, c.author); return <div key={c.op} className="cmt-row"><Avatar m={m} size={28} /><div className="onb-col" style={{ gap: 4, flex: 1 }}><span className="t-body-s c-secondary">{m?.name} · {new Date(c.ts).toDateString() === new Date().toDateString() ? time(c.ts) : when(c.ts)}{pendingIds.has(c.op) ? tx(" · только у тебя") : ''}</span><span className="t-body" style={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>{renderMentions(c.text, b)}</span></div></div> })}
      {!t.comments.length && <span className="t-body-s c-muted">{tx("Комментариев пока нет.")}</span>}
    </div> : <div className="history">{history.map((h) => <HistoryEntry key={h.op.id} m={member(b, h.op.author)} action={h.text} time={when(h.op.ts)} local={pendingIds.has(h.op.id)} />)}</div>}
    {tab === 'comments' && <div className="cmt-input" style={wide ? {} : undefined}>
      <Input value={comment} onChange={(v) => { setComment(v); const m = v.match(/@([^\s@]*)$/); if (m) { setMq(m[1]); setMention((document.activeElement as HTMLElement)?.closest('.field')?.getBoundingClientRect() || null) } else setMention(null) }}
        placeholder={tx("Комментарий… @ — позвать коллегу")} onEnter={() => (mention && mentionList[0] ? pickMention(mentionList[0].name) : sendComment())} style={{ minHeight: 44 }} />
      {mention && mentionList.length > 0 && <Popover anchor={mention} onClose={() => setMention(null)} width={240} pad>
        <div className="pop-foot" style={{ padding: '4px 10px' }}>{tx("Позвать коллегу")}</div>
        {mentionList.map((m, i) => <button key={m.peer} className="mi" style={i === 0 ? { background: 'var(--tint-accent)' } : undefined} onClick={() => pickMention(m.name)}><span className="lbl">{m.name}</span><span className="t-body-s c-muted">{m.online ? tx("в сети") : tx("не в сети")}</span></button>)}
      </Popover>}
    </div>}
    {f.k === 'assignee' && f.rect && <AssigneeMenu b={b} value={t.assignee} anchor={f.rect} onClose={f.close} onPick={(p) => set('assignee', p, t.assignee)} />}
    {f.k === 'due' && f.rect && <DueMenu value={t.due} anchor={f.rect} onClose={f.close} onPick={(d) => set('due', d, t.due)} />}
    {f.k === 'prio' && f.rect && <PrioMenu value={t.priority} anchor={f.rect} onClose={f.close} onPick={(p) => set('priority', p, t.priority)} />}
    {f.k === 'est' && f.rect && <EstimateMenu b={b} t={t} anchor={f.rect} onClose={f.close} />}
    {f.k === 'labels' && f.rect && <LabelsMenu b={b} t={t} anchor={f.rect} onClose={f.close} onBlock={() => { const r = f.rect!; setTimeout(() => (setBlockAt(r)), 0) }} />}
    {blockAt && <BlockDialog t={t} anchor={blockAt} onClose={() => setBlockAt(null)} />}
    {wide && <div className="tparams-hidden" />}
  </>
  function pickMention(name: string) { setComment(comment.replace(/@([^\s@]*)$/, '@' + name + ' ')); setMention(null) }
}
let setBlockAt: (r: DOMRect | null) => void = () => {}
let blockAt: DOMRect | null = null
function useBlockState() { const [s, set] = useState<DOMRect | null>(null); setBlockAt = set; blockAt = s }

function renderMentions(text: string, b: Board) {
  const names = activeMembers(b).map((m) => m.name).sort((a, c) => c.length - a.length)
  if (!names.length) return text
  const re = new RegExp('(@(?:' + names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + '))', 'g')
  return text.split(re).map((p, i) => (p.startsWith('@') && names.includes(p.slice(1)) ? <b key={i} className="c-accent">{p}</b> : p))
}
const PField = ({ label, children, wide, span }: { label: string; children: React.ReactNode; wide?: boolean; span?: boolean }) => wide ? <div className="fgroup" style={{ gap: 4 }}><span className="lbl">{label}</span>{children}</div> : <div className="fgroup" style={{ gap: 4, gridColumn: span ? 'span 2' : undefined }}><span className="t-body-s c-secondary">{label}</span>{children}</div>

function TaskHead({ t, onClose, onTab, asTab, onCollapse }: { t: Task; onClose?: () => void; onTab?: () => void; asTab?: boolean; onCollapse?: () => void }) {
  const { board: b, act } = useApp()
  const [title, setTitle] = useState(t.title), [edit, setEdit] = useState(false)
  const [status, setStatus] = useState<DOMRect | null>(null), [who, setWho] = useState<DOMRect | null>(null), [more, setMore] = useState<DOMRect | null>(null)
  useEffect(() => setTitle(t.title), [t.title])
  const ds = draftSprint(b), as = activeSprint(b)
  const inDraft = t.where === 'backlog' && !!ds && t.sprint === ds.id
  const author = nameOf(b, t.author) + (member(b, t.author)?.me ? tx(" (вы)") : '')
  const where = inDraft ? tx(" · черновик спринта {0}", ds!.num) : t.where === 'backlog' ? tx(" · бэклог") : t.where === 'archive' ? tx(" · архив") : t.where === 'done' ? tx(" · завершена") : ''
  const people = (t.delivery.state === 'conflict' ? t.delivery.who : t.delivery.missing || [])!.map((p) => member(b, p)!).filter(Boolean)
  const saveTitle = () => { setEdit(false); if (title.trim() && title !== t.title) act('task.set', { id: t.id, field: 'title', value: title.trim() }, [{ type: 'task.set', data: { id: t.id, field: 'title', value: t.title } }]); else setTitle(t.title) }
  const statusBtn = t.where === 'board' || t.where === 'done' ? <FilterChip label={colName(b, t.column)} state={status ? 'Open' : 'Default'} onClick={(e) => setStatus((e.currentTarget as HTMLElement).getBoundingClientRect())} /> : null
  const delivery = t.delivery.state !== 'ok' && <Delivery state={t.delivery.state} mark people={people} onClick={(e) => setWho((e.currentTarget as HTMLElement).getBoundingClientRect())} />
  const backlogActs = t.where === 'backlog' && <>{inDraft ? <>{t.assignee !== (window as any).__me && <Button onClick={() => act('task.set', { id: t.id, field: 'assignee', value: (window as any).__me }, [{ type: 'task.set', data: { id: t.id, field: 'assignee', value: t.assignee } }], tx("{0}: исполнитель — вы", t.num))}>{tx("Взять себе")}</Button>}
    <Button type="Secondary" onClick={async () => { await act('task.set', { id: t.id, field: 'sprint', value: null }, [{ type: 'task.set', data: { id: t.id, field: 'sprint', value: ds!.id } }], tx("{0} убрана из спринта {1}", t.num, ds!.num)); onClose?.() }}>{tx("Убрать из спринта")}</Button></> : b.params.sprints && activeSprint(b) ? <><Button onClick={async () => { await k.actMany(b.id, [{ type: 'task.set', data: { id: t.id, field: 'assignee', value: (window as any).__me } }, { type: 'task.set', data: { id: t.id, field: 'where', value: 'board' } }]); onClose?.() }}>{tx("Взять себе в спринт")} {activeSprint(b)!.num}</Button>
    {ds && <Button type="Secondary" onClick={async () => { await act('task.set', { id: t.id, field: 'sprint', value: ds.id }, [{ type: 'task.set', data: { id: t.id, field: 'sprint', value: null } }], tx("{0} в спринте {1}", t.num, ds.num)); onClose?.() }}>{tx("В черновик спринта {0}", ds.num)}</Button>}</>
    : b.params.sprints && ds ? <><Button onClick={async () => { await k.actMany(b.id, [{ type: 'task.set', data: { id: t.id, field: 'assignee', value: (window as any).__me } }, { type: 'task.set', data: { id: t.id, field: 'sprint', value: ds.id } }]); onClose?.() }}>{tx("Взять себе в спринт")} {ds.num}</Button>
    <Button type="Secondary" onClick={async () => { await act('task.set', { id: t.id, field: 'sprint', value: ds.id }, [{ type: 'task.set', data: { id: t.id, field: 'sprint', value: null } }], tx("{0} в спринте {1}", t.num, ds.num)); onClose?.() }}>{tx("В спринт")} {ds.num}</Button></> :
    <><Button onClick={async () => { await k.actMany(b.id, [{ type: 'task.set', data: { id: t.id, field: 'assignee', value: (window as any).__me } }, { type: 'task.set', data: { id: t.id, field: 'where', value: 'board' } }]); onClose?.() }}>{tx("Взять себе")}</Button>
      <Button type="Secondary" onClick={async () => { await act('task.set', { id: t.id, field: 'where', value: 'board' }, [{ type: 'task.set', data: { id: t.id, field: 'where', value: 'backlog' } }], tx("{0} на доске", t.num)); onClose?.() }}>{tx("На доску")}</Button></>}</>
  const moreMenu = more && <Popover anchor={more} onClose={() => setMore(null)} width={220} pad align="right">
    {t.where === 'board' && <MenuItem label={tx("Вернуть в бэклог")} onClick={() => { act('task.set', { id: t.id, field: 'where', value: 'backlog' }, [{ type: 'task.set', data: { id: t.id, field: 'where', value: 'board' } }], tx("{0} в бэклоге", t.num)); setMore(null); onClose?.() }} />}
    {(t.where === 'archive' || t.where === 'done') ? <MenuItem label={b.params.sprints && as ? tx("Вернуть на доску спринта") : tx("Вернуть на доску")} onClick={() => { act('task.set', { id: t.id, field: 'where', value: 'board' }, [{ type: 'task.set', data: { id: t.id, field: 'where', value: t.where } }], tx("{0} снова на доске", t.num)); setMore(null) }} /> :
      <MenuItem label={tx("Убрать в архив")} onClick={() => { act('task.set', { id: t.id, field: 'where', value: 'archive' }, [{ type: 'task.set', data: { id: t.id, field: 'where', value: t.where } }], tx("{0} убрана в архив", t.num)); setMore(null); onClose?.() }} />}
    <MenuItem label={tx("Скопировать номер")} onClick={() => { k.copy(`${t.num} ${t.title}`); setMore(null) }} />
  </Popover>
  const statusMenu = status && <Popover anchor={status} onClose={() => setStatus(null)} width={220} pad>
    {b.columns.map((c) => <MenuItem key={c.id} label={c.title} right={c.id === t.column ? '✓' : ''} state={c.id === t.column ? 'Selected' : undefined} onClick={() => { if (c.id !== t.column) act('task.set', { id: t.id, field: 'column', value: c.id }, [{ type: 'task.set', data: { id: t.id, field: 'column', value: t.column } }]); setStatus(null) }} />)}
  </Popover>
  const titleEl = edit ? <input className="title-edit" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle} onKeyDown={(e) => { if (e.key === 'Enter') saveTitle(); if (e.key === 'Escape') { setTitle(t.title); setEdit(false) } }} style={asTab ? { font: '600 28px/34px var(--sans)' } : undefined} /> : <button className={asTab ? 'tab-title' : 't-title'} onClick={() => setEdit(true)}>{t.title}</button>
  if (asTab) return <div className="ttab-head">
    <div className="onb-col" style={{ gap: 4, flex: 1, minWidth: 0 }}><span className="t-body-s c-secondary">{t.num} {tx("· автор:")} {author} · {dayShort(new Date(t.ts).toISOString().slice(0, 10))}{where}</span>{titleEl}</div>
    <div className="onb-row" style={{ gap: 12 }}>{statusBtn}{delivery}{backlogActs}<Button type="Secondary" onClick={onCollapse}>{tx("Свернуть в панель")}</Button></div>
    {statusMenu}{moreMenu}{who && <WhoPopup b={b} t={t} anchor={who} onClose={() => setWho(null)} />}
  </div>
  return <>
    <div className="tp-head">
      <div className="onb-row" style={{ gap: 0 }}><span className="t-body-s c-secondary">{t.num}{where}</span><span className="t-body-s c-secondary" style={{ marginLeft: 10 }}>{tx("· автор:")} {author} · {dayShort(new Date(t.ts).toISOString().slice(0, 10))}</span><span className="grow" />
        <IconButton glyph="↗" title={tx("Открыть во вкладке")} onClick={onTab} /><IconButton glyph="✕" title={tx("Закрыть")} onClick={onClose} /></div>
      {titleEl}
    </div>
    {(statusBtn || delivery || backlogActs) && <div className="onb-row" style={{ gap: 16, flexWrap: 'wrap' }}>{statusBtn}{backlogActs}{delivery}</div>}
    {statusMenu}{moreMenu}{who && <WhoPopup b={b} t={t} anchor={who} onClose={() => setWho(null)} />}
  </>
}

// B5 · задача поверх доски
export function TaskPanel({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const { board: b, openTask, snap } = useApp(); useBlockState()
  ;(window as any).__me = snap.me.peer
  const t = b.tasks.find((x) => x.id === taskId)
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.pop')) onClose() }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key) }, [onClose])
  if (!t) return null
  return <>
    <div className="dim" onMouseDown={onClose} />
    <div className="tpanel">
      <div className="tp-scroll">
        <TaskHead t={t} onClose={onClose} onTab={() => openTask(t.id, true)} />
        <TaskBody key={t.id} t={t} />
      </div>
    </div>
  </>
}

// H9 · задача во вкладке
export function TaskTab({ taskId, onCollapse }: { taskId: string; onCollapse: () => void }) {
  const { board: b, snap } = useApp(); useBlockState()
  ;(window as any).__me = snap.me.peer
  const t = b.tasks.find((x) => x.id === taskId)
  if (!t) return <div className="center-msg"><span className="t-body c-secondary">{tx("Задача не найдена")}</span></div>
  return <div className="ttab">
    <TaskHead t={t} asTab onCollapse={onCollapse} />
    <div className="ttab-cols">
      <div className="ttab-main"><TaskBody key={t.id} t={t} wide /></div>
      <div className="ttab-side"><b className="t-task">{tx("Параметры")}</b><SideParams t={t} /></div>
    </div>
  </div>
}
function SideParams({ t }: { t: Task }) {
  // те же поля, что в панели, но столбцом справа
  const { board: b, act } = useApp(); const f = useField()
  const a = member(b, t.assignee); const late = isLate(t.due) && t.column !== finalCol(b)
  const set = (field: string, value: any, prev: any) => act('task.set', { id: t.id, field, value }, [{ type: 'task.set', data: { id: t.id, field, value: prev } }])
  return <div className="onb-col" style={{ gap: 16 }}>
    <PField label={tx("Исполнитель")} wide><button className={`field ${f.k === 'a' ? 'open' : ''}`} onClick={f.open('a')}>{a ? <><Avatar m={a} /><span className="val">{a.name}</span></> : <span className="val ph">{tx("Не назначен")}</span>}<span className="arr">↓</span></button></PField>
    <PField label={tx("Срок")} wide><Select open={f.k === 'd'} value={t.due ? `${dayShort(t.due)}${late ? tx(" · просрочен") : ''}` : undefined} placeholder={tx("Не задан")} onClick={f.open('d')} style={late ? { color: 'var(--danger)' } : undefined} /></PField>
    <PField label={tx("Приоритет")} wide><Select open={f.k === 'p'} value={<><span style={{ color: PRIO_COLOR[t.priority] }}>{PRIO_GLYPH[t.priority]}</span> {PRIO[t.priority]}</>} onClick={f.open('p')} /></PField>
    <PField label={tx("Оценка")} wide><button className={`field ${f.k === 'e' ? 'open' : ''}`} onClick={f.open('e')}><span className={`val ${t.estimate ? '' : 'ph'}`}>{estVal(t.estimate, b.params.unit, b.params.rate) !== null ? `${estVal(t.estimate, b.params.unit, b.params.rate)} ${unitShort(b.params.unit)}` : tx("Не задана")}</span></button></PField>
    <PField label={tx("Метки")} wide><div className="field tags" onClick={f.open('l')} role="button">{t.labels.map((l) => { const lb = labelOf(b, l); return lb && <Tag key={l} color={lb.color} label={lb.name} /> })}<span className="addtag">{tx("+ метка")}</span></div></PField>
    {f.k === 'a' && f.rect && <AssigneeMenu b={b} value={t.assignee} anchor={f.rect} onClose={f.close} onPick={(p) => set('assignee', p, t.assignee)} />}
    {f.k === 'd' && f.rect && <DueMenu value={t.due} anchor={f.rect} onClose={f.close} onPick={(d) => set('due', d, t.due)} />}
    {f.k === 'p' && f.rect && <PrioMenu value={t.priority} anchor={f.rect} onClose={f.close} onPick={(p) => set('priority', p, t.priority)} />}
    {f.k === 'e' && f.rect && <EstimateMenu b={b} t={t} anchor={f.rect} onClose={f.close} />}
    {f.k === 'l' && f.rect && <LabelsMenu b={b} t={t} anchor={f.rect} onClose={f.close} onBlock={() => setBlockAt(f.rect!)} />}
  </div>
}
